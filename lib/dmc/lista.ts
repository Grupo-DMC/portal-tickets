// Lista de tickets: filtros, orden y paginación. Se aplican EN EL SERVIDOR a
// partir de la URL (?tab=&q=&tienda=…); la pantalla solo cambia la URL.
// Funciones puras, iguales a tlBase / tlSorted del prototipo.

import { ESTADOS, PRIOS, SLA_H, TIPOS, type Estado, type Prioridad, type TipoFalla } from "./catalogos";
import { DIA, normalizar } from "./formato";
import { edadH, esPrueba, estadoOf, resueltoT, slaInfo, tiposTxt, type Ticket } from "./tickets";

export const PESTANAS = [
  ["todos", "Todos"], ["ingresado", "Ingresados"], ["asignado", "Asignados"], ["en_visita", "En visita"],
  ["resuelto", "Resueltos"], ["cerrado", "Cerrados"],
] as const;
export type Pestana = (typeof PESTANAS)[number][0];

export const SITUACIONES = [["todas", "Todas"], ["vigentes", "Vigentes"], ["sla", "SLA vencido"], ["resueltos", "Resueltos"]] as const;
export type Situacion = (typeof SITUACIONES)[number][0];

export const ORDENES = [
  ["creado:desc", "Más recientes primero"], ["creado:asc", "Más antiguos primero"], ["sla:asc", "SLA más urgente"],
  ["prio:desc", "Mayor prioridad"], ["id:desc", "N° de ticket"],
] as const;
export type ClaveOrden = "creado" | "sla" | "prio" | "id";
export type Direccion = "asc" | "desc";

export const POR_PAGINA = [20, 50, 100] as const;
export const SIN_TECNICO = "__none";

export type FiltrosLista = {
  tab: Pestana;
  q: string;
  tienda: string;
  tec: string;
  tipos: TipoFalla[];
  prios: Prioridad[];
  sit: Situacion;
  desde: string;
  hasta: string;
  /** Ocultar datos de prueba (por defecto sí). */
  test: boolean;
  orden: ClaveOrden;
  dir: Direccion;
  pag: number;
  por: (typeof POR_PAGINA)[number];
};

export const FILTROS_INICIALES: FiltrosLista = {
  tab: "todos", q: "", tienda: "", tec: "", tipos: [], prios: [], sit: "todas", desde: "", hasta: "", test: true,
  orden: "creado", dir: "desc", pag: 1, por: 50,
};

type Entrada = URLSearchParams | Record<string, string | string[] | undefined>;
const leer = (e: Entrada, k: string): string[] => {
  if (e instanceof URLSearchParams) return e.getAll(k);
  const v = e[k];
  return v === undefined ? [] : Array.isArray(v) ? v : [v];
};
const uno = (e: Entrada, k: string) => (leer(e, k)[0] ?? "").slice(0, 120);
const lista = (e: Entrada, k: string) => leer(e, k).flatMap((v) => v.split(",")).filter(Boolean);
const RX_FECHA = /^\d{4}-\d{2}-\d{2}$/;

/** Lee los filtros de la URL. Todo valor desconocido se descarta: nunca llega crudo a una consulta. */
export function leerFiltros(e: Entrada): FiltrosLista {
  const tab = uno(e, "tab");
  const sit = uno(e, "sit");
  const [orden, dir] = uno(e, "orden").split(":");
  const por = Number(uno(e, "por"));
  const pag = Math.trunc(Number(uno(e, "pag")));
  let desde = uno(e, "desde");
  let hasta = uno(e, "hasta");
  if (!RX_FECHA.test(desde)) desde = "";
  if (!RX_FECHA.test(hasta)) hasta = "";
  // "hasta" nunca antes de "desde": si llega así, se ignora "hasta".
  if (desde && hasta && hasta < desde) hasta = "";
  return {
    tab: PESTANAS.some(([k]) => k === tab) ? (tab as Pestana) : "todos",
    q: uno(e, "q").trim(),
    tienda: uno(e, "tienda"),
    tec: uno(e, "tec"),
    tipos: [...new Set(lista(e, "tipo"))].filter((k): k is TipoFalla => TIPOS.some((t) => t.k === k)),
    prios: [...new Set(lista(e, "prio"))].filter((k): k is Prioridad => k in PRIOS),
    sit: SITUACIONES.some(([k]) => k === sit) ? (sit as Situacion) : "todas",
    desde, hasta,
    test: uno(e, "prueba") !== "1",
    orden: (["creado", "sla", "prio", "id"] as const).includes(orden as ClaveOrden) ? (orden as ClaveOrden) : "creado",
    dir: dir === "asc" ? "asc" : "desc",
    pag: Number.isFinite(pag) && pag > 0 ? pag : 1,
    por: (POR_PAGINA as readonly number[]).includes(por) ? (por as FiltrosLista["por"]) : 50,
  };
}

/** Los filtros como query string, solo con lo que difiere de lo inicial. */
export function aQuery(f: FiltrosLista, cambios: Partial<FiltrosLista> = {}): string {
  const x = { ...f, ...cambios };
  const p = new URLSearchParams();
  if (x.tab !== "todos") p.set("tab", x.tab);
  if (x.q) p.set("q", x.q);
  if (x.tienda) p.set("tienda", x.tienda);
  if (x.tec) p.set("tec", x.tec);
  if (x.tipos.length) p.set("tipo", x.tipos.join(","));
  if (x.prios.length) p.set("prio", x.prios.join(","));
  if (x.sit !== "todas") p.set("sit", x.sit);
  if (x.desde) p.set("desde", x.desde);
  if (x.hasta) p.set("hasta", x.hasta);
  if (!x.test) p.set("prueba", "1");
  if (x.orden !== "creado" || x.dir !== "desc") p.set("orden", `${x.orden}:${x.dir}`);
  if (x.pag > 1) p.set("pag", String(x.pag));
  if (x.por !== 50) p.set("por", String(x.por));
  const s = p.toString();
  return s ? `?${s}` : "";
}

export type Contexto = {
  ahora: number;
  nombreTienda: (id: string) => string;
  equipoTxt: (t: Ticket) => string;
};

const PRIO_ORD: Record<Prioridad, number> = { baja: 1, media: 2, alta: 3, critica: 4 };

/** Todo menos la pestaña (sirve para contar por estado). */
export function filtrarBase(tickets: Ticket[], f: FiltrosLista, c: Contexto): Ticket[] {
  const q = normalizar(f.q);
  const d1 = f.desde ? Date.parse(`${f.desde}T00:00:00Z`) : null;
  const d2 = f.hasta ? Date.parse(`${f.hasta}T00:00:00Z`) + DIA - 1 : null;
  return tickets.filter((t) => {
    if (f.test && esPrueba(t, c.nombreTienda(t.tienda))) return false;
    if (f.tienda && t.tienda !== f.tienda) return false;
    if (f.tec && (f.tec === SIN_TECNICO ? t.tecnico : t.tecnico !== f.tec)) return false;
    // Como el prototipo (y Reportes): se filtra por la falla principal.
    if (f.tipos.length && !f.tipos.includes(t.tipo)) return false;
    if (f.prios.length && !f.prios.includes(t.prio)) return false;
    if (f.sit === "vigentes" && resueltoT(t, c.ahora)) return false;
    if (f.sit === "sla" && (resueltoT(t, c.ahora) || edadH(t, c.ahora) <= SLA_H)) return false;
    if (f.sit === "resueltos" && !resueltoT(t, c.ahora)) return false;
    if (d1 !== null && t.creado < d1) return false;
    if (d2 !== null && t.creado > d2) return false;
    if (!q) return true;
    return [t.id, c.nombreTienda(t.tienda), t.serie, c.equipoTxt(t), t.tecnico || "sin asignar", tiposTxt(t)].some((v) => normalizar(v).includes(q));
  });
}

export function ordenar(lista: Ticket[], f: FiltrosLista, ahora: number): Ticket[] {
  const m = f.dir === "asc" ? 1 : -1;
  const val = (t: Ticket): number | string =>
    f.orden === "prio" ? PRIO_ORD[t.prio] : f.orden === "sla" ? slaInfo(t, ahora).rank : f.orden === "id" ? t.id : t.creado;
  return lista
    .map((t) => ({ t, v: val(t) }))
    .sort((a, b) => (a.v < b.v ? -1 : a.v > b.v ? 1 : 0) * m || b.t.creado - a.t.creado)
    .map((x) => x.t);
}

export type ResultadoLista = {
  /** Cuántos hay en cada pestaña con los demás filtros aplicados. */
  conteos: Record<Pestana, number>;
  /** La lista completa ordenada (todas las páginas). */
  lista: Ticket[];
  pagina: Ticket[];
  pag: number;
  paginas: number;
  desde: number;
};

export function aplicar(tickets: Ticket[], f: FiltrosLista, c: Contexto): ResultadoLista {
  const base = filtrarBase(tickets, f, c);
  const conteos = Object.fromEntries(PESTANAS.map(([k]) => [k, 0])) as Record<Pestana, number>;
  conteos.todos = base.length;
  for (const t of base) conteos[estadoOf(t, c.ahora)]++;
  const lista = ordenar(f.tab === "todos" ? base : base.filter((t) => estadoOf(t, c.ahora) === f.tab), f, c.ahora);
  const paginas = Math.max(1, Math.ceil(lista.length / f.por));
  const pag = Math.min(f.pag, paginas);
  const desde = (pag - 1) * f.por;
  return { conteos, lista, pagina: lista.slice(desde, desde + f.por), pag, paginas, desde };
}

/** Filtros activos como chips quitables, con el texto del prototipo. */
export function chipsActivos(f: FiltrosLista, nombreTienda: (id: string) => string): [string, string][] {
  const c: [string, string][] = [];
  if (f.tienda) c.push(["tienda", `Tienda: ${nombreTienda(f.tienda)}`]);
  if (f.tec) c.push(["tec", `Técnico: ${f.tec === SIN_TECNICO ? "Sin asignar" : f.tec}`]);
  for (const k of f.tipos) c.push([`tipo:${k}`, TIPOS.find((t) => t.k === k)!.n]);
  for (const k of f.prios) c.push([`prio:${k}`, `Prioridad ${PRIOS[k].n.toLowerCase()}`]);
  if (f.sit !== "todas") c.push(["sit", SITUACIONES.find(([k]) => k === f.sit)![1]]);
  if (f.desde) c.push(["desde", `Desde ${f.desde.split("-").reverse().join("-")}`]);
  if (f.hasta) c.push(["hasta", `Hasta ${f.hasta.split("-").reverse().join("-")}`]);
  if (!f.test) c.push(["test", "Con datos de prueba"]);
  return c;
}

/** Quita un chip y vuelve a la primera página. */
export function quitarChip(f: FiltrosLista, k: string): FiltrosLista {
  if (k === "__all") return { ...FILTROS_INICIALES, orden: f.orden, dir: f.dir, por: f.por };
  const x = { ...f, pag: 1 };
  if (k.startsWith("tipo:")) x.tipos = f.tipos.filter((t) => t !== k.slice(5));
  else if (k.startsWith("prio:")) x.prios = f.prios.filter((t) => t !== k.slice(5));
  else if (k === "sit") x.sit = "todas";
  else if (k === "test") x.test = true;
  else if (k === "tienda" || k === "tec" || k === "desde" || k === "hasta") x[k] = "";
  return x;
}

export const nombreEstado = (e: Estado) => ESTADOS[e];
