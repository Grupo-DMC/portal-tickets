// Portal de tienda (/local): catálogos del formulario y vistas armadas en el servidor,
// como lpInicio / lpTickets / lpTicket / lpSoporte del prototipo. Funciones puras:
// reciben los datos de UNA tienda (ya filtrados por cliente y tienda) y devuelven
// textos y números; la pantalla no calcula nada.

import { MAX_ADJUNTOS, MAX_BYTES_ADJUNTO } from "@/lib/adjuntos/tipos";
import type { AdjuntoVista } from "./adjunto-vista";
import { ESTADOS, PRIOS, iniciales, type Estado, type Prioridad, type TipoFalla } from "./catalogos";
import { DIA, DIAS_L, H, MES, MES_L, dmy, durFmt, hm, mayus, normalizar, stamp, telFmt } from "./formato";
import { pctCls, pctTxt, sinPrueba } from "./metricas";
import { contexto, equipoDe, eqTxt, lugarDe, type DatosCliente, type Visita } from "./portal";
import { EQ_TIPO, infoTiendas } from "./tiendas";
import { credMask, estadoOf, movimientos, resueltoT, tipoOf, tiposTxt, type Ticket } from "./tickets";

// ── Formulario "Reportar una falla" ─────────────────────────────────────────

/** [clave, título, ayuda, trazo del ícono] */
export const LP_TIPOS: readonly (readonly [TipoFalla, string, string, string])[] = [
  ["falsa", "Suena sin motivo", "La alarma se activa sola o con clientes sin productos.", "M11 5L6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14"],
  ["nodet", "No suena con etiquetas", "Pasan productos con etiqueta y la antena no alarma.", "M11 5L6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6"],
  ["energ", "No enciende", "La antena está apagada o sin luz.", "M13 2L3 14h9l-1 8 10-12h-9z"],
  ["dano", "Está golpeada o suelta", "El pedestal o la cubierta tiene daño físico.", "M12 3 2 20h20L12 3zM12 10v4M12 17h.01"],
  ["conect", "Sin conexión", "El sistema de monitoreo muestra la antena desconectada.", "M2 9a15 15 0 0 1 20 0M5 13a10 10 0 0 1 14 0M8.5 16.5a5 5 0 0 1 7 0M12 20h.01"],
  ["sync", "Suena a ratos", "Alarma intermitente entre las antenas del acceso.", "M3 12h4l3-8 4 16 3-8h4"],
  ["otro", "Otra cosa", "Cuéntalo abajo, en Detalle.", "M12 17h.01M9.1 9a3 3 0 1 1 4 2.8c-.7.4-1.1 1-1.1 1.7V14"],
];
export const LP_URG: readonly (readonly [Prioridad, string, string])[] = [
  ["baja", "Puedo vender normal", "Funciona, pero algo raro pasa."],
  ["media", "Molesta, pero protege", "Suena de más o falla a ratos."],
  ["alta", "Un acceso sin protección", "Una de las antenas no funciona."],
  ["critica", "La tienda está desprotegida", "Ninguna antena funciona o no se puede vender."],
];
export const LP_DESDE: readonly (readonly [string, string])[] = [["hoy", "Hoy"], ["ayer", "Ayer"], ["semana", "Esta semana"], ["antes", "Hace más tiempo"]];
export const CODIGOS_DESDE = LP_DESDE.map(([k]) => k);
export const desdeTxt = (k: string | null | undefined) => LP_DESDE.find(([c]) => c === k)?.[1] ?? "";
export const IC_EQ = "M12 12h.01M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8";
export const tipoIc = (k: TipoFalla) => LP_TIPOS.find((x) => x[0] === k)?.[3] ?? IC_EQ;

/** Reglas del formulario (las mismas que valida el servidor). */
export const REGLAS = { descMin: 10, descMax: 600, nombreMin: 3, nombreMax: 80, maxArchivos: MAX_ADJUNTOS, maxBytes: MAX_BYTES_ADJUNTO } as const;
export type SeccionReporte = "eq" | "tipo" | "urg" | "ev" | "det";
export const SECCIONES: readonly SeccionReporte[] = ["eq", "tipo", "urg", "ev", "det"];
export const NOMBRE_SECCION: Record<SeccionReporte, string> = { eq: "equipo", tipo: "qué pasa", urg: "urgencia", ev: "evidencia", det: "detalle" };

// ── Fechas ──────────────────────────────────────────────────────────────────

const inicioDia = (ms: number) => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };

/** "hoy 08:45", "ayer 18:00", "12 nov 09:10" (ntWhen del prototipo). */
export function cuando(fecha: number, ahora: number): string {
  if (ahora - fecha < 2 * 60e3 && ahora >= fecha) return "recién";
  const n = Math.round((inicioDia(ahora) - inicioDia(fecha)) / DIA);
  const d = new Date(fecha);
  return n === 0 ? `hoy ${hm(fecha)}` : n === 1 ? `ayer ${hm(fecha)}` : `${d.getUTCDate()} ${MES[d.getUTCMonth()]} ${hm(fecha)}`;
}

/** Separador de día de una conversación. */
function diaChat(fecha: number, ahora: number): string {
  const t = cuando(fecha, ahora).replace(/ \d\d:\d\d$/, "");
  return t === "hoy" || t === "recién" ? "Hoy" : t === "ayer" ? "Ayer" : t;
}

// ── Avance del reporte ──────────────────────────────────────────────────────

export const lpPaso = (e: Estado) => ({ ingresado: 1, asignado: 2, en_visita: 3, resuelto: 4, cerrado: 4 })[e];
const ETAPAS = ["Recibido", "Técnico asignado", "Técnico en tienda", "Solucionado"];

export type Progreso = { n: number; etiqueta: string; detalle: string };
export function progreso(t: Ticket, ahora: number): Progreso {
  const n = lpPaso(estadoOf(t, ahora));
  return {
    n, etiqueta: ETAPAS[n - 1],
    detalle: t.tecnico && n < 4 ? t.tecnico : resueltoT(t, ahora) ? stamp(t.resuelto!) : "Buscando técnico",
  };
}

export type TarjetaReporte = {
  id: string; estado: Estado; estadoN: string; resumen: string; progreso: Progreso;
};
const tarjeta = (t: Ticket, c: ReturnType<typeof contexto>, ahora: number): TarjetaReporte => ({
  id: t.id, estado: estadoOf(t, ahora), estadoN: ESTADOS[estadoOf(t, ahora)],
  resumen: `${tiposTxt(t)} · ${c.equipoTxt(t)} · ${cuando(t.creado, ahora)}`, progreso: progreso(t, ahora),
});

// ── Inicio ──────────────────────────────────────────────────────────────────

export type UltimoMensaje = { de: "dmc" | "local"; autor: string; fecha: number; txt: string };
export type Inicio = {
  saludo: string; nombre: string; tienda: string; lugar: string;
  equipos: { serie: string; tipo: string; ubic: string; estado: "ok" | "vis" | "warn"; estadoN: string }[];
  nEquipos: number;
  mes: number; en12: number; abiertos: number;
  sla: { txt: string; cls: string };
  asignacion: string;
  enCurso: TarjetaReporte[];
  proxima: null | { titulo: string; sub: string };
  ultimo: null | { de: "dmc" | "local"; autor: string; cuando: string; txt: string };
};

export function armarInicio(d: DatosCliente, tiendaId: string, usuario: string, ultimo: UltimoMensaje | null): Inicio | null {
  const info = infoTiendas(d).lista.find((i) => i.tn.id === tiendaId);
  if (!info) return null;
  const ahora = d.ahora;
  const c = contexto(d);
  const m0 = Date.UTC(new Date(ahora).getUTCFullYear(), new Date(ahora).getUTCMonth(), 1);
  const abiertos = info.ab.slice().sort((a, b) => b.creado - a.creado);
  const asg = info.tk12.filter((t) => t.asignado !== null && t.asignado <= ahora);
  const asgProm = asg.length ? asg.reduce((s, t) => s + (t.asignado! - t.creado) / H, 0) / asg.length : null;
  const hr = new Date(ahora).getUTCHours();
  const prox = info.prox;
  return {
    saludo: hr < 12 ? "Buenos días" : hr < 20 ? "Buenas tardes" : "Buenas noches",
    nombre: usuario.split(" ")[0] ?? usuario, tienda: info.tn.nombre, lugar: lugarDe(info.tn),
    equipos: info.tn.equipos.map((e) => {
      const t = info.ab.find((x) => x.serie === e.serie);
      const est = !t ? ["ok", "Funcionando"] as const : estadoOf(t, ahora) === "en_visita" ? ["vis", "Técnico revisando"] as const : ["warn", "Falla reportada"] as const;
      return { serie: e.serie, tipo: EQ_TIPO[e.modelo] ?? e.modelo, ubic: e.ubic, estado: est[0], estadoN: est[1] };
    }),
    nEquipos: info.tn.equipos.length,
    mes: info.tk.filter((t) => t.creado >= m0).length, en12: info.tk12.length, abiertos: abiertos.length,
    sla: { txt: pctTxt(info.m.sla), cls: pctCls(info.m.sla) },
    asignacion: asgProm == null ? "—" : durFmt(asgProm),
    enCurso: abiertos.map((t) => tarjeta(t, c, ahora)),
    proxima: prox ? proximaTxt(prox) : null,
    ultimo: ultimo ? { de: ultimo.de, autor: ultimo.de === "dmc" ? "Mesa de ayuda DMC" : "Tú", cuando: cuando(ultimo.fecha, ahora), txt: credMask(ultimo.txt).txt } : null,
  };
}

function proximaTxt(v: Visita) {
  const f = new Date(v.fecha);
  return { titulo: `${mayus(DIAS_L[f.getUTCDay()])} ${f.getUTCDate()} de ${MES_L[f.getUTCMonth()]}`, sub: `${v.tipo} · ${v.tecnico} · ${hm(v.fecha)}` };
}

// ── Mis reportes ────────────────────────────────────────────────────────────

export const LP_PER: readonly (readonly [string, string])[] = [["mes", "Este mes"], ["3m", "3 meses"], ["12m", "12 meses"], ["todo", "Todo"]];
export const LP_TABS: readonly (readonly [string, string])[] = [["todos", "Todos"], ["abiertos", "En curso"], ["confirmar", "Por confirmar"], ["cerrados", "Cerrados"]];
export type Periodo = "mes" | "3m" | "12m" | "todo";
export type Pestana = "todos" | "abiertos" | "confirmar" | "cerrados";
const POR_PAGINA = 20;

export type FiltrosReportes = { tab: Pestana; per: Periodo; q: string; lim: number };
export function leerFiltrosReportes(e: Record<string, string | string[] | undefined>): FiltrosReportes {
  const uno = (k: string) => { const v = e[k]; return (Array.isArray(v) ? v[0] : v ?? "").slice(0, 100); };
  const tab = uno("tab"), per = uno("per"), lim = Number(uno("lim"));
  return {
    tab: LP_TABS.some(([k]) => k === tab) ? (tab as Pestana) : "todos",
    per: LP_PER.some(([k]) => k === per) ? (per as Periodo) : "12m",
    q: uno("q").trim(),
    lim: Number.isFinite(lim) && lim >= POR_PAGINA ? Math.min(Math.floor(lim / POR_PAGINA) * POR_PAGINA, 1000) : POR_PAGINA,
  };
}
export const FILTROS_PREDETERMINADOS: FiltrosReportes = { tab: "todos", per: "12m", q: "", lim: POR_PAGINA };

/** Dirección de /local/reportes con estos filtros (solo lo que difiere del valor por defecto). */
export function hrefReportes(f: Partial<FiltrosReportes>): string {
  const p = new URLSearchParams();
  const x = { ...FILTROS_PREDETERMINADOS, ...f };
  if (x.tab !== "todos") p.set("tab", x.tab);
  if (x.per !== "12m") p.set("per", x.per);
  if (x.q) p.set("q", x.q);
  if (x.lim > POR_PAGINA) p.set("lim", String(x.lim));
  const s = p.toString();
  return s ? `/local/reportes?${s}` : "/local/reportes";
}

const desdePeriodo = (per: Periodo, ahora: number): number | null => {
  const d = new Date(ahora);
  return per === "mes" ? Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) : per === "3m" ? ahora - 90 * DIA : per === "12m" ? ahora - 365 * DIA : null;
};

export type FilaReporte = {
  id: string; estado: Estado; estadoN: string; abierto: boolean; tipoIc: string; tipoColor: string;
  titulo: string; sub: string; paso: number; detalle: { kind: "espera" | "conf" | "texto"; txt: string };
  /** "12 nov" o "12 nov 2025": la fecha corta de la columna de Soporte. */
  corta: string;
};
export type ListaReportes = {
  f: FiltrosReportes;
  resumen: { k: Pestana; l: string; n: number; sub: string; color: string }[];
  titulo: string; total: number;
  grupos: { clave: string; etiqueta: string; n: number; filas: FilaReporte[] }[];
  vacio: string; restan: number; siguientes: number; hayFiltros: boolean;
};

const duracion = (t: Ticket) => durFmt((t.resuelto! - t.creado) / H);

export function filaReporte(t: Ticket, c: ReturnType<typeof contexto>, ahora: number): FilaReporte {
  const es = estadoOf(t, ahora), tp = tipoOf(t.tipo), abierto = !resueltoT(t, ahora);
  const detalle: FilaReporte["detalle"] = abierto
    ? t.tecnico ? { kind: "texto", txt: `${lpPaso(es) === 3 ? "En tienda" : "Asignado"}: ${t.tecnico}` } : { kind: "espera", txt: "Buscando técnico" }
    : es === "resuelto" ? { kind: "conf", txt: "Confirma si quedó funcionando" } : { kind: "texto", txt: `Solucionado en ${duracion(t)}` };
  return {
    id: t.id, estado: es, estadoN: ESTADOS[es], abierto, tipoIc: tipoIc(t.tipo), tipoColor: tp.c, titulo: tiposTxt(t),
    sub: `${c.equipoTxt(t)} · Reportado ${cuando(t.creado, ahora)}`, paso: lpPaso(es), detalle,
    corta: (() => { const x = new Date(t.creado); return `${x.getUTCDate()} ${MES[x.getUTCMonth()]}${x.getUTCFullYear() !== new Date(ahora).getUTCFullYear() ? ` ${x.getUTCFullYear()}` : ""}`; })(),
  };
}

export function armarListaReportes(d: DatosCliente, tiendaId: string, f: FiltrosReportes): ListaReportes {
  const ahora = d.ahora;
  const c = contexto(d);
  const todos = sinPrueba(d.tickets, c.nombreTienda).filter((t) => t.tienda === tiendaId).sort((a, b) => b.creado - a.creado);
  const desde = desdePeriodo(f.per, ahora);
  const q = normalizar(f.q);
  const base = todos.filter((t) => (desde === null || t.creado >= desde)
    && (!q || normalizar([t.id, tiposTxt(t), c.equipoTxt(t), t.tecnico ?? "", t.desc].join(" ")).includes(q)));
  const G: Record<Pestana, Ticket[]> = {
    todos: base,
    abiertos: base.filter((t) => !resueltoT(t, ahora)),
    confirmar: base.filter((t) => estadoOf(t, ahora) === "resuelto"),
    cerrados: base.filter((t) => estadoOf(t, ahora) === "cerrado"),
  };
  const lista = G[f.tab];
  const vis = lista.slice(0, f.lim);
  const perTxt = (LP_PER.find((x) => x[0] === f.per) ?? LP_PER[2])[1].toLowerCase();
  const mesKey = (t: Ticket) => { const x = new Date(t.creado); return x.getUTCFullYear() * 12 + x.getUTCMonth(); };
  const hoyKey = new Date(ahora).getUTCFullYear() * 12 + new Date(ahora).getUTCMonth();
  const grupos: ListaReportes["grupos"] = [];
  for (const t of vis) {
    const k = mesKey(t);
    let g = grupos.at(-1);
    if (!g || g.clave !== String(k)) {
      const x = new Date(t.creado);
      const este = k === hoyKey;
      g = {
        clave: String(k),
        etiqueta: `${este ? "Este mes · " : ""}${MES_L[x.getUTCMonth()]}${x.getUTCFullYear() !== new Date(ahora).getUTCFullYear() || !este ? ` ${x.getUTCFullYear()}` : ""}`,
        n: lista.filter((y) => mesKey(y) === k).length, filas: [],
      };
      grupos.push(g);
    }
    g.filas.push(filaReporte(t, c, ahora));
  }
  const subPeriodo = f.per === "todo" ? "desde el inicio" : f.per === "mes" ? "este mes" : `últimos ${perTxt}`;
  return {
    f,
    resumen: [
      { k: "abiertos", l: "En curso", n: G.abiertos.length, sub: G.abiertos.length ? "DMC los está atendiendo" : "Nada pendiente", color: "amber" },
      { k: "confirmar", l: "Por confirmar", n: G.confirmar.length, sub: G.confirmar.length ? "Dinos si quedó funcionando" : "Nada por confirmar", color: "green" },
      { k: "cerrados", l: "Cerrados", n: G.cerrados.length, sub: f.per === "todo" ? "en total" : `en ${f.per === "mes" ? "este mes" : `los últimos ${perTxt}`}`, color: "" },
      { k: "todos", l: "Todos", n: G.todos.length, sub: subPeriodo, color: "" },
    ],
    titulo: (LP_TABS.find((x) => x[0] === f.tab) ?? LP_TABS[0])[1], total: lista.length, grupos,
    vacio: q ? `No hay reportes que coincidan con “${f.q}”.` : f.tab === "abiertos" ? "No tienes reportes en curso. Todo funcionando."
      : f.tab === "confirmar" ? "No hay reportes esperando tu confirmación." : "No hay reportes en este período.",
    restan: lista.length - vis.length, siguientes: Math.min(POR_PAGINA, lista.length - vis.length),
    hayFiltros: f.tab !== "todos" || !!f.q || f.per !== "12m",
  };
}

// ── Detalle del reporte ─────────────────────────────────────────────────────

export type LineaConversacion =
  | { k: "dia"; txt: string }
  | { k: "sys"; txt: string; hecho: boolean; hora: string }
  | { k: "msg"; clase: "me" | "dmc" | "loc"; av: string; autor: string; oficina: boolean; hora: string; txt: string };

export type DetalleReporte = {
  id: string; estado: Estado; estadoN: string; resumen: string; progreso: Progreso;
  porConfirmar: null | { solucion: string };
  cerrado: boolean; conversacion: LineaConversacion[];
  datos: { reportado: string; reportadoPor: string; desde: string; urgencia: { n: string; c: string }; tecnico: string | null; recibe: { nombre: string; tel: string } };
  desc: string; adjuntos: AdjuntoVista[];
};

export function armarDetalleReporte(t: Ticket, d: DatosCliente): DetalleReporte {
  const ahora = d.ahora;
  const c = contexto(d);
  const es = estadoOf(t, ahora);
  const conv: LineaConversacion[] = [];
  let ultimoDia = "";
  for (const x of movimientos(t, ahora, d.empresa.nombre)) {
    const dk = dmy(x.fecha);
    if (dk !== ultimoDia) { ultimoDia = dk; conv.push({ k: "dia", txt: diaChat(x.fecha, ahora) }); }
    if (x.k === "sys") { conv.push({ k: "sys", txt: x.txt, hecho: x.hecho, hora: hm(x.fecha) }); continue; }
    const yo = x.propio === true;
    conv.push({
      k: "msg", clase: yo ? "me" : x.rol === "dmc" ? "dmc" : "loc", av: x.rol === "dmc" ? "DMC" : iniciales(x.autor),
      autor: yo ? "Tú" : x.autor, oficina: x.rol === "cliente", hora: hm(x.fecha), txt: credMask(x.txt).txt,
    });
  }
  return {
    id: t.id, estado: es, estadoN: ESTADOS[es],
    resumen: `${tiposTxt(t)} · ${eqTxt(equipoDe(t, c.tiendaOf(t.tienda)))}`, progreso: progreso(t, ahora),
    porConfirmar: es === "resuelto" ? { solucion: credMask(t.solucion || "DMC marcó el reporte como resuelto.").txt } : null,
    cerrado: es === "cerrado", conversacion: conv,
    datos: {
      reportado: stamp(t.creado), reportadoPor: t.creadoPor ?? (t.autor ? `${t.autor} (oficina)` : "Oficina"),
      desde: desdeTxt(t.desde), urgencia: { n: PRIOS[t.prio].n, c: PRIOS[t.prio].c }, tecnico: t.tecnico,
      recibe: { nombre: t.contacto.nombre, tel: t.contacto.tel ? telFmt(t.contacto.tel) : "" },
    },
    desc: credMask(t.desc).txt, adjuntos: t.adjuntos ?? [],
  };
}

// ── Soporte ─────────────────────────────────────────────────────────────────

export type MensajeSoporte = { id: number; de: "dmc" | "local"; autor: string; fecha: number; txt: string; propio: boolean };
export type LineaSoporte = { k: "dia"; txt: string } | { k: "msg"; clase: "me" | "dmc"; av: string; autor: string; hora: string; txt: string };

export function conversacionSoporte(msgs: MensajeSoporte[], ahora: number): LineaSoporte[] {
  const out: LineaSoporte[] = [];
  let ultimo = "";
  for (const m of msgs) {
    const dk = dmy(m.fecha);
    if (dk !== ultimo) { ultimo = dk; out.push({ k: "dia", txt: diaChat(m.fecha, ahora) }); }
    const yo = m.de === "local";
    out.push({ k: "msg", clase: yo ? "me" : "dmc", av: yo ? iniciales(m.autor) : "DMC", autor: yo ? "Tú" : m.autor, hora: hm(m.fecha), txt: credMask(m.txt).txt });
  }
  return out;
}

export type ReportesSoporte = { abiertos: FilaReporte[]; otros: FilaReporte[]; nAbiertos: number; nOtros: number; total: number };
export function reportesDeSoporte(d: DatosCliente, tiendaId: string): ReportesSoporte {
  const ahora = d.ahora;
  const c = contexto(d);
  const mis = sinPrueba(d.tickets, c.nombreTienda).filter((t) => t.tienda === tiendaId).sort((a, b) => b.creado - a.creado);
  const abiertos = mis.filter((t) => !resueltoT(t, ahora));
  const otros = mis.filter((t) => resueltoT(t, ahora));
  return {
    abiertos: abiertos.map((t) => filaReporte(t, c, ahora)), otros: otros.slice(0, 6).map((t) => filaReporte(t, c, ahora)),
    nAbiertos: abiertos.length, nOtros: otros.length, total: mis.length,
  };
}

/** Horario de la mesa de ayuda que muestra el prototipo. */
export const HORARIO_SOPORTE = ["Lunes a sábado, 9:00 a 20:00.", "Fuera de horario, las fallas críticas se atienden por teléfono."] as const;
