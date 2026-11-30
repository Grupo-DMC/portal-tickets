import "server-only";
import { T } from "@/lib/db/esquema";
import { ETIQUETA_ROL, esPersonalDmc, ordenarRoles } from "@/lib/roles";
import type { Credencial, Usuario, UsuarioPortal } from "@/lib/types";
import { consultaCon, num, sql } from "../sql";
import { BASE_ID_CLIENTE, leerCuentaPortalPorId, leerCuentaPortalPorIdentificador } from "./cuentas-portal";

// Cuentas del portal. SOLO LECTURA: no se registra el último acceso ni los
// intentos de login (eso son escrituras).
//
// Son las MISMAS cuentas que usa sys_clientes (un solo usuario y una sola clave
// para los dos portales). Hay dos tipos en DMC_Core:
//   * personal DMC  seguridad.usuario (+ usuario_rol): entra con ADMIN o COORDINADOR.
//   * cliente       seguridad.usuario_cliente + portal.cuenta (rol, alcance y, en las
//                   cuentas de local, el `usuario` con que entran): ver cuentas-portal.ts.
// Cualquier otra cuenta se trata como inexistente.

export { BASE_ID_CLIENTE };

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

/**
 * Credencial por correo o, si lo escrito no lleva @, por el `usuario` de una cuenta
 * de local (como en sys_clientes). El personal DMC entra solo con correo y se busca
 * primero; después, las cuentas de cliente.
 */
export async function leerCredencialPorCorreo(identificador: string): Promise<Credencial | null> {
  if (identificador.includes("@")) {
    const filas = await consultaCon<FilaUsuario>(`${SELECT_USUARIO} WHERE u.email = @email`, [["email", sql.NVarChar(160), identificador]]);
    const dmc = filas[0] ? mapear(filas[0]) : null;
    if (dmc) return dmc;
  }
  return leerCuentaPortalPorIdentificador(identificador);
}

export async function leerUsuarioPorId(id: number): Promise<{ usuario: Usuario; sesionVersion: number } | null> {
  if (id > BASE_ID_CLIENTE) return leerCuentaPortalPorId(id - BASE_ID_CLIENTE);
  const filas = await consultaCon<FilaUsuario>(`${SELECT_USUARIO} WHERE u.id = @id`, [["id", sql.BigInt, id]]);
  const c = filas[0] ? mapear(filas[0]) : null;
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
