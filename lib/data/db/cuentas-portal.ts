import "server-only";
import { PORTAL as P, T } from "@/lib/db/esquema";
import { alcanceTipoDe, perfilDeCuentaPortal, telefonoNacional } from "@/lib/cuenta-portal";
import { ETIQUETA_ROL } from "@/lib/roles";
import type { Credencial, Usuario } from "@/lib/types";
import { consultaCon, num, sql, type Parametro } from "../sql";

// Cuentas de cliente, leídas como las define sys_clientes. SOLO LECTURA.
//
// Las cuentas son las mismas que las de sys_clientes: se crean y administran allá
//   seguridad.usuario_cliente  correo, clave (bcrypt), activo, sesion_version
//   portal.cuenta              rol, alcance, `usuario` (cuentas de local), teléfono, cargo
//   portal.rol / rol_permiso   el rol de ESE cliente y sus permisos
//   portal.cuenta_region       regiones de un jefe de zona
//   portal.cuenta_sucursal     tiendas de un jefe de tienda o cuenta de local
// Acá solo se traducen a un perfil del portal de tickets (lib/cuenta-portal.ts).
//
// Entra quien sys_clientes deja entrar: cuenta activa, empresa activa, sin
// invitación pendiente de aceptar, y con el permiso de tickets (`tk`) en su rol.
// Cualquier otra se trata como inexistente (el login no dice por qué).

/**
 * Las cuentas de cliente tienen ids propios, que se repiten con los de
 * seguridad.usuario. El token de sesión guarda un solo número: a las de cliente
 * se les suma esta base, así lib/session.ts, proxy.ts y el token no cambian.
 * El id real queda en `usuario.idReal`.
 */
export const BASE_ID_CLIENTE = 1_000_000_000_000;

interface FilaCuentaPortal {
  id: number | string;
  cliente_id: number | string;
  email: string;
  nombre: string;
  password_hash: string;
  activo: boolean;
  sesion_version: number | string;
  /** null = nunca entró a sys_clientes. */
  ultimo_acceso: Date | string | null;
  cliente_activo: boolean;
  alcance_tipo: string | null;
  cargo: string | null;
  telefono: string | null;
  rol_codigo: string | null;
  permisos: string | null;
  /** Invitaciones sin usar y vigentes: con ellas y sin haber entrado, la cuenta aún no se activó. */
  invitaciones: number | string;
  /** Solo una de las tres trae datos: la que corresponde al alcance de la cuenta. */
  suc_todo: string | null;
  suc_regiones: string | null;
  suc_asignadas: string | null;
}

// Las tiendas que ve la cuenta: la misma regla de sys_clientes (sucursalesDeAlcance).
// Siempre de su propio cliente y solo activas.
const SELECT_CUENTA = `
  SELECT u.id, u.cliente_id, u.email, u.nombre, u.password_hash, u.activo, u.sesion_version,
         u.ultimo_acceso_en AS ultimo_acceso, c.activo AS cliente_activo,
         pc.alcance_tipo, pc.cargo, pc.telefono, r.codigo AS rol_codigo,
         (SELECT STRING_AGG(rp.permiso, ',') FROM ${P.rol_permiso} rp
           WHERE rp.rol_id = pc.rol_id AND rp.cliente_id = u.cliente_id) AS permisos,
         (SELECT COUNT(*) FROM ${P.cuenta_token} t
           WHERE t.cuenta_id = u.id AND t.cliente_id = u.cliente_id AND t.tipo = 'INVITACION'
             AND t.usado_en IS NULL AND t.expira_en > SYSDATETIME()) AS invitaciones,
         (SELECT STRING_AGG(CAST(s.id AS varchar(max)), ',') FROM ${T.sucursal} s
           WHERE pc.alcance_tipo = 'todo' AND s.cliente_id = u.cliente_id AND s.activo = 1) AS suc_todo,
         (SELECT STRING_AGG(CAST(s.id AS varchar(max)), ',') FROM ${T.sucursal} s
            JOIN ${P.cuenta_region} cr ON cr.region = s.region AND cr.cuenta_id = u.id AND cr.cliente_id = u.cliente_id
           WHERE pc.alcance_tipo = 'regiones' AND s.cliente_id = u.cliente_id AND s.activo = 1) AS suc_regiones,
         (SELECT STRING_AGG(CAST(s.id AS varchar(max)), ',') FROM ${T.sucursal} s
            JOIN ${P.cuenta_sucursal} cs ON cs.sucursal_id = s.id AND cs.cuenta_id = u.id AND cs.cliente_id = u.cliente_id
           WHERE pc.alcance_tipo = 'sucursales' AND s.cliente_id = u.cliente_id AND s.activo = 1) AS suc_asignadas
    FROM ${T.usuario_cliente} u
    JOIN ${T.cliente} c ON c.id = u.cliente_id
    JOIN ${P.cuenta} pc ON pc.cuenta_id = u.id AND pc.cliente_id = u.cliente_id
    JOIN ${P.rol} r ON r.id = pc.rol_id AND r.cliente_id = pc.cliente_id
`;

const iniciales = (n: string) =>
  n.split(/\s+/).filter(Boolean).map((w) => w[0]).join("").slice(0, 2).toUpperCase() || "?";

const lista = (t: string | null) => (t ?? "").split(",").map((s) => s.trim()).filter(Boolean);

export function mapearCuentaPortal(f: FilaCuentaPortal): Credencial | null {
  const alcanceTipo = alcanceTipoDe(f.alcance_tipo);
  const perfil = perfilDeCuentaPortal({ rolCodigo: f.rol_codigo, permisos: lista(f.permisos), alcanceTipo });
  if (!perfil) return null;

  const sucursales = [...new Set([...lista(f.suc_todo), ...lista(f.suc_regiones), ...lista(f.suc_asignadas)].map(Number))]
    .filter((n) => Number.isSafeInteger(n) && n > 0);
  // Un encargado sin tienda asignada no tiene nada que ver: se trata como inexistente.
  if (perfil === "CLIENTE_TIENDA" && sucursales.length === 0) return null;

  // Como sys_clientes: suspendida si la cuenta o su empresa están inactivas, e «invitada»
  // (sin aceptar todavía) si nunca entró y tiene una invitación vigente.
  const invitada = f.ultimo_acceso == null && num(f.invitaciones) > 0;
  const activo = Boolean(f.activo) && Boolean(f.cliente_activo) && !invitada;

  const nombre = f.nombre?.trim() || f.email;
  const usuario: Usuario = {
    id: BASE_ID_CLIENTE + num(f.id),
    nombre,
    iniciales: iniciales(nombre),
    cargo: f.cargo ?? "",
    rol: ETIQUETA_ROL[perfil],
    correo: f.email,
    tel: telefonoNacional(f.telefono),
    roles: [perfil],
    activo,
    tipo: "cliente",
    idReal: num(f.id),
    clienteId: num(f.cliente_id),
    // CLIENTE_ADMIN ve todas las tiendas de su cliente: la lista va vacía (ver Usuario.sucursales).
    sucursales: perfil === "CLIENTE_ADMIN" ? [] : sucursales,
  };
  return { usuario, passwordHash: f.password_hash, sesionVersion: num(f.sesion_version) };
}

// La lectura va en DOS pasos, por la seguridad a nivel de fila de sys_clientes
// (lib/db/contexto.ts): primero se identifica la cuenta, cuando aún no se sabe de
// qué cliente es; después, ya declarando ese cliente, se leen su rol y sus tiendas.
const SELECT_IDENTIDAD = `SELECT u.id, u.cliente_id FROM ${T.usuario_cliente} u`;

async function fichaDe(donde: string, id: Parametro): Promise<Credencial | null> {
  const [quien] = await consultaCon<{ id: number | string; cliente_id: number | string }>(
    `${SELECT_IDENTIDAD} ${donde}`, [id], { login: true },
  );
  if (!quien) return null;
  const [f] = await consultaCon<FilaCuentaPortal>(
    `${SELECT_CUENTA} WHERE u.id = @id AND u.cliente_id = @cliente`,
    [["id", sql.BigInt, num(quien.id)], ["cliente", sql.BigInt, num(quien.cliente_id)]],
  );
  return f ? mapearCuentaPortal(f) : null;
}

/**
 * Cuenta de cliente por correo, o por `usuario` si lo escrito no lleva @ (las
 * cuentas de local entran con usuario, igual que en sys_clientes).
 */
export async function leerCuentaPortalPorIdentificador(identificador: string): Promise<Credencial | null> {
  const donde = identificador.includes("@")
    ? "WHERE u.email = @id"
    : `JOIN ${P.cuenta} pc ON pc.cuenta_id = u.id WHERE pc.usuario = @id`;
  return fichaDe(donde, ["id", sql.NVarChar(160), identificador]);
}

/** Cuenta de cliente por su id en seguridad.usuario_cliente (el `idReal`, sin BASE_ID_CLIENTE). */
export async function leerCuentaPortalPorId(idReal: number): Promise<{ usuario: Usuario; sesionVersion: number } | null> {
  const c = await fichaDe("WHERE u.id = @id", ["id", sql.BigInt, idReal]);
  return c ? { usuario: c.usuario, sesionVersion: c.sesionVersion } : null;
}
