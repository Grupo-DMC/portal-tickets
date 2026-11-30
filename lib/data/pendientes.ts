// Dominios que el adaptador `db` todavía no lee. La mayoría ya tiene tabla en el
// esquema `tickets`; falta escribir las consultas. Los informa /api/salud y los
// documenta docs/DATOS_PENDIENTES.md. Sin dependencias de servidor.
export const DOMINIOS_PENDIENTES = [
  "tickets", "equipos", "cotizaciones", "despachos", "credenciales de locales", "trabajos planificados", "estadísticas",
] as const;
