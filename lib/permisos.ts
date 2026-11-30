// Catálogo de permisos del portal.
//
// Un permiso es "<módulo>.<acción>". La lista vive acá, en el código, porque cada
// permiso es una comprobación escrita en una Server Action o en una página:
// agregar uno a mano en la base no haría nada. Es el mismo formato que usa
// sys_tecnicos (seguridad.rol_permiso).
//
// Este archivo lo importan el servidor y los componentes de cliente.

import type { RolPortal } from "@/lib/types";

export interface AccionPermiso { clave: string; label: string }
export interface ModuloPermiso { clave: string; label: string; acciones: AccionPermiso[] }

/** La acción que abre el módulo: sin ella, las demás no sirven de nada. */
export const VER = "ver";

export const MODULOS: ModuloPermiso[] = [
  { clave: "dashboard", label: "Dashboard", acciones: [{ clave: "ver", label: "Ver el dashboard" }] },
  {
    clave: "tickets",
    label: "Tickets",
    acciones: [
      { clave: "ver", label: "Ver tickets" },
      { clave: "crear", label: "Reportar una falla" },
      { clave: "comentar", label: "Comentar un ticket" },
      { clave: "estado", label: "Cambiar el estado de un ticket" },
      { clave: "valorar", label: "Valorar la atención" },
      { clave: "exportar", label: "Exportar tickets" },
    ],
  },
  { clave: "tiendas", label: "Tiendas", acciones: [{ clave: "ver", label: "Ver tiendas" }] },
  { clave: "equipos", label: "Equipos", acciones: [{ clave: "ver", label: "Ver equipos instalados" }] },
  { clave: "reportes", label: "Reportes", acciones: [{ clave: "ver", label: "Ver reportes" }] },
  { clave: "cliente", label: "Cliente", acciones: [{ clave: "ver", label: "Ver el cliente y sus locales" }] },
  { clave: "configuracion", label: "Configuración", acciones: [{ clave: "ver", label: "Ver la configuración y los usuarios de la cuenta" }] },
];

/**
 * Panel de administración de DMC (/admin). Aparte de MODULOS a propósito: son
 * permisos de personal de DMC y ningún rol de cliente puede heredarlos, ni por
 * "todos los permisos" ni por "todo lo que termina en .ver".
 */
export const MODULOS_ADMIN: ModuloPermiso[] = [
  {
    clave: "admin",
    label: "Administración",
    acciones: [
      { clave: "ver", label: "Entrar al panel de administración (resumen, cola de tickets y estado del sistema)" },
      { clave: "usuarios", label: "Ver las cuentas del portal, sus roles y la matriz de permisos" },
    ],
  },
];

const claves = (modulos: ModuloPermiso[]) => modulos.flatMap((m) => m.acciones.map((a) => `${m.clave}.${a.clave}`));

/** Los permisos del portal de clientes. */
export const PERMISOS_CLIENTE: string[] = claves(MODULOS);
/** Los permisos del panel de administración. */
export const PERMISOS_ADMIN: string[] = claves(MODULOS_ADMIN);
/** Todos los permisos que existen. */
export const TODOS_LOS_PERMISOS: string[] = [...PERMISOS_CLIENTE, ...PERMISOS_ADMIN];

const SOLO_LECTURA = PERMISOS_CLIENTE.filter((p) => p.endsWith(".ver"));

/**
 * Permisos por rol. PROVISIONAL: sys_tecnicos los guarda en seguridad.rol_permiso,
 * pero esa tabla solo describe roles del panel de DMC. Mientras no exista el rol de
 * cliente en la base, se resuelven aquí.
 */
const PERMISOS_POR_ROL: Record<RolPortal, string[]> = {
  ADMIN: TODOS_LOS_PERMISOS,
  // El coordinador opera el panel pero no administra cuentas ni permisos.
  COORDINADOR: [...PERMISOS_CLIENTE, "admin.ver"],
  CLIENTE_ADMIN: PERMISOS_CLIENTE,
  CLIENTE_TIENDA: [...SOLO_LECTURA, "tickets.crear", "tickets.comentar", "tickets.valorar"],
  CLIENTE_OPERACIONES: [...SOLO_LECTURA, "tickets.crear", "tickets.comentar", "tickets.exportar"],
};

/** Los permisos de una cuenta: la unión de los de sus roles. */
export function permisosDeRoles(roles: readonly RolPortal[]): string[] {
  const set = new Set<string>();
  for (const r of roles) for (const p of PERMISOS_POR_ROL[r] ?? []) set.add(p);
  return TODOS_LOS_PERMISOS.filter((p) => set.has(p));
}

export function tiene(permisos: readonly string[], clave: string): boolean {
  return permisos.includes(clave);
}
