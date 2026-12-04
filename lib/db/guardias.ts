// Guardias del texto SQL. Sin dependencias de servidor: las usan el ejecutor y
// las pruebas.
//
// Defensa en profundidad: la barrera real son los permisos de `dmc_app_portal`
// en la base. Esto evita que un error de código llegue siquiera a enviar una
// sentencia que no corresponde.

/**
 * Quita comentarios, literales de texto, identificadores entre comillas y entre
 * corchetes. Es UN solo recorrido, carácter a carácter y en orden de aparición:
 * así un `--` dentro de un literal no se confunde con un comentario (ni al revés).
 * Lo que queda es solo el SQL ejecutable. Si algo queda sin cerrar, lanza.
 */
export function sinLiteralesNiComentarios(texto: string): string {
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

// Lo que NUNCA debe salir desde la aplicación, ni siquiera dentro de una transacción.
const PROHIBIDAS_EN_ESCRITURA = new RegExp(
  "\\b(" +
    [
      "DELETE", "MERGE", "DROP", "ALTER", "CREATE", "TRUNCATE", "GRANT", "REVOKE", "DENY", "BACKUP", "RESTORE", "SHUTDOWN",
      "OPENROWSET", "OPENQUERY", "OPENDATASOURCE", "BULK", "WAITFOR", "DBCC", "KILL", "RECONFIGURE", "USE", "RAISERROR",
    ].join("|") +
    ")\\b|\\bxp_\\w+",
  "i",
);

const BORRAR_FOTO = /^\s*DELETE\s+FROM\s+seguridad\.usuario_cliente_foto\s+WHERE\s+usuario_cliente_id\s*=\s*@cuenta\s*;?\s*$/i;

/**
 * Sentencias de una transacción de escritura: solo INSERT, UPDATE, SELECT y el
 * procedimiento del folio. Sin DDL, sin DELETE (salvo la foto propia) y sin otros procedimientos.
 * Un UPDATE o un SELECT… FOR UPDATE nunca va sin WHERE de id: eso lo vigilan las
 * pruebas de cada escritura.
 */
export function exigirEscrituraAcotada(texto: string): void {
  // Único borrado permitido: quitar la foto de la propia cuenta, y solo en esta forma exacta.
  const limpio = sinLiteralesNiComentarios(texto).replace(BORRAR_FOTO, " ");
  const prohibida = PROHIBIDAS_EN_ESCRITURA.exec(limpio);
  if (prohibida) throw new Error(`Sentencia rechazada: "${prohibida[0]}" no está permitido en el portal.`);
  for (const m of limpio.matchAll(/\bEXEC(?:UTE)?\s+([\w.[\]]+)/gi)) {
    if (!/^(tickets\.)?sp_siguiente_folio_ticket$/i.test(m[1])) {
      throw new Error("Sentencia rechazada: solo se puede ejecutar sp_siguiente_folio_ticket.");
    }
  }
}
