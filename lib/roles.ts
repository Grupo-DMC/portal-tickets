import type { RolPortal } from "@/lib/types";

// Roles del portal. Módulo puro (sin "server-only" ni base de datos) para que la
// regla se pueda probar sola y la usen igual el servidor y los componentes.
//
// ADMIN y COORDINADOR son los roles de la BD (seguridad.usuario_rol) y entran
// como personal de DMC. Los CLIENTE_* son PROVISIONALES: la base no tiene hoy un
// rol ni un vínculo usuario→cliente (ver docs/DATOS_PENDIENTES.md). Mientras no
// se confirme cómo se modelan, solo los usa el adaptador `mock`.

export const ROLES: readonly RolPortal[] = ["ADMIN", "COORDINADOR", "CLIENTE_ADMIN", "CLIENTE_TIENDA", "CLIENTE_OPERACIONES"];

export const ETIQUETA_ROL: Record<RolPortal, string> = {
  ADMIN: "Administrador DMC",
  COORDINADOR: "Coordinador DMC",
  CLIENTE_ADMIN: "Administrador de cuenta",
  CLIENTE_TIENDA: "Jefe de tienda",
  CLIENTE_OPERACIONES: "Operaciones",
};

export function esRol(valor: unknown): valor is RolPortal {
  return typeof valor === "string" && (ROLES as readonly string[]).includes(valor);
}

/** Sin repetidos, sin valores desconocidos y en el orden de ROLES. */
export function ordenarRoles(roles: readonly unknown[]): RolPortal[] {
  return ROLES.filter((r) => roles.includes(r));
}

/** Personal de DMC (los roles que sí existen en la base). */
export function esPersonalDmc(roles: readonly RolPortal[]): boolean {
  return roles.includes("ADMIN") || roles.includes("COORDINADOR");
}

/** "Administrador DMC + Operaciones", para listas y etiquetas. */
export function textoRoles(roles: readonly RolPortal[]): string {
  return ordenarRoles(roles).map((r) => ETIQUETA_ROL[r]).join(" + ");
}
