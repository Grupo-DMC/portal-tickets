import "server-only";
import sql from "mssql";
import { getPool } from "@/lib/db/pool";

// Utilidades comunes de la capa de datos `db`. Misma API que sys_tecnicos
// (lib/data/sql.ts) pero SOLO LECTURA: no hay `ejecutar` ni transacciones, y toda
// consulta pasa por `exigirSoloLectura` antes de salir.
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

// ── Guardia de solo lectura ─────────────────────────────────────────────────
// Defensa en profundidad: la barrera real es que el login de la base solo tenga
// permisos de lectura (db_datareader). Esto evita que un error de código llegue
// siquiera a enviar una escritura.

/**
 * Quita comentarios, literales de texto, identificadores entre comillas y entre
 * corchetes. Es UN solo recorrido, carácter a carácter y en orden de aparición:
 * así un `--` dentro de un literal no se confunde con un comentario (ni al revés).
 * Lo que queda es solo el SQL ejecutable. Si algo queda sin cerrar, lanza.
 */
function sinLiteralesNiComentarios(texto: string): string {
  let salida = "";
  let i = 0;
  const n = texto.length;
  const sinCerrar = () => {
    throw new Error("Consulta rechazada: tiene un literal, identificador o comentario sin cerrar.");
  };
  while (i < n) {
    const c = texto[i];
    const par = texto.slice(i, i + 2);
    if (c === "'" || c === '"') {
      // Literal o identificador entre comillas; la comilla doble repetida es un escape.
      let j = i + 1;
      for (;;) {
        if (j >= n) sinCerrar();
        if (texto[j] === c) {
          if (texto[j + 1] === c) { j += 2; continue; }
          break;
        }
        j++;
      }
      salida += c + c;
      i = j + 1;
    } else if (c === "[") {
      let j = i + 1;
      for (;;) {
        if (j >= n) sinCerrar();
        if (texto[j] === "]") {
          if (texto[j + 1] === "]") { j += 2; continue; }
          break;
        }
        j++;
      }
      salida += "[]";
      i = j + 1;
    } else if (par === "--") {
      const fin = texto.indexOf("\n", i);
      salida += " ";
      i = fin === -1 ? n : fin + 1;
    } else if (par === "/*") {
      // T-SQL admite comentarios de bloque anidados.
      let nivel = 1;
      let j = i + 2;
      while (nivel > 0) {
        if (j >= n) sinCerrar();
        if (texto.slice(j, j + 2) === "/*") { nivel++; j += 2; }
        else if (texto.slice(j, j + 2) === "*/") { nivel--; j += 2; }
        else j++;
      }
      salida += " ";
      i = j;
    } else {
      salida += c;
      i++;
    }
  }
  return salida;
}

// Palabras que no pueden aparecer en una lectura: escrituras, DDL, permisos,
// ejecución, utilidades de administración y todo lo que T-SQL acepta como
// sentencia sin `;` (por eso la lista incluye DBCC, KILL, SET, DECLARE, etc.).
const PROHIBIDAS = new RegExp(
  "\\b(" +
    [
      "INSERT", "UPDATE", "DELETE", "MERGE", "DROP", "ALTER", "CREATE", "TRUNCATE", "EXEC", "EXECUTE", "GRANT", "REVOKE",
      "DENY", "BACKUP", "RESTORE", "SHUTDOWN", "INTO", "OPENROWSET", "OPENQUERY", "OPENDATASOURCE", "BULK", "WAITFOR",
      "DBCC", "KILL", "DISABLE", "ENABLE", "RECEIVE", "SEND", "BEGIN", "END", "COMMIT", "ROLLBACK", "SAVE", "SET", "DECLARE",
      "USE", "RECONFIGURE", "CHECKPOINT", "READTEXT", "WRITETEXT", "UPDATETEXT", "PRINT", "RAISERROR", "THROW", "GO",
    ].join("|") +
    ")\\b|\\bNEXT\\s+VALUE\\s+FOR\\b|\\bxp_\\w+|\\bsp_\\w+|\\bfn_\\w+\\s*\\(",
  "i",
);

/** Lanza si la sentencia no es una lectura simple (un único SELECT/WITH). */
export function exigirSoloLectura(texto: string): void {
  const limpio = sinLiteralesNiComentarios(texto).trim().replace(/;\s*$/, "");
  if (!/^(SELECT|WITH)\b/i.test(limpio)) {
    throw new Error("Consulta rechazada: el portal está en solo lectura y solo admite SELECT.");
  }
  if (limpio.includes(";")) {
    throw new Error("Consulta rechazada: no se admiten varias sentencias.");
  }
  const m = PROHIBIDAS.exec(limpio);
  if (m) {
    throw new Error(`Consulta rechazada: "${m[0]}" no está permitido en solo lectura.`);
  }
}

export type Parametro = [nombre: string, tipo: sql.ISqlType | (() => sql.ISqlType), valor: unknown];

/** Ejecuta una consulta de lectura parametrizada. Nunca interpoles valores en el texto. */
export async function consultaCon<T>(texto: string, params: Parametro[] = []): Promise<T[]> {
  exigirSoloLectura(texto);
  const pool = await getPool();
  const req = pool.request();
  for (const [nombre, tipo, valor] of params) req.input(nombre, tipo, valor);
  const r = await req.query<T>(texto);
  return r.recordset ?? [];
}

/** Ejecuta una consulta de lectura sin parámetros. */
export const consulta = <T>(texto: string): Promise<T[]> => consultaCon<T>(texto);

export { sql };
