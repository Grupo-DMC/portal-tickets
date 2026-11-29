// Dominios del portal que todavía no tienen tabla confirmada en la base. Los
// informa /api/salud y los documenta docs/DATOS_PENDIENTES.md. Sin dependencias
// de servidor: lo puede importar cualquiera.
export const DOMINIOS_PENDIENTES = [
  "tickets", "equipos", "cotizaciones", "despachos", "credenciales de locales", "trabajos planificados", "estadísticas",
] as const;
