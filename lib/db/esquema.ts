// Esquema de SQL Server donde viven los objetos que lee el portal.
//
// Ninguna consulta escribe el nombre del esquema: arma el nombre de cada tabla
// con `T`:
//
//     `SELECT id FROM ${T.sucursal} WHERE …`   →  FROM clientes.sucursal
//
// Mismo mecanismo que sys_tecnicos (lib/db/esquema.ts): cambiar de esquema
// (dmc → tecnico/clientes/seguridad) se resuelve acá y no con buscar y reemplazar.
//
// Variables de entorno (todas opcionales):
//
//   DB_SCHEMA            Esquema de las tablas del grupo `tecnico` (visitas,
//                        problemas, vistas). Por defecto `dmc`, el de
//                        DMC_Contingencia. En DMC_Core es `tecnico`.
//   DB_SCHEMA_CLIENTES   Esquema de cliente, marca, sucursal, mall, contacto…
//                        Si falta, usa DB_SCHEMA. En DMC_Core es `clientes`.
//   DB_SCHEMA_SEGURIDAD  Esquema de usuario, usuario_rol, rol… Si falta, usa
//                        DB_SCHEMA. En DMC_Core es `seguridad`.
//
// Este módulo no importa nada de Next ni `server-only` a propósito: lo pueden
// usar tests y scripts de consola.
//
// OBJETOS lista SOLO lo que el portal lee y que está confirmado en el script
// del esquema de sys_tecnicos. Un objeto nuevo se agrega aquí cuando se
// confirme (ver docs/DATOS_PENDIENTES.md).

export type GrupoEsquema = "tecnico" | "clientes" | "seguridad";

const ESQUEMA_POR_DEFECTO = "dmc";

/** Todo nombre de esquema entra en el texto SQL: solo un identificador simple. */
const IDENTIFICADOR = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;

/** Cuentas y roles: el esquema `seguridad` de DMC_Core. */
export const GRUPO_SEGURIDAD = ["usuario", "usuario_rol", "rol", "rol_permiso"] as const;

/** Clientes y sus locales: el esquema `clientes` de DMC_Core. */
export const GRUPO_CLIENTES = ["cliente", "marca", "sucursal", "mall", "contacto", "contacto_cargo"] as const;

export const OBJETOS = [
  // clientes
  "cliente", "marca", "sucursal", "mall", "contacto", "contacto_cargo",
  // seguridad
  "usuario", "usuario_rol", "rol", "rol_permiso",
  // tecnico
  "tecnico", "visita", "catalogo_motivo", "schema_version",
] as const;

export type Objeto = (typeof OBJETOS)[number];

const CONOCIDOS: ReadonlySet<string> = new Set(OBJETOS);
const DEL_GRUPO_CLIENTES: ReadonlySet<string> = new Set(GRUPO_CLIENTES);
const DEL_GRUPO_SEGURIDAD: ReadonlySet<string> = new Set(GRUPO_SEGURIDAD);

function leer(nombre: string): string | undefined {
  const valor = process.env[nombre]?.trim();
  return valor ? valor : undefined;
}

function validar(variable: string, valor: string): string {
  if (!IDENTIFICADOR.test(valor)) {
    throw new Error(`${variable}="${valor}" no es un nombre de esquema válido: usa letras, números y guion bajo, sin espacios ni puntos.`);
  }
  return valor;
}

/** El esquema de un grupo de tablas, según el entorno. */
export function esquema(grupo: GrupoEsquema = "tecnico"): string {
  const base = validar("DB_SCHEMA", leer("DB_SCHEMA") ?? ESQUEMA_POR_DEFECTO);
  if (grupo === "tecnico") return base;
  const variable = grupo === "clientes" ? "DB_SCHEMA_CLIENTES" : "DB_SCHEMA_SEGURIDAD";
  const propio = leer(variable);
  return propio ? validar(variable, propio) : base;
}

/** El grupo al que pertenece un objeto. */
export function grupoDe(objeto: string): GrupoEsquema {
  if (DEL_GRUPO_SEGURIDAD.has(objeto)) return "seguridad";
  return DEL_GRUPO_CLIENTES.has(objeto) ? "clientes" : "tecnico";
}

/** `esquema.objeto`, listo para ir en el texto de una consulta. */
export function calificado(objeto: Objeto): string {
  if (!CONOCIDOS.has(objeto)) {
    throw new Error(`"${String(objeto)}" no es un objeto conocido del esquema; agrégalo a OBJETOS en lib/db/esquema.ts.`);
  }
  return `${esquema(grupoDe(objeto))}.${objeto}`;
}

/**
 * Nombres calificados con el esquema vigente. Se resuelve en cada acceso, no al
 * importar, así que un cambio de entorno (los tests lo hacen) se respeta.
 *
 *   `FROM ${T.sucursal}`
 */
export const T = new Proxy({} as Readonly<Record<Objeto, string>>, {
  get(_destino, nombre) {
    return typeof nombre === "string" ? calificado(nombre as Objeto) : undefined;
  },
});
