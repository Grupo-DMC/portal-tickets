import "server-only";
import sql from "mssql";
import { ejecutor, type OpcionesLectura, type Parametro } from "@/lib/db/ejecutor";
import { exigirSoloLectura } from "@/lib/db/guardias";

// Utilidades comunes de las lecturas en DMC_Core. Toda consulta sale por
// lib/db/ejecutor.ts (pool único, reintento solo en cortes de conexión).
//
// Decisiones heredadas de la referencia:
//
// 1. Los `bigint` llegan como string desde tedious (no caben garantizados en un
//    number de JS). Todos los ids se pasan por `num()`.
// 2. Las fechas y horas se convierten a texto EN SQL, no en JS: un `date` que
//    tedious devuelve como Date queda en medianoche UTC y, en un servidor con
//    otro huso, se corre un día. Con CONVERT el valor viaja ya como 'YYYY-MM-DD'.
// 3. Nunca se interpolan valores en el texto SQL: van como parámetros.

/** Fecha como 'YYYY-MM-DD'. */
export const F_FECHA = (col: string) => `CONVERT(varchar(10), ${col}, 23)`;
/** Hora como 'HH:mm'. */
export const F_HORA = (col: string) => `CONVERT(varchar(5), ${col}, 108)`;
/** Marca de tiempo como 'YYYY-MM-DDTHH:mm:ss'. */
export const F_TS = (col: string) => `CONVERT(varchar(19), ${col}, 126)`;

export function num(valor: unknown): number {
  return typeof valor === "number" ? valor : Number(valor);
}

export function numONull(valor: unknown): number | null {
  return valor === null || valor === undefined ? null : num(valor);
}

export { exigirSoloLectura };
export type { Parametro };

/** Ejecuta una consulta de lectura parametrizada. Nunca interpoles valores en el texto. */
export async function consultaCon<T>(texto: string, params: Parametro[] = [], opciones?: OpcionesLectura): Promise<T[]> {
  exigirSoloLectura(texto);
  return ejecutor().leer<T>(texto, params, opciones);
}

/** Ejecuta una consulta de lectura sin parámetros. */
export const consulta = <T>(texto: string): Promise<T[]> => consultaCon<T>(texto);

export { sql };
