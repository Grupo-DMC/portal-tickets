import type { RolPortal } from "@/lib/types";

// Cómo se traduce una cuenta de cliente de sys_clientes (portal.cuenta + portal.rol)
// a un perfil de este portal de tickets. Módulo puro (sin base de datos ni
// "server-only"): la regla se prueba sola y no depende de ninguna consulta.
//
// Las cuentas son LAS MISMAS en los dos sistemas: se crean y se administran en
// sys_clientes (seguridad.usuario_cliente + portal.cuenta) y acá solo se leen.
//
//   rol de sys_clientes                 → perfil en tickets
//   r-adm      Administrador del cliente → CLIENTE_ADMIN       (todas las tiendas)
//   r-tienda   Jefe de tienda            → CLIENTE_TIENDA      (portal del local, /local)
//   r-local    Cuenta de local           → CLIENTE_TIENDA
//   r-zona     Jefe de zona              → CLIENTE_OPERACIONES (las tiendas de su alcance)
//   cualquier rol propio del cliente     → CLIENTE_OPERACIONES (las tiendas de su alcance)
//
// Entra solo quien tiene el permiso `tk` (tickets) en su rol: es el mismo permiso
// que sys_clientes usa para mostrar la pantalla de tickets.

/** portal.cuenta.alcance_tipo */
export type AlcanceTipo = "todo" | "regiones" | "sucursales";

/** Permiso de sys_clientes que da acceso a los tickets (portal.rol_permiso.permiso). */
export const PERMISO_TICKETS = "tk";

export interface DatosRolPortal {
  /** portal.rol.codigo: r-adm, r-zona, r-tienda, r-local o r-<n> (propio del cliente). */
  rolCodigo: string | null;
  /** portal.rol_permiso.permiso del rol. */
  permisos: readonly string[];
  alcanceTipo: AlcanceTipo;
}

/** El perfil que le corresponde en tickets, o null si no debe entrar a este portal. */
export function perfilDeCuentaPortal(d: DatosRolPortal): RolPortal | null {
  if (!d.rolCodigo || !d.permisos.includes(PERMISO_TICKETS)) return null;
  // El administrador del cliente ve todas las tiendas solo si su alcance es «todo»;
  // con un alcance acotado se trata como cualquier cuenta de varias tiendas.
  if (d.rolCodigo === "r-adm" && d.alcanceTipo === "todo") return "CLIENTE_ADMIN";
  if (d.rolCodigo === "r-tienda" || d.rolCodigo === "r-local") return "CLIENTE_TIENDA";
  return "CLIENTE_OPERACIONES";
}

/**
 * Valida lo que llega de la base. Un valor desconocido NO abre todas las tiendas:
 * se cae al alcance más estrecho («sucursales», las asignadas una a una).
 */
export function alcanceTipoDe(valor: unknown): AlcanceTipo {
  return valor === "todo" || valor === "regiones" ? valor : "sucursales";
}

/**
 * ¿El rol es el de una tienda (jefe de tienda o cuenta de local)? Sirve para rotular
 * quién escribe: los mensajes y reportes de la tienda se distinguen de los de la oficina.
 */
export function esRolDeTienda(rolCodigo: string | null | undefined): boolean {
  return rolCodigo === "r-tienda" || rolCodigo === "r-local";
}

/**
 * sys_clientes guarda el teléfono como +56 y 9 dígitos (+56912345678); las pantallas de
 * tickets trabajan con los 9 dígitos y anteponen el +56 al mostrarlo. Sin teléfono, "".
 */
export function telefonoNacional(telefono: string | null | undefined): string {
  const digitos = String(telefono ?? "").replace(/\D/g, "");
  return digitos.length >= 9 ? digitos.slice(-9) : "";
}
