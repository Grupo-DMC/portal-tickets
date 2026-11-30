// Cálculos del panel de administración. Puros (sin servidor ni base de datos) para
// poder probarlos solos; reciben los datos que ya leyó el repositorio.

import { SLA_HORAS } from "./catalogos";
import { abierto, pesoPrio } from "./format";
import type { Tienda, TicketRow } from "./types";

/** Fuera de la ventana comprometida de respuesta. */
export const vencido = (t: Pick<TicketRow, "est" | "hrs">, sla = SLA_HORAS) => abierto(t) && t.hrs > sla;

/** Aún sin técnico: nadie lo ha tomado. */
export const sinAsignar = (t: Pick<TicketRow, "est">) => t.est === "Nuevo";

export type FiltroCola = "abiertos" | "vencidos" | "sin-asignar" | "criticos" | "todos";

export const FILTROS_COLA: readonly { clave: FiltroCola; etiqueta: string }[] = [
  { clave: "abiertos", etiqueta: "Abiertos" },
  { clave: "vencidos", etiqueta: "Fuera de SLA" },
  { clave: "sin-asignar", etiqueta: "Sin asignar" },
  { clave: "criticos", etiqueta: "Críticos" },
  { clave: "todos", etiqueta: "Todos" },
];

/** Lo que llegue por la URL: cualquier valor que no sea un filtro conocido cae en "abiertos". */
export function filtroDe(valor: unknown): FiltroCola {
  return FILTROS_COLA.find((f) => f.clave === valor)?.clave ?? "abiertos";
}

function cumple(t: TicketRow, filtro: FiltroCola, sla: number): boolean {
  switch (filtro) {
    case "abiertos": return abierto(t);
    case "vencidos": return vencido(t, sla);
    case "sin-asignar": return sinAsignar(t);
    case "criticos": return abierto(t) && (t.prio === "Crítica" || t.prio === "Alta");
    case "todos": return true;
  }
}

/**
 * Orden de atención: primero lo vencido, luego por prioridad y, a igual prioridad,
 * lo más antiguo. Los cerrados van al final.
 */
export function ordenarPorUrgencia(tickets: readonly TicketRow[], sla = SLA_HORAS): TicketRow[] {
  const peso = (t: TicketRow) => (abierto(t) ? (vencido(t, sla) ? 2 : 1) : 0);
  return [...tickets].sort((a, b) => peso(b) - peso(a) || pesoPrio(b.prio) - pesoPrio(a.prio) || b.hrs - a.hrs);
}

export function colaDeTickets(tickets: readonly TicketRow[], filtro: FiltroCola, sla = SLA_HORAS): TicketRow[] {
  return ordenarPorUrgencia(tickets.filter((t) => cumple(t, filtro, sla)), sla);
}

export function contarPorFiltro(tickets: readonly TicketRow[], sla = SLA_HORAS): Record<FiltroCola, number> {
  return Object.fromEntries(FILTROS_COLA.map((f) => [f.clave, tickets.filter((t) => cumple(t, f.clave, sla)).length])) as Record<FiltroCola, number>;
}

export type ResumenOperacion = {
  abiertos: number;
  vencidos: number;
  sinAsignar: number;
  enTerreno: number;
  criticos: number;
  tiendas: number;
  equipos: number;
  equiposFueraDeLinea: number;
  /** Porcentaje de tickets abiertos dentro de la ventana; null si no hay abiertos. */
  cumplimientoSla: number | null;
};

export function resumenOperacion(tickets: readonly TicketRow[], tiendas: readonly Tienda[], sla = SLA_HORAS): ResumenOperacion {
  const abiertos = tickets.filter(abierto);
  const vencidos = abiertos.filter((t) => vencido(t, sla)).length;
  const equipos = tiendas.flatMap((t) => t.eq);
  return {
    abiertos: abiertos.length,
    vencidos,
    sinAsignar: tickets.filter(sinAsignar).length,
    enTerreno: tickets.filter((t) => t.est === "En terreno").length,
    criticos: abiertos.filter((t) => t.prio === "Crítica").length,
    tiendas: tiendas.length,
    equipos: equipos.length,
    equiposFueraDeLinea: equipos.filter((e) => !e.on).length,
    cumplimientoSla: abiertos.length ? Math.round((100 * (abiertos.length - vencidos)) / abiertos.length) : null,
  };
}

export type CargaTecnico = { tecnico: string; abiertos: number; vencidos: number };

/** Tickets abiertos por técnico, de mayor a menor carga. Los sin asignar no cuentan. */
export function cargaPorTecnico(tickets: readonly TicketRow[], sla = SLA_HORAS): CargaTecnico[] {
  const por = new Map<string, CargaTecnico>();
  for (const t of tickets) {
    if (!abierto(t) || sinAsignar(t) || !t.tec.trim()) continue;
    const c = por.get(t.tec) ?? { tecnico: t.tec, abiertos: 0, vencidos: 0 };
    c.abiertos += 1;
    if (vencido(t, sla)) c.vencidos += 1;
    por.set(t.tec, c);
  }
  return [...por.values()].sort((a, b) => b.abiertos - a.abiertos || b.vencidos - a.vencidos || a.tecnico.localeCompare(b.tecnico, "es"));
}

/** Búsqueda de la barra superior: id, tienda, serie del equipo, técnico, tipo o descripción. Sin distinguir tildes ni mayúsculas. */
export function buscarTickets(tickets: readonly TicketRow[], texto: string): TicketRow[] {
  const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const q = norm(texto.trim());
  if (!q) return [...tickets];
  return tickets.filter((t) => norm([t.id, t.tiendaN, t.eq, t.tec, t.tipo, t.desc].join(" ")).includes(q));
}
