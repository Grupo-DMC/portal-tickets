// Definición ÚNICA de las métricas del servicio. La usan Tickets, Tiendas,
// Reportes y el Panel: si cambia una regla, cambia en todas las pantallas.
//
//   * "A tiempo"  = resuelto en 48 h o menos desde el ingreso (SLA_H).
//   * "Fuera de plazo" = resuelto en más de 48 h, o abierto y ya pasado de 48 h.
//   * Los tickets de prueba (esPrueba) NO entran en ninguna métrica.
//   * "Repetida"  = el mismo equipo (serie) tuvo otro ticket resuelto en los
//                   30 días anteriores a la creación de este.
//
// Funciones puras: sirven igual en el servidor, en pruebas y con la demo.

import { SLA_H } from "./catalogos";
import { DIA, H } from "./formato";
import { edadH, esPrueba, resueltoT, type Ticket } from "./tickets";

export const VENTANA_REPETIDA_DIAS = 30;

export type EstadoSla = "ok" | "bad" | "pend";
export const slaEst = (t: Ticket, ahora: number): EstadoSla => {
  const e = edadH(t, ahora);
  return resueltoT(t, ahora) ? (e <= SLA_H ? "ok" : "bad") : e > SLA_H ? "bad" : "pend";
};

/** Quita los datos de prueba. `nombreTienda` resuelve el nombre por id. */
export const sinPrueba = (lista: Ticket[], nombreTienda: (id: string) => string) => lista.filter((t) => !esPrueba(t, nombreTienda(t.tienda)));

/**
 * Ids de los tickets "repetidos". Se calcula una vez por lista completa del
 * cliente: por serie, ordenando por fecha, en O(n log n) y no O(n²).
 */
export function indiceRepetidas(reales: Ticket[], ahora: number): Set<string> {
  const porSerie = new Map<string, Ticket[]>();
  for (const t of reales) {
    if (!t.serie) continue;
    const l = porSerie.get(t.serie);
    if (l) l.push(t); else porSerie.set(t.serie, [t]);
  }
  const out = new Set<string>();
  const ventana = VENTANA_REPETIDA_DIAS * DIA;
  for (const l of porSerie.values()) {
    if (l.length < 2) continue;
    const resueltos = l.filter((u) => resueltoT(u, ahora)).map((u) => ({ id: u.id, r: u.resuelto! })).sort((a, b) => a.r - b.r);
    for (const t of l) {
      // ¿Algún OTRO ticket de la serie se resolvió en (creado - 30 d, creado]?
      if (resueltos.some((u) => u.id !== t.id && u.r <= t.creado && t.creado - u.r <= ventana)) out.add(t.id);
    }
  }
  return out;
}

export type Metricas = {
  n: number;
  ok: number;
  bad: number;
  pend: number;
  /** % resuelto a tiempo sobre los que ya tienen resultado (ok + bad). null sin datos. */
  sla: number | null;
  /** Promedio de horas hasta tener técnico. */
  asig: number | null;
  /** Promedio de horas hasta resolver. */
  res: number | null;
  rep: number;
  abiertos: number;
};

const promedio = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : null);

export function metricas(lista: Ticket[], ahora: number, repetidas: Set<string>): Metricas {
  let ok = 0, bad = 0, rep = 0, abiertos = 0;
  const asg: number[] = [], res: number[] = [];
  for (const t of lista) {
    const s = slaEst(t, ahora);
    if (s === "ok") ok++; else if (s === "bad") bad++;
    if (repetidas.has(t.id)) rep++;
    if (!resueltoT(t, ahora)) abiertos++;
    else res.push((t.resuelto! - t.creado) / H);
    if (t.asignado !== null && t.asignado <= ahora) asg.push((t.asignado - t.creado) / H);
  }
  return {
    n: lista.length, ok, bad, pend: lista.length - ok - bad,
    sla: ok + bad ? Math.round((ok * 100) / (ok + bad)) : null,
    asig: promedio(asg), res: promedio(res), rep, abiertos,
  };
}

export const pctCls = (v: number | null) => (v == null ? "na" : v >= 90 ? "ok" : v >= 70 ? "mid" : "low");
export const pctTxt = (v: number | null) => (v == null ? "—" : `${v}%`);

/** Inicio del mes `atras` meses antes del de `ahora` (hora de pared). */
export const mesInicio = (ahora: number, atras: number) => {
  const d = new Date(ahora);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - atras, 1);
};
