// Tiendas (#tiendas y #tienda-{id}), como tiInfo / renderTiendas / renderTienda
// del prototipo. Puro: las métricas salen de lib/dmc/metricas.ts, las mismas
// que usan Reportes y el Panel.

import { ESTADOS, SLA_H, TIPOS, type ClaseSla, type Estado } from "./catalogos";
import { DIA, DIAS_L, MES, MES_L, dmy, durFmt, haceDias, hm, mayus, normalizar, pad, plural, stamp } from "./formato";
import { indiceRepetidas, mesInicio, metricas, pctTxt, sinPrueba, type Metricas } from "./metricas";
import { contexto, lugarDe, type DatosCliente, type Visita } from "./portal";
import { credMask, edadH, estadoOf, resueltoT, slaInfo, tiposOf, tiposTxt, type Ticket, type Tienda } from "./tickets";

export const EQ_TIPO: Record<string, string> = { "SD-8088": "Antena AM", "RF4210 RX": "Antena RF", "RF4210 TX": "Antena RF", "SD-601": "Desactivador" };
const EQ_PL: Record<string, [string, string]> = { "Antena AM": ["antena AM", "antenas AM"], "Antena RF": ["antena RF", "antenas RF"], Desactivador: ["desactivador", "desactivadores"] };

export type ClaseEstadoTienda = "bad" | "warn" | "rep" | "old" | "ok";
export type InfoTienda = {
  tn: Tienda;
  tk: Ticket[];
  tk12: Ticket[];
  ab: Ticket[];
  venc: Ticket[];
  vis: Visita[];
  vis12: Visita[];
  ult: Visita | undefined;
  ultPrev: Visita | undefined;
  prox: Visita | undefined;
  rep90: Ticket[];
  diasUlt: number;
  diasPrev: number;
  est: [ClaseEstadoTienda, string];
  rank: number;
  m: Metricas;
};

export const FILTROS_RAPIDOS = {
  abiertos: (i: InfoTienda) => i.ab.length > 0,
  rep: (i: InfoTienda) => i.rep90.length > 0,
  old: (i: InfoTienda) => i.diasPrev > 90,
} as const;
export type FiltroRapido = keyof typeof FILTROS_RAPIDOS;

export function infoTiendas(d: DatosCliente) {
  const c = contexto(d);
  const ahora = d.ahora;
  const reales = sinPrueba(d.tickets, c.nombreTienda);
  const repetidas = indiceRepetidas(reales, ahora);
  const desde12 = mesInicio(ahora, 11);
  const porTienda = new Map<string, Ticket[]>();
  for (const t of reales) { const l = porTienda.get(t.tienda) ?? []; l.push(t); porTienda.set(t.tienda, l); }
  const visPor = new Map<string, Visita[]>();
  for (const v of [...d.visitas].sort((a, b) => a.fecha - b.fecha)) { const l = visPor.get(v.tienda) ?? []; l.push(v); visPor.set(v.tienda, l); }

  const lista: InfoTienda[] = d.tiendas.filter((t) => t.activa).map((tn) => {
    const tk = porTienda.get(tn.id) ?? [];
    const tk12 = tk.filter((t) => t.creado >= desde12);
    const ab = tk.filter((t) => !resueltoT(t, ahora));
    const venc = ab.filter((t) => edadH(t, ahora) > SLA_H);
    const todas = visPor.get(tn.id) ?? [];
    const vis = todas.filter((v) => !v.programada && v.fecha <= ahora);
    const ult = vis[vis.length - 1];
    const prox = todas.find((v) => v.programada && v.fecha > ahora);
    const rep90 = tk.filter((t) => ahora - t.creado <= 90 * DIA && repetidas.has(t.id));
    const ultPrev = vis.filter((v) => v.prev).pop();
    const diasUlt = ult ? (ahora - ult.fecha) / DIA : 999;
    const diasPrev = ultPrev ? (ahora - ultPrev.fecha) / DIA : 999;
    const est: [ClaseEstadoTienda, string] = venc.length ? ["bad", "Ticket vencido"] : ab.length ? ["warn", "Ticket abierto"]
      : rep90.length ? ["rep", "Falla repetida"] : diasPrev > 90 ? ["old", "Sin mantención"] : ["ok", "Operativa"];
    const rank = { bad: 0, warn: 1, rep: 2, old: 3, ok: 4 }[est[0]];
    return { tn, tk, tk12, ab, venc, vis, vis12: vis.filter((v) => v.fecha >= desde12), ult, ultPrev, prox, rep90, diasUlt, diasPrev, est, rank, m: metricas(tk12, ahora, repetidas) };
  });
  return { lista, reales, repetidas, desde12, c };
}

const porNombre = (a: InfoTienda, b: InfoTienda) => a.tn.nombre.localeCompare(b.tn.nombre, "es");
/** Orden de la ficha (anterior / siguiente): primero las que necesitan atención. */
export const ordenFicha = (l: InfoTienda[]) => [...l].sort((a, b) => a.rank - b.rank || porNombre(a, b));

export type FiltrosTiendas = { q: string; zona: string; f: FiltroRapido | ""; orden: "estado" | "tickets" | "visita" | "nombre" };
export function leerFiltrosTiendas(e: Record<string, string | string[] | undefined>): FiltrosTiendas {
  const uno = (k: string) => { const v = e[k]; return (Array.isArray(v) ? v[0] : v ?? "").slice(0, 120); };
  const f = uno("f");
  const orden = uno("orden");
  return {
    q: uno("q").trim(),
    zona: uno("zona"),
    f: f in FILTROS_RAPIDOS ? (f as FiltroRapido) : "",
    orden: (["estado", "tickets", "visita", "nombre"] as const).includes(orden as FiltrosTiendas["orden"]) ? (orden as FiltrosTiendas["orden"]) : "estado",
  };
}

export function filtrarTiendas(l: InfoTienda[], f: FiltrosTiendas) {
  const q = normalizar(f.q);
  const ord: Record<FiltrosTiendas["orden"], (a: InfoTienda, b: InfoTienda) => number> = {
    estado: (a, b) => a.rank - b.rank || b.tk12.length - a.tk12.length,
    tickets: (a, b) => b.tk12.length - a.tk12.length,
    visita: (a, b) => b.diasUlt - a.diasUlt,
    nombre: porNombre,
  };
  return l
    .filter((i) => (!f.zona || i.tn.zona === f.zona) && (!f.f || FILTROS_RAPIDOS[f.f](i))
      && (!q || [i.tn.nombre, i.tn.mall ?? "", i.tn.zona, ...i.tn.equipos.map((e) => `${e.serie} ${e.modelo}`)].some((v) => normalizar(v).includes(q))))
    .sort((a, b) => ord[f.orden](a, b) || porNombre(a, b));
}

export type FilaTienda = {
  id: string; nombre: string; lugar: string; equipos: string; eqMalos: number;
  tk12: number; abiertos: number; aTiempo: string; ult: { fecha: string; hace: string; sub: string } | null;
  prox: { fecha: string; tipo: string } | null; est: [ClaseEstadoTienda, string];
};

export function equiposTxt(tn: Tienda) {
  const g = new Map<string, number>();
  for (const e of tn.equipos) { const k = EQ_TIPO[e.modelo] ?? e.modelo; g.set(k, (g.get(k) ?? 0) + 1); }
  return [...g].map(([k, n]) => `${n} ${(EQ_PL[k] ?? [k, k])[n > 1 ? 1 : 0]}`).join(" · ") || "Sin equipos registrados";
}

export function filaTienda(i: InfoTienda): FilaTienda {
  return {
    id: i.tn.id, nombre: i.tn.nombre, lugar: lugarDe(i.tn), equipos: equiposTxt(i.tn),
    eqMalos: new Set(i.rep90.map((t) => t.serie)).size,
    tk12: i.tk12.length, abiertos: i.ab.length, aTiempo: pctTxt(i.m.sla),
    ult: i.ult ? { fecha: dmy(i.ult.fecha), hace: haceDias(i.diasUlt), sub: `${i.ult.tipo} · ${i.ult.tecnico}` } : null,
    prox: i.prox ? { fecha: dmy(i.prox.fecha), tipo: i.prox.tipo } : null,
    est: i.est,
  };
}

export const CABECERA_TIENDAS = ["Tienda", "Mall", "Zona", "Equipos", "Tickets 12 m", "Abiertos", "% a tiempo", "Intervenciones 12 m", "Última intervención", "Tipo", "Próxima visita", "Estado"];
export const filaCsvTienda = (i: InfoTienda) => [
  i.tn.nombre, i.tn.mall || "Tienda de calle", i.tn.zona, i.tn.equipos.length, i.tk12.length, i.ab.length, pctTxt(i.m.sla), i.vis12.length,
  i.ult ? stamp(i.ult.fecha) : "", i.ult ? i.ult.tipo : "", i.prox ? dmy(i.prox.fecha) : "Sin programar", i.est[1],
];

// ── Ficha ───────────────────────────────────────────────────────────────────

export type ItemHistorial =
  | { k: "vis"; f: number; mes: string; dia: string; hora: string; folio: string; tipo: string; res: string; prev: boolean; quien: string; ticket: string | null; serie: string | null }
  | { k: "tk"; f: number; mes: string; dia: string; hora: string; id: string; tipos: string; desc: string; estado: Estado; estadoN: string; sla: { cls: ClaseSla; txt: string }; autor: string; serie: string };

export type Ficha = {
  id: string; nombre: string; empresa: string; mall: string | null; zona: string; nEquipos: number;
  est: [ClaseEstadoTienda, string];
  stats: [string, string, string, string?][];
  prox: null | { titulo: string; sub: string; cuenta: string };
  sinProx: string;
  equipos: { serie: string; tipo: string; sub: string; n12: number; rep: number }[];
  fallas: { n: string; c: string; v: number }[];
  encargado: { nombre: string; tel: string; telTxt: string } | null;
  historial: ItemHistorial[];
  meses: Record<string, string>;
  nav: { pos: number; total: number; prev: string | null; next: string | null };
};

export function armarFicha(d: DatosCliente, id: string, usuario: string): Ficha | null {
  const { lista, repetidas, desde12 } = infoTiendas(d);
  const i = lista.find((x) => x.tn.id === id);
  if (!i) return null;
  const ahora = d.ahora;
  const ord = ordenFicha(lista);
  const pos = ord.findIndex((x) => x.tn.id === id);
  const serieDe = new Map(i.tk.map((t) => [t.id, t.serie] as const));
  const mesDe = (f: number) => { const x = new Date(f); return `${x.getUTCFullYear()}-${x.getUTCMonth()}`; };
  const dia = (f: number) => { const x = new Date(f); return `${pad(x.getUTCDate())} ${MES[x.getUTCMonth()]}`; };

  const historial: ItemHistorial[] = [
    ...i.vis.map((v): ItemHistorial => ({
      k: "vis", f: v.fecha, mes: mesDe(v.fecha), dia: dia(v.fecha), hora: hm(v.fecha), folio: v.folio, tipo: v.tipo, res: credMask(v.res).txt, prev: v.prev,
      quien: `${v.tecnico}${v.dur ? ` · ${v.dur} min en tienda` : ""}`, ticket: v.ticket, serie: v.ticket ? serieDe.get(v.ticket) || null : null,
    })),
    ...i.tk.map((t): ItemHistorial => {
      const es = estadoOf(t, ahora);
      const sl = slaInfo(t, ahora);
      return {
        k: "tk", f: t.creado, mes: mesDe(t.creado), dia: dia(t.creado), hora: hm(t.creado), id: t.id, tipos: tiposTxt(t), desc: credMask(t.desc).txt,
        estado: es, estadoN: ESTADOS[es], sla: { cls: sl.cls, txt: sl.txt }, autor: t.creadoPor ? `${t.creadoPor}, portal del local` : t.autor || usuario, serie: t.serie,
      };
    }),
  ].sort((a, b) => b.f - a.f);
  const meses: Record<string, string> = {};
  for (const h of historial) if (!meses[h.mes]) { const x = new Date(h.f); meses[h.mes] = `${mayus(MES_L[x.getUTCMonth()])} ${x.getUTCFullYear()}`; }

  const fa = TIPOS.map((tp) => ({ n: tp.n, c: tp.c, v: i.tk12.filter((t) => tiposOf(t).includes(tp.k)).length })).filter((x) => x.v).sort((a, b) => b.v - a.v);
  const dP = i.prox ? Math.ceil((i.prox.fecha - ahora) / DIA) : null;
  const enc = d.encargados[id];
  return {
    id, nombre: i.tn.nombre, empresa: d.empresa.nombre, mall: i.tn.mall, zona: i.tn.zona, nEquipos: i.tn.equipos.length, est: i.est,
    stats: [
      ["Tickets 12 meses", String(i.tk12.length), i.ab.length ? `${i.ab.length} ${plural(i.ab.length, "abierto", "abiertos")}` : "ninguno abierto"],
      ["Resueltos a tiempo", pctTxt(i.m.sla), `dentro de ${SLA_H} h`, i.m.sla == null ? "na" : i.m.sla >= 90 ? "ok" : i.m.sla >= 70 ? "mid" : "low"],
      ["Resolución promedio", i.m.res == null ? "—" : durFmt(i.m.res), "desde el ingreso"],
      ["Intervenciones 12 meses", String(i.vis12.length), `${i.vis12.filter((v) => v.prev).length} de mantención`],
      ["Última visita de DMC", i.ult ? mayus(haceDias(i.diasUlt)) : "—", i.ult ? dmy(i.ult.fecha) : "sin visitas"],
    ],
    prox: i.prox ? {
      titulo: `${mayus(DIAS_L[new Date(i.prox.fecha).getUTCDay()])} ${new Date(i.prox.fecha).getUTCDate()} de ${MES_L[new Date(i.prox.fecha).getUTCMonth()]}`,
      sub: `${i.prox.tipo} · ${i.prox.tecnico}`,
      cuenta: `${dP! <= 1 ? "Mañana" : `En ${dP} días`} · ${hm(i.prox.fecha)}`,
    } : null,
    sinProx: `${i.ultPrev ? `La última mantención fue ${haceDias(i.diasPrev)}.` : ""} Si necesitas una revisión, crea una solicitud.`.trim(),
    equipos: i.tn.equipos.map((e) => {
      const l = i.tk.filter((t) => t.serie === e.serie);
      return {
        serie: e.serie, tipo: EQ_TIPO[e.modelo] ?? e.modelo, sub: [e.modelo, e.ubic].filter(Boolean).join(" · "),
        n12: l.filter((t) => t.creado >= desde12).length, rep: l.filter((t) => ahora - t.creado <= 90 * DIA && repetidas.has(t.id)).length,
      };
    }),
    fallas: fa,
    encargado: enc ? { nombre: enc.nombre, tel: enc.tel.replace(/\D/g, ""), telTxt: enc.tel ? `+56 ${enc.tel.replace(/\D/g, "").replace(/^(\d)(\d{4})(\d{4})$/, "$1 $2 $3")}` : "Sin teléfono" } : null,
    historial, meses,
    nav: { pos, total: ord.length, prev: ord[pos - 1]?.tn.id ?? null, next: ord[pos + 1]?.tn.id ?? null },
  };
}

