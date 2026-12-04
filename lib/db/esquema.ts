// Esquemas de DMC_Core donde viven los objetos que usa el portal. Son fijos.
//
// Ninguna consulta escribe el nombre del esquema: arma el nombre de cada objeto
// con `T`:
//
//     `SELECT id FROM ${T.sucursal} WHERE …`   →  FROM clientes.sucursal
//
// La lista sale de lo aplicado en DMC_Core: tecnico, clientes y seguridad
// (ddl_dmc_core.sql y extras.sql) y tickets (sql/001_tickets_esquema.sql).
// Un objeto nuevo se agrega aquí cuando exista en la base.
//
// Este módulo no importa nada de Next ni `server-only` a propósito: lo pueden
// usar tests y scripts de consola.

export const OBJETOS_POR_ESQUEMA = {
  clientes: ["cliente", "marca", "sucursal", "mall", "contacto", "contacto_cargo"],
  seguridad: ["usuario", "usuario_rol", "rol", "rol_permiso", "usuario_foto", "usuario_cliente", "usuario_cliente_foto"],
  tecnico: ["tecnico", "visita", "visita_ejecucion", "catalogo_motivo", "schema_version"],
  // tickets.schema_version no se lista: su nombre choca con el de tecnico.
  tickets: [
    // catálogos
    "catalogo_estado", "catalogo_prioridad", "catalogo_tipo_falla", "catalogo_subcategoria", "catalogo_modelo_equipo",
    // tablas
    "equipo", "ticket_contador", "ticket", "ticket_tipo", "ticket_evento", "ticket_comentario", "ticket_adjunto",
    "cotizacion", "despacho", "credencial_local",
    "usuario_perfil", "usuario_sucursal", "notificacion", "notificacion_lectura", "notificacion_preferencia", "notificacion_leida", "soporte_mensaje", "cliente_logo",
    // vistas
    "v_ticket", "v_ticket_comentario_cliente", "v_ticket_adjunto_cliente", "v_usuario_cliente",
    "v_estadistica_mes", "v_estadistica_tipo_falla", "v_estadistica_tienda",
    // procedimientos
    "sp_siguiente_folio_ticket",
  ],
} as const;

export type GrupoEsquema = keyof typeof OBJETOS_POR_ESQUEMA;
export type Objeto = (typeof OBJETOS_POR_ESQUEMA)[GrupoEsquema][number];

export const ESQUEMAS = Object.keys(OBJETOS_POR_ESQUEMA) as GrupoEsquema[];
export const OBJETOS: Objeto[] = ESQUEMAS.flatMap((g) => [...OBJETOS_POR_ESQUEMA[g]]);

const GRUPO_DE: ReadonlyMap<string, GrupoEsquema> = new Map(
  ESQUEMAS.flatMap((g) => OBJETOS_POR_ESQUEMA[g].map((o) => [o, g] as const)),
);

/** El esquema al que pertenece un objeto. Lanza si el objeto no está en la lista. */
export function grupoDe(objeto: string): GrupoEsquema {
  const grupo = GRUPO_DE.get(objeto);
  if (!grupo) {
    throw new Error(`"${objeto}" no es un objeto conocido del esquema; agrégalo a OBJETOS_POR_ESQUEMA en lib/db/esquema.ts.`);
  }
  return grupo;
}

/** `esquema.objeto`, listo para ir en el texto de una consulta. */
export function calificado(objeto: Objeto): string {
  return `${grupoDe(objeto)}.${objeto}`;
}

// Tablas de sys_clientes (esquema `portal`): de ellas salen el rol y las tiendas de
// cada cuenta de cliente. Van aparte de OBJETOS_POR_ESQUEMA porque ese esquema no es
// de este portal y sus «rol» y «rol_permiso» chocan con los de seguridad. Solo lectura, salvo lo que escribe «Mi cuenta».
export const PORTAL = {
  cuenta: "portal.cuenta",
  rol: "portal.rol",
  rol_permiso: "portal.rol_permiso",
  cuenta_region: "portal.cuenta_region",
  cuenta_sucursal: "portal.cuenta_sucursal",
  cuenta_token: "portal.cuenta_token",
  /** Sesiones abiertas en sys_clientes: al cambiar la clave desde aquí se revocan. */
  sesion: "portal.sesion",
} as const;

/**
 * Nombres calificados.
 *
 *   `FROM ${T.sucursal}`
 */
export const T = new Proxy({} as Readonly<Record<Objeto, string>>, {
  get(_destino, nombre) {
    return typeof nombre === "string" ? calificado(nombre as Objeto) : undefined;
  },
});
