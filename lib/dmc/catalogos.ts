// Catálogos del Sistema de Tickets, copiados del prototipo. Sin dependencias de servidor.
// Independientes de lib/catalogos.ts (portal anterior): sus estados y colores son otros.

export const SLA_H = 48;
/** Un ticket resuelto se cierra solo a las 72 h si nadie lo reabre. */
export const CIERRE_H = 72;
/** Tickets abiertos que un técnico atiende cómodo a la vez. */
export const CARGA_MAXIMA = 5;

export const ESTADOS = {
  ingresado: "Ingresado",
  asignado: "Asignado",
  en_visita: "En visita",
  resuelto: "Resuelto",
  cerrado: "Cerrado",
} as const;
export type Estado = keyof typeof ESTADOS;

export const PRIOS = {
  baja: { n: "Baja", c: "#8E8696", h: "No afecta la operación. Se agenda en la próxima visita disponible." },
  media: { n: "Media", c: "#257de0", h: "Afecta parcialmente la protección de la tienda." },
  alta: { n: "Alta", c: "#E9A23B", h: "Un acceso queda sin protección o la alarma molesta a clientes." },
  critica: { n: "Crítica", c: "#B3261E", h: "La tienda no puede operar el sistema EAS." },
} as const;
export type Prioridad = keyof typeof PRIOS;

export const TIPOS = [
  { k: "conect", n: "Conectividad", c: "#6a4ce2" },
  { k: "falsa", n: "Falsa alarma", c: "#00b894" },
  { k: "nodet", n: "No detecta etiquetas", c: "#f47230" },
  { k: "dano", n: "Daño físico", c: "#257de0" },
  { k: "energ", n: "Energía", c: "#ee7fac" },
  { k: "sync", n: "Sincronización TX/RX", c: "#f2a600" },
  { k: "otro", n: "Otros", c: "#8E8696" },
] as const;
export type TipoFalla = (typeof TIPOS)[number]["k"];

/** Situación del plazo, como la pinta `.sla-p`. */
export type ClaseSla = "ok" | "warn" | "bad" | "done" | "miss";

export const iniciales = (nombre: string) =>
  nombre.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase();
