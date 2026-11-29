// Se ejecuta una vez al arrancar cada instancia del servidor (antes de atender
// peticiones). Valida TODO el entorno de una vez: si falta una variable, el
// servidor falla al arrancar con un mensaje que las lista todas, en vez de
// romperse en la primera consulta de un usuario.
//
// No abre ninguna conexión a la base (eso lo comprueba /api/salud) y el build no
// lo ejecuta: `next build` funciona con variables de relleno.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  // `next build` también arranca el servidor para recolectar datos: no se valida allí.
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { validarEntorno } = await import("@/lib/env");
  validarEntorno();
}
