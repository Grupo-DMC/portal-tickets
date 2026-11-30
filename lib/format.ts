import { SLA_HORAS } from "./catalogos";
import type { Estado, Prioridad, Ticket } from "./types";

export const dur = (h: number) => {
  const d = Math.floor(h / 24), r = h % 24;
  return d ? `${d}d ${r}h` : `${r}h`;
};

export const abierto = (t: Pick<Ticket, "est">) => t.est !== "Resuelto" && t.est !== "Cerrado";

const EST: Record<Estado, [string, string]> = {
  Nuevo: ["#e5dffa", "#3b2f8c"],
  Asignado: ["#d9e5f4", "#2c5c92"],
  "En terreno": ["#f5e3bd", "#85570c"],
  "En espera cliente": ["#d3c9ad", "#48443b"],
  Resuelto: ["#d7ecdd", "#1f6b45"],
  Cerrado: ["#ddd4bc", "#6e6859"],
};
export const estColor = (e: string): [string, string] => EST[e as Estado] ?? EST.Nuevo;

const PRIO: Record<Prioridad, [string, string]> = {
  Crítica: ["#a3312b", "#d24e48"],
  Alta: ["#85570c", "#c27d1c"],
  Media: ["#2c5c92", "#4d86c0"],
  Baja: ["#5e594d", "#7f7968"],
};
export const prioColor = (p: string): [string, string] => PRIO[p as Prioridad] ?? PRIO.Media;
export const pesoPrio = (p: string) => ({ Crítica: 4, Alta: 3, Media: 2, Baja: 1 })[p as Prioridad] ?? 0;

export type SlaInfo = { txt: string; fg: string; bg: string; pct: number };
export function slaInfo(t: Pick<Ticket, "est" | "hrs">, sla = SLA_HORAS): SlaInfo {
  if (!abierto(t)) return { txt: "Cumplido", fg: "#1f6b45", bg: "#d7ecdd", pct: 100 };
  const rest = sla - t.hrs;
  if (rest <= 0) return { txt: `Vencido hace ${dur(-rest)}`, fg: "#a3312b", bg: "#f6d3cf", pct: 100 };
  const warn = rest < 12;
  return { txt: `${dur(rest)} restantes`, fg: warn ? "#85570c" : "#48443b", bg: warn ? "#f5e3bd" : "#d3c9ad", pct: Math.round(100 * (1 - rest / sla)) };
}

export const iniciales = (n: string) => n.split(" ").map((w) => w[0]).join("").slice(0, 2);
