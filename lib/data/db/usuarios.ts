import "server-only";
import { T } from "@/lib/db/esquema";
import { ETIQUETA_ROL, esPersonalDmc, ordenarRoles } from "@/lib/roles";
import type { Credencial, Usuario, UsuarioPortal } from "@/lib/types";
import { consultaCon, num, sql } from "../sql";

// Cuentas del portal. SOLO LECTURA: no se registra el último acceso ni los
// intentos de login (eso son escrituras).
//
// Hay dos tipos de cuenta en DMC_Core:
//   * personal DMC  seguridad.usuario (+ usuario_rol): entra con ADMIN o COORDINADOR.
//   * cliente       seguridad.usuario_cliente: entra si tiene perfil en
//                   tickets.usuario_perfil. Su empresa es usuario_cliente.cliente_id
//                   y sus tiendas, tickets.usuario_sucursal.
// Cualquier otra cuenta se trata como inexistente.

/**
 * Las cuentas de cliente tienen ids propios, que se repiten con los de
 * seguridad.usuario. El token de sesión guarda un solo número: a las de cliente
 * se les suma esta base, así lib/session.ts, proxy.ts y el token no cambian.
 * El id real queda en `usuario.idReal`.
 */
export const BASE_ID_CLIENTE = 1_000_000_000_000;

interface FilaUsuario {
  id: number | string;
  email: string;
  password_hash: string;
  nombre: string | null;
  telefono: string | null;
  activo: boolean;
  sesion_version: number;
  roles: string | null;
}

const SELECT_USUARIO = `
  SELECT u.id, u.email, u.password_hash, u.nombre, u.telefono, u.activo, u.sesion_version,
         (SELECT STRING_AGG(r.rol, ',') FROM ${T.usuario_rol} r WHERE r.usuario_id = u.id) AS roles
    FROM ${T.usuario} u
`;

interface FilaCliente {
  id: number | string;
  cliente_id: number | string;
  email: string;
  password_hash: string;
  nombre: string;
  activo: boolean;
  sesion_version: number;
  perfil: string;
  cargo: string | null;
  telefono: string | null;
  sucursales: string | null;
}

// telefono viene de sql/008. sucursales: las de usuario_sucursal que siguen
// siendo de la misma empresa (defensa ante una fila mal cargada).
const SELECT_CLIENTE = `
  SELECT u.id, u.cliente_id, u.email, u.password_hash, u.nombre, u.activo, u.sesion_version,
         p.perfil, p.cargo, p.telefono,
         (SELECT STRING_AGG(CAST(us.sucursal_id AS varchar(20)), ',')
            FROM ${T.usuario_sucursal} us
            JOIN ${T.sucursal} s ON s.id = us.sucursal_id AND s.cliente_id = u.cliente_id
           WHERE us.usuario_cliente_id = u.id) AS sucursales
    FROM ${T.usuario_cliente} u
    JOIN ${T.usuario_perfil} p ON p.usuario_cliente_id = u.id
`;

const iniciales = (n: string) =>
  n.split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "?";

function mapear(f: FilaUsuario): Credencial | null {
  const roles = ordenarRoles((f.roles ?? "").split(","));
  if (!esPersonalDmc(roles)) return null;
  const nombre = f.nombre?.trim() || f.email;
  const usuario: Usuario = {
    id: num(f.id),
    nombre,
    iniciales: iniciales(nombre),
    cargo: "",
    rol: ETIQUETA_ROL[roles[0]],
    correo: f.email,
    tel: f.telefono ?? "",
    roles,
    activo: Boolean(f.activo),
    tipo: "dmc",
    idReal: num(f.id),
    clienteId: null,
    sucursales: [],
  };
  return { usuario, passwordHash: f.password_hash, sesionVersion: num(f.sesion_version) };
}

function mapearCliente(f: FilaCliente): Credencial | null {
  const roles = ordenarRoles([f.perfil]);
  if (roles.length === 0 || esPersonalDmc(roles)) return null;
  const sucursales = (f.sucursales ?? "").split(",").filter(Boolean).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0);
  // Un encargado sin tienda asignada no tiene nada que ver: se trata como inexistente.
  if (roles[0] === "CLIENTE_TIENDA" && sucursales.length === 0) return null;
  const nombre = f.nombre.trim() || f.email;
  const usuario: Usuario = {
    id: BASE_ID_CLIENTE + num(f.id),
    nombre,
    iniciales: iniciales(nombre),
    cargo: f.cargo ?? "",
    rol: ETIQUETA_ROL[roles[0]],
    correo: f.email,
    tel: f.telefono ?? "",
    roles,
    activo: Boolean(f.activo),
    tipo: "cliente",
    idReal: num(f.id),
    clienteId: num(f.cliente_id),
    sucursales,
  };
  return { usuario, passwordHash: f.password_hash, sesionVersion: num(f.sesion_version) };
}

export async function leerCredencialPorCorreo(correo: string): Promise<Credencial | null> {
  const filas = await consultaCon<FilaUsuario>(`${SELECT_USUARIO} WHERE u.email = @email`, [["email", sql.NVarChar(160), correo]]);
  const dmc = filas[0] ? mapear(filas[0]) : null;
  if (dmc) return dmc;
  const clientes = await consultaCon<FilaCliente>(`${SELECT_CLIENTE} WHERE u.email = @email`, [["email", sql.NVarChar(160), correo]]);
  return clientes[0] ? mapearCliente(clientes[0]) : null;
}

export async function leerUsuarioPorId(id: number): Promise<{ usuario: Usuario; sesionVersion: number } | null> {
  let c: Credencial | null;
  if (id > BASE_ID_CLIENTE) {
    const filas = await consultaCon<FilaCliente>(`${SELECT_CLIENTE} WHERE u.id = @id`, [["id", sql.BigInt, id - BASE_ID_CLIENTE]]);
    c = filas[0] ? mapearCliente(filas[0]) : null;
  } else {
    const filas = await consultaCon<FilaUsuario>(`${SELECT_USUARIO} WHERE u.id = @id`, [["id", sql.BigInt, id]]);
    c = filas[0] ? mapear(filas[0]) : null;
  }
  return c ? { usuario: c.usuario, sesionVersion: c.sesionVersion } : null;
}

/**
 * Todas las cuentas, para el panel de administración. A diferencia del login,
 * incluye las que no tienen acceso al portal (p. ej. técnicos) para que el
 * administrador vea quién existe. NO selecciona password_hash.
 */
export async function leerUsuariosPortal(): Promise<UsuarioPortal[]> {
  const filas = await consultaCon<Omit<FilaUsuario, "password_hash" | "telefono" | "sesion_version">>(`
    SELECT u.id, u.email, u.nombre, u.activo,
           (SELECT STRING_AGG(r.rol, ',') FROM ${T.usuario_rol} r WHERE r.usuario_id = u.id) AS roles
      FROM ${T.usuario} u
     ORDER BY u.nombre, u.email
  `);
  return filas.map((f) => {
    const roles = (f.roles ?? "").split(",").map((r) => r.trim()).filter(Boolean);
    return {
      id: num(f.id),
      nombre: f.nombre?.trim() || f.email,
      correo: f.email,
      roles,
      accesoPortal: esPersonalDmc(ordenarRoles(roles)),
      activo: Boolean(f.activo),
    };
  });
}
