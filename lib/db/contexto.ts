import sql from "mssql";
import type { Parametro, TipoSql } from "./ejecutor";

// Contexto de sesión para la seguridad a nivel de fila (RLS) de sys_clientes.
//
// DMC_Core es compartida y sys_clientes protege tablas de cliente con políticas
// (sus migraciones 011 y 013): a la cuenta SQL de la app solo se le entregan las
// filas del cliente que la conexión declara con sp_set_session_context. Si no
// declara nada, no ve NINGUNA fila de esas tablas. Este portal lo declara así:
//
//   * una consulta con el parámetro @cliente (siempre el de la sesión) fija
//     cliente_id = @cliente;
//   * la búsqueda de la cuenta al ingresar, cuando todavía no se sabe de qué
//     cliente es, fija modo = 'login' (solo abre las tablas de cuentas);
//   * cualquier otra no declara nada.
//
// El pool NO reinicia la conexión entre peticiones: por eso las dos claves se
// escriben siempre (con NULL la que no corresponde) y sin @read_only, para que
// nada quede heredado de la petición anterior. Sin RLS en la base no tiene efecto.

export interface Contexto {
  texto: string;
  params: Parametro[];
}

const PREFIJO =
  "EXEC sp_set_session_context @key = N'cliente_id', @value = @__cliente;\n" +
  "EXEC sp_set_session_context @key = N'modo', @value = @__modo;\n";

/** El cliente declarado por la consulta (su parámetro @cliente), o null. */
export const clienteDe = (params: readonly Parametro[]): unknown => params.find(([n]) => n === "cliente")?.[2] ?? null;

/** Las sentencias que anteceden a una consulta y sus parámetros. */
export function contextoDe(params: readonly Parametro[], login = false): Contexto {
  const cliente = clienteDe(params);
  return {
    texto: PREFIJO,
    params: [
      ["__cliente", sql.BigInt as TipoSql, cliente],
      ["__modo", sql.VarChar(10), login && cliente === null ? "login" : null],
    ],
  };
}
