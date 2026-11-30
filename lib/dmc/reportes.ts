// Reportes (#reportes), como renderReportes del prototipo, calculado en el
// servidor con las métricas compartidas (lib/dmc/metricas.ts).

import { SLA_H, TIPOS, type TipoFalla } from "./catalogos";
import { DIA, MES, MES_L, durFmt, iso, mayus, pct, plural } from "./formato";
import { indiceRepetidas, mesInicio, metricas, pctCls, pctTxt, sinPrueba, type Metricas } from "./metricas";
import { contexto, eqTxt, equipoDe, lugarDe, type DatosCliente } from "./portal";
import { tipoOf, type Ticket } from "./tickets";

export const PERIODOS = [3, 6, 12] as const;
export type Periodo = (typeof PERIODOS)[number];
export type ClaveOrdenRp = "n" | "sla" | "res" | "rep";
export type FiltrosRp = { per: Periodo; zona: string; tienda: string; orden: ClaveOrdenRp; dir: "asc" | "desc"; todas: boolean };

export function leerFiltrosRp(e: Record<string, string | string[] | undefined> | URLSearchParams): FiltrosRp {
  const uno = (k: string) => {
    if (e instanceof URLSearchParams) return (e.get(k) ?? "").slice(0, 120);
    const v = e[k];
    return (Array.isArray(v) ? v[0] : v ?? "").slice(0, 120);
  };
  const per = Number(uno("per"));
  const [k, d] = uno("orden").split(":");
  return {
    per: (PERIODOS as readonly number[]).includes(per) ? (per as Periodo) : 6,
    zona: uno("zona"),
    tienda: uno("tienda"),
    orden: (["n", "sla", "res", "rep"] as const).includes(k as ClaveOrdenRp) ? (k as ClaveOrdenRp) : "n",
    dir: d === "asc" ? "asc" : "desc",
    todas: uno("todas") === "1",
  };
}

/** [inicio, fin) del período `off` (0 = actual, 1 = el anterior de igual largo). */
export function rango(ahora: number, per: number, off = 0): [number, number] {
  const a = mesInicio(ahora, per - 1 + off * per);
  const b = off ? mesInicio(ahora, -1 + off * per) : ahora + 1;
  return [a, b];
}

type Delta = { txt: string; cls: "up" | "down" | "neu" };
function delta(cur: number | null, prev: number | null | undefined, buenoSiSube: boolean, unidad: "%" | "pts"): Delta {
  if (cur == null || prev == null || (!prev && unidad !== "pts")) return { txt: "Sin período anterior para comparar", cls: "neu" };
  const d = unidad === "pts" ? cur - prev : Math.round(((cur - prev) / prev) * 100);
  if (!d) return { txt: "Igual que el período anterior", cls: "neu" };
  return { txt: `${d > 0 ? "▲" : "▼"} ${Math.abs(d)}${unidad === "pts" ? " pts" : "%"} vs. período anterior`, cls: d > 0 === buenoSiSube ? "up" : "down" };
}

const mesCorto = (ms: number) => { const d = new Date(ms); return `${MES[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };

export function analizar(d: DatosCliente, f: FiltrosRp) {
  const c = contexto(d);
  const ahora = d.ahora;
  const reales = sinPrueba(d.tickets, c.nombreTienda);
  const repetidas = indiceRepetidas(reales, ahora);
  const tiendas = d.tiendas.filter((t) => t.activa);
  const zonas = [...new Set(tiendas.map((t) => t.zona).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  const zona = zonas.includes(f.zona) ? f.zona : "";
  const tiendasZ = tiendas.filter((t) => !zona || t.zona === zona).sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  const tienda = tiendasZ.some((t) => t.id === f.tienda) ? f.tienda : "";
  const enFiltro = (t: Ticket) => { const tn = c.tiendaOf(t.tienda); return (!zona || tn.zona === zona) && (!tienda || t.tienda === tienda); };
  const lista = (off: number, todo = false) => { const [a, b] = rango(ahora, f.per, off); return reales.filter((t) => t.creado >= a && t.creado < b && (todo || enFiltro(t))); };
  const datosDesde = reales.length ? Math.min(...reales.map((t) => t.creado)) - DIA : ahora;

  const [a] = rango(ahora, f.per, 0);
  const [pa, pb] = rango(ahora, f.per, 1);
  const prevOk = pa >= datosDesde;
  const L = lista(0);
  const M = metricas(L, ahora, repetidas);
  const P: Partial<Metricas> = prevOk ? metricas(lista(1), ahora, repetidas) : {};
  const desde = iso(a);
  const filtroQs = (extra: Record<string, string>) => {
    const q = new URLSearchParams({ desde, ...extra });
    return `/portal/tickets?${q}`;
  };

  const kpis = [
    { l: "Tickets en el período", v: String(M.n), s: `${M.abiertos} ${plural(M.abiertos, "sigue abierto", "siguen abiertos")}`, d: delta(M.n, P.n, false, "%"), alerta: false },
    { l: "Resueltos a tiempo", v: pctTxt(M.sla), s: `${M.ok} de ${M.ok + M.bad} dentro de ${SLA_H} h`, d: delta(M.sla, P.sla, true, "pts"), alerta: M.sla != null && M.sla < 70 },
    { l: "Tiempo de asignación", v: M.asig == null ? "—" : durFmt(M.asig), s: "promedio hasta tener técnico", d: delta(M.asig, P.asig, false, "%"), alerta: false },
    { l: "Tiempo de resolución", v: M.res == null ? "—" : durFmt(M.res), s: "promedio desde el ingreso", d: delta(M.res, P.res, false, "%"), alerta: false },
    { l: "Fallas repetidas", v: String(M.rep), s: `${pct(M.rep, M.n)}% de los tickets`, d: delta(M.rep, P.rep, false, "%"), alerta: false },
  ];

  // Cumplimiento por mes
  const sla = Array.from({ length: f.per }, (_, i) => {
    const m0 = mesInicio(ahora, f.per - 1 - i);
    const m1 = mesInicio(ahora, f.per - 2 - i);
    const x = metricas(L.filter((t) => t.creado >= m0 && t.creado < m1), ahora, repetidas);
    const mes = new Date(m0).getUTCMonth();
    return { m: mayus(MES[mes]), anio: new Date(m0).getUTCFullYear(), nombre: MES_L[mes], cur: i === f.per - 1, ok: x.ok, bad: x.bad, pend: x.pend, n: x.n, sla: x.sla, cls: pctCls(x.sla), txt: pctTxt(x.sla) };
  });

  // Por zona (sin el filtro de zona/tienda: es el selector)
  const todo = lista(0, true);
  const porZona = zonas.map((z) => {
    const x = metricas(todo.filter((t) => c.tiendaOf(t.tienda).zona === z), ahora, repetidas);
    return { z, n: x.n, sla: x.sla, cls: pctCls(x.sla), txt: pctTxt(x.sla), tiendas: tiendas.filter((t) => t.zona === z).length };
  });
  const mxZ = Math.max(1, ...porZona.map((r) => r.n));

  // Fallas más frecuentes (falla principal)
  const fallas = TIPOS.map((tp) => {
    const l = L.filter((t) => t.tipo === tp.k);
    const por = new Map<string, number>();
    for (const t of l) { const k = zona || tienda ? c.nombreTienda(t.tienda) : c.tiendaOf(t.tienda).zona || c.nombreTienda(t.tienda); por.set(k, (por.get(k) ?? 0) + 1); }
    const top = [...por].sort((x, y) => y[1] - x[1])[0] ?? null;
    return { k: tp.k as TipoFalla, n: tp.n, c: tp.c, v: l.length, top, tiendas: new Set(l.map((t) => t.tienda)).size };
  }).filter((r) => r.v).sort((x, y) => Number(x.k === "otro") - Number(y.k === "otro") || y.v - x.v);
  const mxF = Math.max(1, ...fallas.map((r) => r.v));

  // Equipos que vuelven a fallar
  const g = new Map<string, { serie: string; t: Ticket; rep: number }>();
  for (const t of L.filter((x) => repetidas.has(x.id))) {
    const e = g.get(t.serie) ?? { serie: t.serie, t, rep: 0 };
    e.rep++;
    if (t.creado > e.t.creado) e.t = t;
    g.set(t.serie, e);
  }
  const reps = [...g.values()].map((r) => ({ ...r, n: L.filter((t) => t.serie === r.serie).length }))
    .sort((x, y) => y.rep - x.rep || y.n - x.n).slice(0, 5)
    .map((r) => ({ serie: r.serie, rep: r.rep, n: r.n, equipo: eqTxt(equipoDe(r.t, c.tiendaOf(r.t.tienda))), tienda: c.nombreTienda(r.t.tienda), ultima: r.t.creado }));

  // Detalle por tienda
  const filas = tiendasZ.filter((t) => !tienda || t.id === tienda).map((tn) => {
    const l = L.filter((t) => t.tienda === tn.id);
    const m = metricas(l, ahora, repetidas);
    const cnt = new Map<string, number>();
    for (const t of l) cnt.set(t.tipo, (cnt.get(t.tipo) ?? 0) + 1);
    const top = [...cnt].sort((x, y) => y[1] - x[1])[0];
    return { id: tn.id, nombre: tn.nombre, lugar: lugarDe(tn), mall: tn.mall, zona: tn.zona, ...m, top: top ? { n: tipoOf(top[0] as TipoFalla).n, c: tipoOf(top[0] as TipoFalla).c, v: top[1] } : null, href: filtroQs({ tienda: tn.id }) };
  });
  const mul = f.dir === "asc" ? 1 : -1;
  const val = (r: (typeof filas)[number]) => r[f.orden] ?? -1;
  filas.sort((x, y) => (val(x) - val(y)) * mul || x.nombre.localeCompare(y.nombre, "es"));

  return {
    f: { ...f, zona, tienda }, zonas, tiendasZ: tiendasZ.map((t) => ({ id: t.id, nombre: t.nombre })),
    rangoTxt: `${mesCorto(a)} – ${mesCorto(ahora)} (${MES[new Date(ahora).getUTCMonth()]} en curso)${prevOk ? ` · comparado con ${mesCorto(pa)} – ${mesCorto(pb - 1)}` : ""}`,
    desde, lista: L, metricas: M, kpis, sla, porZona: porZona.map((r) => ({ ...r, w: pct(r.n, mxZ) })),
    fallas: fallas.map((r) => ({ ...r, w: pct(r.v, mxF), p: pct(r.v, L.length), href: filtroQs({ tipo: r.k, ...(tienda ? { tienda } : {}) }) })),
    reps, nRep: g.size, filas,
    total: filas.length > 1 ? M : null,
  };
}

/** Informes mensuales: los últimos 6 meses, todas las tiendas. */
export function informesMensuales(d: DatosCliente) {
  const c = contexto(d);
  const reales = sinPrueba(d.tickets, c.nombreTienda);
  const repetidas = indiceRepetidas(reales, d.ahora);
  return Array.from({ length: 6 }, (_, i) => {
    const m0 = mesInicio(d.ahora, i);
    const m1 = mesInicio(d.ahora, i - 1);
    const x = metricas(reales.filter((t) => t.creado >= m0 && t.creado < m1), d.ahora, repetidas);
    const mes = new Date(m0).getUTCMonth();
    return { i, clave: iso(m0).slice(0, 7), nombre: mayus(MES_L[mes]), anio: new Date(m0).getUTCFullYear(), cur: i === 0, n: x.n, sla: x.sla, cls: pctCls(x.sla), txt: pctTxt(x.sla) };
  });
}

/** Tickets de un mes (todas las tiendas, sin datos de prueba). */
export function ticketsDelMes(d: DatosCliente, clave: string): { lista: Ticket[]; m0: number } | null {
  if (!/^\d{4}-\d{2}$/.test(clave)) return null;
  const [y, m] = clave.split("-").map(Number);
  const m0 = Date.UTC(y, m - 1, 1);
  const m1 = Date.UTC(y, m, 1);
  const c = contexto(d);
  return { lista: sinPrueba(d.tickets, c.nombreTienda).filter((t) => t.creado >= m0 && t.creado < m1), m0 };
}
