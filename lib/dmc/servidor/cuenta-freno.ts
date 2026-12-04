import "server-only";

// Freno de intentos sobre la contraseña ACTUAL en «Mi cuenta»: sin él, quien tome
// una sesión abierta podría probar contraseñas sin límite. En memoria, por
// instancia (como el freno del login): best-effort en serverless.

export const MAX_INTENTOS_CLAVE = 5;
const VENTANA_MS = 15 * 60 * 1000;
const intentos = new Map<number, { n: number; hasta: number }>();

/**
 * Reserva un intento ANTES de comparar la contraseña (así las peticiones en
 * paralelo no se saltan el tope). false = bloqueada: no hay que mirar la clave.
 */
export function tomarIntento(cuentaId: number, ahora = Date.now()): boolean {
  const e = intentos.get(cuentaId);
  if (!e || e.hasta <= ahora) {
    intentos.set(cuentaId, { n: 1, hasta: ahora + VENTANA_MS });
    if (intentos.size > 5000) intentos.delete(intentos.keys().next().value as number);
    return true;
  }
  if (e.n >= MAX_INTENTOS_CLAVE) return false;
  e.n += 1;
  return true;
}

/** El intento no llegó a probar nada (falló la base): se devuelve. */
export function devolverIntento(cuentaId: number): void {
  const e = intentos.get(cuentaId);
  if (e && e.n > 0) e.n -= 1;
}

export function olvidarIntentos(cuentaId: number): void {
  intentos.delete(cuentaId);
}

/** Solo para pruebas. */
export function reiniciarFreno(): void {
  intentos.clear();
}
