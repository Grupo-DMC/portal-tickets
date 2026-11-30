// Errores de la capa de base de datos y su clasificación. Sin dependencias de
// servidor: lo usan el pool, el ejecutor, /api/salud y las pruebas.

/** Mensaje que ve la persona cuando la base no responde. Sin detalles técnicos. */
export const MENSAJE_BASE_NO_RESPONDE =
  "No pudimos conectar con el sistema en este momento. Tu información está a salvo. Reintenta en unos segundos y, si sigue igual, avisa a tu ejecutivo de DMC.";

/**
 * La base no respondió (no conecta, se cortó la conexión o agotó el tiempo).
 * `causa` guarda el error del driver SOLO para el log del servidor: nunca se
 * muestra ni se serializa hacia el navegador.
 */
export class BaseNoDisponible extends Error {
  constructor(readonly causa?: unknown) {
    super("La base de datos no responde.");
    this.name = "BaseNoDisponible";
  }
}

interface ErrorDeDriver { code?: unknown; name?: unknown; number?: unknown; message?: unknown }

const comoDriver = (err: unknown): ErrorDeDriver => (typeof err === "object" && err !== null ? (err as ErrorDeDriver) : {});

// Códigos del driver (mssql/tedious) y de red que indican un corte de conexión.
const CODIGOS_DE_CONEXION = new Set([
  "ESOCKET", "ECONNRESET", "ECONNCLOSED", "ECONNREFUSED", "ENOTOPEN", "EHOSTUNREACH", "ENETUNREACH", "EAI_AGAIN", "ETIMEDOUT", "EPIPE",
]);

/**
 * Errores transitorios DE CONEXIÓN: reintentar tiene sentido porque la consulta
 * ni siquiera llegó (o se cortó) por la red. No incluye errores de SQL
 * (restricciones, sintaxis, permisos), logins rechazados ni consultas lentas.
 */
export function esErrorTransitorio(err: unknown): boolean {
  const e = comoDriver(err);
  if (typeof e.code === "string" && CODIGOS_DE_CONEXION.has(e.code)) return true;
  // Un tiempo agotado AL CONECTAR es ConnectionError; el de una consulta lenta es RequestError y no se repite.
  if (e.name === "ConnectionError" && e.code !== "ELOGIN") return true;
  return typeof e.message === "string" && /connection (is )?closed|connection lost|socket hang up/i.test(e.message);
}

/** ¿El fallo es que la base no responde (y no un error de la consulta misma)? */
export function esBaseNoDisponible(err: unknown): boolean {
  if (err instanceof BaseNoDisponible) return true;
  const e = comoDriver(err);
  if (esErrorTransitorio(err)) return true;
  if (e.code === "ELOGIN" || e.code === "ETIMEOUT" || e.code === "ENOCONN") return true;
  return e.name === "ConnectionError" || e.name === "PreparedStatementError";
}

/** Lo mínimo del error del driver que se puede escribir en el log: sin parámetros ni texto SQL. */
export function resumenDeError(err: unknown): { nombre: string; codigo?: string; numero?: number; mensaje: string } {
  const causa = err instanceof BaseNoDisponible && err.causa !== undefined ? err.causa : err;
  const e = comoDriver(causa);
  return {
    nombre: typeof e.name === "string" ? e.name : "Error",
    ...(typeof e.code === "string" ? { codigo: e.code } : {}),
    ...(typeof e.number === "number" ? { numero: e.number } : {}),
    mensaje: typeof e.message === "string" ? e.message.slice(0, 300) : "sin mensaje",
  };
}
