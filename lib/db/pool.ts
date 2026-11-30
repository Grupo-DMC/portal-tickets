import "server-only";
import sql from "mssql";
import { getSqlConfig } from "./config";
import { BaseNoDisponible, esBaseNoDisponible, esErrorTransitorio } from "./errores";

// UN solo pool por instancia del servidor, perezoso: no se conecta a nada hasta
// la primera llamada a getPool(). Todo el acceso a la base pasa por aquí.
//
//  * La conexión inicial se reintenta (con espera creciente) SOLO si el fallo es
//    transitorio: red caída, conexión reseteada, servidor que aún no contesta.
//    Un login rechazado o una variable mal puesta no se reintenta.
//  * Si la conexión falla del todo se descarta la promesa, para que la siguiente
//    petición reconecte en vez de quedar clavada en el error.
//  * Una desconexión posterior (evento "error" del pool) también limpia el pool.
//
// En serverless (Vercel) el módulo vive lo que vive la instancia: el pool se
// reaprovecha entre invocaciones de la misma instancia y muere con ella.
//
// Se guarda en globalThis para que la recarga en caliente de `next dev` no deje
// pools huérfanos abiertos.

const INTENTOS_DE_CONEXION = 3;
const ESPERA_BASE_MS = 300;

const g = globalThis as unknown as { __dmcPool?: Promise<sql.ConnectionPool> | null };

const esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

async function conectar(): Promise<sql.ConnectionPool> {
  let ultimo: unknown;
  for (let intento = 0; intento < INTENTOS_DE_CONEXION; intento++) {
    const pool = new sql.ConnectionPool(getSqlConfig());
    try {
      await pool.connect();
      pool.on("error", () => {
        // Una desconexión del servidor deja el pool inservible: se descarta.
        if (g.__dmcPool) g.__dmcPool = null;
      });
      return pool;
    } catch (err) {
      ultimo = err;
      try { await pool.close(); } catch { /* ya cerrado */ }
      if (!esErrorTransitorio(err) || intento === INTENTOS_DE_CONEXION - 1) break;
      await esperar(ESPERA_BASE_MS * 2 ** intento);
    }
  }
  if (esBaseNoDisponible(ultimo)) throw new BaseNoDisponible(ultimo);
  throw ultimo;
}

export function getPool(): Promise<sql.ConnectionPool> {
  if (!g.__dmcPool) {
    g.__dmcPool = conectar().catch((err) => {
      g.__dmcPool = null;
      throw err;
    });
  }
  return g.__dmcPool;
}

/** Descarta el pool actual (p. ej. tras un corte de conexión) para que el siguiente uso reconecte. */
export async function reiniciarPool(): Promise<void> {
  const actual = g.__dmcPool;
  g.__dmcPool = null;
  if (!actual) return;
  try {
    await (await actual).close();
  } catch {
    /* ya estaba caído */
  }
}
