// Mesa de ayuda DMC: bandeja, técnicos y clientes, tal como los calcula el prototipo
// (adBandeja / adTecnicos / adClientes). Funciones puras: no consultan nada; los datos
// llegan de lib/dmc/servidor/mesa.ts. Sin dependencias de servidor.
//
// La mesa muestra TODOS los tickets de la base: ninguno se oculta. Los de prueba
// (esPrueba) se marcan y, como en el portal (metricas.ts), no entran en los
// porcentajes ni promedios de servicio.

import { CARGA_MAXIMA, ESTADOS, PRIOS, SLA_H, iniciales, type ClaseSla, type Estado, type Prioridad } from "./catalogos";
import { DIA, H, durFmt, fechaLarga, normalizar, pct, plural } from "./formato";
import { pctCls, pctTxt } from "./metricas";
import { edadH, esPrueba, estadoOf, resueltoT, slaInfo, tipoOf, tiposTxt, type Ticket } from "./tickets";

/** Un ticket de la mesa: el del portal más a quién pertenece. `tienda` es el id de la sucursal. */
export type TicketMesa = Ticket & {
  dbId: number;
  clienteId: string;
  cliente: string;
  razon: string;
  tiendaNombre: string;
  mall: string | null;
  zona: string;
  modelo: string;
  ubicacion: string;
  tecnicoId: string | null;
  /** Personal de DMC que ingresó el ticket, si no lo hizo una cuenta de cliente. */
  autorDmc?: string;
};

export type TecnicoMesa = { id: string; nombre: string; activo: boolean };
export type ClienteMesa = {
  id: string; nombre: string; razon: string; activo: boolean;
  /** Tiendas activas. */
  tiendas: number;
  /** Administrador de la cuenta en el portal, si tiene uno. */
  contacto: string | null;
};

export type DatosMesa = {
  /** Hora de la base (hora de pared). */
  ahora: number;
  tickets: TicketMesa[];
  tecnicos: TecnicoMesa[];
  clientes: ClienteMesa[];
};

// ── Reglas de la cartera ────────────────────────────────────────────────────

const PRIO_ORD: Record<Prioridad, number> = { baja: 1, media: 2, alta: 3, critica: 4 };

const abiertoM = (t: TicketMesa, ahora: number) => !resueltoT(t, ahora);
export const porVencer = (t: TicketMesa, ahora: number) => {
  const r = SLA_H - edadH(t, ahora);
  return abiertoM(t, ahora) && r >= 0 && r < 12;
};
export const vencido = (t: TicketMesa, ahora: number) => abiertoM(t, ahora) && edadH(t, ahora) > SLA_H;
const real = (t: TicketMesa) => !esPrueba(t, t.tiendaNombre);
/** Resueltos en los últimos 30 días, sin datos de prueba. */
const resueltos30 = (lista: TicketMesa[], ahora: number) =>
  lista.filter((t) => resueltoT(t, ahora) && t.resuelto! >= ahora - 30 * DIA && real(t));
function servicio(r30: TicketMesa[], ahora: number) {
  const sla = r30.length ? pct(r30.filter((t) => edadH(t, ahora) <= SLA_H).length, r30.length) : null;
  const prom = r30.length ? r30.reduce((s, t) => s + edadH(t, ahora), 0) / r30.length : null;
  return { sla, prom };
}

export const estadoNombre = (e: Estado) => (e === "resuelto" ? "Por confirmar" : ESTADOS[e]);

/** Tickets abiertos de cada técnico (por id). */
export function cargas(d: Pick<DatosMesa, "tickets" | "ahora">): Map<string, number> {
  const m = new Map<string, number>();
  for (const t of d.tickets) if (t.tecnicoId && abiertoM(t, d.ahora)) m.set(t.tecnicoId, (m.get(t.tecnicoId) ?? 0) + 1);
  return m;
}

export type OpcionTecnico = { id: string; nombre: string; carga: number; lleno: boolean; sugerido: boolean; iniciales: string; /** % de la barra de carga. */ ancho: number };

/** Técnicos activos, del con menos carga al con más; el primero es el sugerido. */
export function opcionesTecnico(d: DatosMesa, excluir?: string | null): OpcionTecnico[] {
  const c = cargas(d);
  return d.tecnicos
    .filter((t) => t.activo && t.id !== excluir)
    .map((t) => ({ t, n: c.get(t.id) ?? 0 }))
    .sort((a, b) => a.n - b.n || a.t.nombre.localeCompare(b.t.nombre, "es"))
    .map(({ t, n }, i) => ({
      id: t.id, nombre: t.nombre, carga: n, lleno: n >= CARGA_MAXIMA, sugerido: i === 0, iniciales: iniciales(t.nombre),
      ancho: Math.min(100, (n / CARGA_MAXIMA) * 100),
    }));
}

export const textoCarga = (n: number) => `${n} ${plural(n, "abierto", "abiertos")}`;

export function contadoresMenu(d: DatosMesa) {
  const op = d.tickets.filter((t) => abiertoM(t, d.ahora));
  return { abiertos: op.length, sinAsignar: op.some((t) => !t.tecnicoId), clientes: d.clientes.length };
}

// ── Filtros de la bandeja (viven en la URL) ─────────────────────────────────

export const PESTANAS_MESA = [
  ["abiertos", "Abiertos"], ["ingresado", "Sin asignar"], ["asignado", "Asignados"], ["en_visita", "En visita"],
  ["resuelto", "Por confirmar"], ["cerrado", "Cerrados"], ["todos", "Todos"],
] as const;
export type PestanaMesa = (typeof PESTANAS_MESA)[number][0];
export const POR_TANDA = 40;

export type FiltrosMesa = {
  tab: PestanaMesa;
  q: string;
  /** id de cliente. Es un filtro de la vista: la mesa ya lee todos los clientes. */
  cli: string;
  /** id de técnico. */
  tec: string;
  prio: Prioridad | "";
  sit: "" | "riesgo" | "vencido";
  lim: number;
};
export const FILTROS_MESA: FiltrosMesa = { tab: "abiertos", q: "", cli: "", tec: "", prio: "", sit: "", lim: POR_TANDA };

export type Consulta = Record<string, string | string[] | undefined>;
export const uno = (e: Consulta, k: string) => {
  const v = e[k];
  return ((Array.isArray(v) ? v[0] : v) ?? "").slice(0, 120);
};

/** Lee los filtros de la URL. Todo valor desconocido se descarta. */
export function leerFiltrosMesa(e: Consulta): FiltrosMesa {
  const tab = uno(e, "tab");
  const prio = uno(e, "prio");
  const sit = uno(e, "sit");
  const lim = Math.trunc(Number(uno(e, "lim")));
  const id = (k: string) => (/^\d{1,18}$/.test(uno(e, k)) ? uno(e, k) : "");
  return {
    tab: PESTANAS_MESA.some(([k]) => k === tab) ? (tab as PestanaMesa) : "abiertos",
    q: uno(e, "q"),
    cli: id("cli"),
    tec: id("tec"),
    prio: Object.hasOwn(PRIOS, prio) ? (prio as Prioridad) : "",
    sit: sit === "riesgo" || sit === "vencido" ? sit : "",
    lim: lim > POR_TANDA ? Math.min(lim, 4000) : POR_TANDA,
  };
}

/** "" o "?tab=…", sin los valores por defecto. */
export function aQueryMesa(f: FiltrosMesa, cambios: Partial<FiltrosMesa> = {}): string {
  const x = { ...f, ...cambios };
  const p = new URLSearchParams();
  for (const k of ["tab", "q", "cli", "tec", "prio", "sit", "lim"] as const) {
    if (x[k] !== FILTROS_MESA[k]) p.set(k, String(x[k]));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}

/** La misma dirección con la ficha de un ticket abierta. */
export const conTicket = (ruta: string, folio: string) => `${ruta}${ruta.includes("?") ? "&" : "?"}ticket=${encodeURIComponent(folio)}`;

// ── Bandeja ─────────────────────────────────────────────────────────────────

export type FilaMesa = {
  id: string; color: string; tipos: string; cliente: string; tienda: string; desdeTienda: boolean; prueba: boolean;
  prio: { n: string; c: string }; tecnico: string | null; iniciales: string; abierto: boolean;
  estado: Estado; estadoN: string; sla: { cls: ClaseSla; txt: string }; edad: string;
};

export function filaMesa(t: TicketMesa, ahora: number): FilaMesa {
  const es = estadoOf(t, ahora);
  const sl = slaInfo(t, ahora);
  const abierto = abiertoM(t, ahora);
  const e = durFmt(edadH(t, ahora));
  return {
    id: t.id, color: tipoOf(t.tipo).c, tipos: tiposTxt(t), cliente: t.cliente, tienda: t.tiendaNombre, desdeTienda: !!t.creadoPor,
    prueba: !real(t), prio: { n: PRIOS[t.prio].n, c: PRIOS[t.prio].c }, tecnico: t.tecnico, iniciales: iniciales(t.tecnico ?? ""),
    abierto, estado: es, estadoN: estadoNombre(es), sla: { cls: sl.cls, txt: sl.txt }, edad: abierto ? `Abierto hace ${e}` : `Resuelto en ${e}`,
  };
}

export type Indicador = {
  k: string; etiqueta: string; valor: string; clase: string; sub: string;
  /** Filtros que aplica al pulsarlo; sin ellos no es un botón. */
  destino: string | null; activo: boolean;
};

export function indicadores(d: DatosMesa, f: FiltrosMesa): Indicador[] {
  const { ahora } = d;
  const op = d.tickets.filter((t) => abiertoM(t, ahora));
  const r30 = resueltos30(d.tickets, ahora);
  const { sla } = servicio(r30, ahora);
  const k = (id: string, etiqueta: string, n: number, color: string, sub: string, cambio: Partial<FiltrosMesa>): Indicador => ({
    k: id, etiqueta, valor: String(n), clase: n ? color : "", sub, destino: aQueryMesa(FILTROS_MESA, cambio),
    activo: cambio.sit ? f.sit === cambio.sit : f.tab === cambio.tab && !f.sit,
  });
  return [
    k("ingresado", "Sin asignar", op.filter((t) => !t.tecnicoId).length, "red", "esperan técnico", { tab: "ingresado" }),
    k("riesgo", "Por vencer", op.filter((t) => porVencer(t, ahora)).length, "amber", "quedan menos de 12 h", { sit: "riesgo" }),
    k("vencido", "SLA vencido", op.filter((t) => vencido(t, ahora)).length, "red", `más de ${SLA_H} h abiertos`, { sit: "vencido" }),
    k("en_visita", "Técnico en tienda", op.filter((t) => estadoOf(t, ahora) === "en_visita").length, "", "ahora mismo", { tab: "en_visita" }),
    k("resuelto", "Por confirmar", d.tickets.filter((t) => estadoOf(t, ahora) === "resuelto").length, "", "esperan al cliente", { tab: "resuelto" }),
    {
      k: "sla30", etiqueta: "A tiempo, 30 días", valor: pctTxt(sla), clase: sla == null ? "" : `c-${pctCls(sla)}`,
      sub: `${r30.length} ${plural(r30.length, "resuelto", "resueltos")}`, destino: null, activo: false,
    },
  ];
}

export type VistaBandeja = {
  fecha: string;
  filtros: FiltrosMesa;
  indicadores: Indicador[];
  pestanas: { k: PestanaMesa; n: string; cuenta: number; alerta: boolean }[];
  filas: FilaMesa[];
  /** Cuántos tickets más hay detrás de "Ver más". */
  restantes: number;
  chips: [keyof FiltrosMesa, string][];
  clientes: { id: string; nombre: string }[];
  tecnicos: { id: string; nombre: string }[];
  /** Para el menú de asignación rápida. */
  opciones: OpcionTecnico[];
  vacio: string;
};

const porNombre = <T extends { nombre: string }>(l: T[]) => [...l].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));

/** Tickets que pasan los filtros, menos la pestaña (sirve para contar por estado). */
export function filtrarMesa(d: DatosMesa, f: FiltrosMesa): TicketMesa[] {
  const q = normalizar(f.q.trim());
  return d.tickets.filter(
    (t) =>
      (!f.cli || t.clienteId === f.cli) &&
      (!f.tec || t.tecnicoId === f.tec) &&
      (!f.prio || t.prio === f.prio) &&
      (!f.sit || (f.sit === "riesgo" ? porVencer(t, d.ahora) : vencido(t, d.ahora))) &&
      (!q || normalizar([t.id, t.cliente, t.tiendaNombre, t.tecnico || "sin asignar", tiposTxt(t), t.serie].join(" ")).includes(q)),
  );
}

const enPestana = (t: TicketMesa, tab: PestanaMesa, ahora: number) =>
  tab === "todos" ? true : tab === "abiertos" ? abiertoM(t, ahora) : estadoOf(t, ahora) === tab;

/** Las pestañas de tickets abiertos van por urgencia; las demás, del más nuevo al más antiguo. */
export function ordenarMesa(lista: TicketMesa[], tab: PestanaMesa, ahora: number): TicketMesa[] {
  const urgencia = tab === "abiertos" || tab === "ingresado" || tab === "asignado" || tab === "en_visita";
  return [...lista].sort((a, b) =>
    urgencia ? slaInfo(a, ahora).rank - slaInfo(b, ahora).rank || PRIO_ORD[b.prio] - PRIO_ORD[a.prio] : b.creado - a.creado,
  );
}

export function vistaBandeja(d: DatosMesa, f: FiltrosMesa): VistaBandeja {
  const { ahora } = d;
  const base = filtrarMesa(d, f);
  const pestanas = PESTANAS_MESA.map(([k, n]) => {
    const cuenta = base.filter((t) => enPestana(t, k, ahora)).length;
    return { k, n, cuenta, alerta: k === "ingresado" && cuenta > 0 };
  });
  const lista = ordenarMesa(base.filter((t) => enPestana(t, f.tab, ahora)), f.tab, ahora);
  const filas = lista.slice(0, f.lim).map((t) => filaMesa(t, ahora));

  const chips: [keyof FiltrosMesa, string][] = [];
  if (f.cli) chips.push(["cli", `Cliente: ${d.clientes.find((c) => c.id === f.cli)?.nombre ?? base[0]?.cliente ?? f.cli}`]);
  if (f.tec) chips.push(["tec", `Técnico: ${d.tecnicos.find((t) => t.id === f.tec)?.nombre ?? f.tec}`]);
  if (f.prio) chips.push(["prio", `Prioridad: ${PRIOS[f.prio].n}`]);
  if (f.sit) chips.push(["sit", f.sit === "riesgo" ? "Por vencer (menos de 12 h)" : "SLA vencido"]);

  return {
    fecha: fechaLarga(ahora, ahora),
    filtros: f,
    indicadores: indicadores(d, f),
    pestanas,
    filas,
    restantes: lista.length - filas.length,
    chips,
    clientes: porNombre(d.clientes).map((c) => ({ id: c.id, nombre: c.nombre })),
    tecnicos: porNombre(d.tecnicos).map((t) => ({ id: t.id, nombre: t.nombre })),
    opciones: opcionesTecnico(d),
    vacio: f.q.trim() || chips.length ? "No hay tickets con estos filtros." : f.tab === "ingresado" ? "Todos los tickets tienen técnico." : "No hay tickets aquí.",
  };
}

// ── Técnicos ────────────────────────────────────────────────────────────────

export type TarjetaTecnico = {
  id: string; nombre: string; iniciales: string; activo: boolean;
  situacion: { clase: "vis" | "warn" | "ok"; etiqueta: string; detalle: string };
  carga: number; ancho: number; lleno: boolean;
  resueltos: number; sla: { txt: string; cls: string }; promedio: string;
  tickets: { id: string; sub: string; sla: { cls: ClaseSla; txt: string } }[];
};

export function vistaTecnicos(d: DatosMesa): { tarjetas: TarjetaTecnico[]; libres: string[]; minimo: string } {
  const { ahora } = d;
  const tarjetas = d.tecnicos
    .map((tec): TarjetaTecnico | null => {
      const suyos = d.tickets.filter((t) => t.tecnicoId === tec.id);
      const ab = suyos.filter((t) => abiertoM(t, ahora)).sort((a, b) => slaInfo(a, ahora).rank - slaInfo(b, ahora).rank);
      // Un técnico inactivo solo aparece mientras tenga tickets abiertos (hay que reasignarlos).
      if (!tec.activo && !ab.length) return null;
      const r30 = resueltos30(suyos, ahora);
      const s = servicio(r30, ahora);
      const enTienda = ab.find((t) => estadoOf(t, ahora) === "en_visita");
      const situacion: TarjetaTecnico["situacion"] = enTienda
        ? { clase: "vis", etiqueta: "En tienda", detalle: `${enTienda.cliente} · ${enTienda.tiendaNombre}` }
        : !tec.activo
          ? { clase: "warn", etiqueta: "Inactivo con tickets", detalle: "" }
          : ab.length
            ? { clase: "warn", etiqueta: "Con tickets pendientes", detalle: "" }
            : { clase: "ok", etiqueta: "Disponible", detalle: "" };
      return {
        id: tec.id, nombre: tec.nombre, iniciales: iniciales(tec.nombre), activo: tec.activo, situacion,
        carga: ab.length, ancho: Math.min(100, (ab.length / CARGA_MAXIMA) * 100), lleno: ab.length >= CARGA_MAXIMA,
        resueltos: r30.length, sla: { txt: pctTxt(s.sla), cls: pctCls(s.sla) }, promedio: s.prom == null ? "—" : durFmt(s.prom),
        tickets: ab.map((t) => {
          const sl = slaInfo(t, ahora);
          return { id: t.id, sub: `${t.cliente} · ${t.tiendaNombre}`, sla: { cls: sl.cls, txt: sl.txt } };
        }),
      };
    })
    .filter((x): x is TarjetaTecnico => x !== null)
    .sort((a, b) => b.carga - a.carga || a.nombre.localeCompare(b.nombre, "es"));
  const activos = tarjetas.filter((t) => t.activo);
  const min = activos.length ? Math.min(...activos.map((t) => t.carga)) : 0;
  return { tarjetas, libres: activos.filter((t) => t.carga === min).map((t) => t.nombre), minimo: textoCarga(min) };
}

// ── Clientes ────────────────────────────────────────────────────────────────

export type FilaCliente = {
  id: string; nombre: string; iniciales: string; sub: string;
  abiertos: number; sinTecnico: number; vencidos: number; porConfirmar: number; mes: number;
  sla: { txt: string; cls: string }; promedio: string;
};

/** Servicio por cliente: primero los que tienen tickets vencidos o sin técnico. */
export function vistaClientes(d: DatosMesa): FilaCliente[] {
  const { ahora } = d;
  const porCliente = new Map<string, TicketMesa[]>();
  for (const t of d.tickets) {
    const l = porCliente.get(t.clienteId);
    if (l) l.push(t);
    else porCliente.set(t.clienteId, [t]);
  }
  return d.clientes
    .map((c): FilaCliente => {
      const tk = porCliente.get(c.id) ?? [];
      const ab = tk.filter((t) => abiertoM(t, ahora));
      const s = servicio(resueltos30(tk, ahora), ahora);
      return {
        id: c.id, nombre: c.nombre, iniciales: iniciales(c.nombre),
        sub: [`${c.tiendas} ${plural(c.tiendas, "tienda", "tiendas")}`, c.contacto].filter(Boolean).join(" · "),
        abiertos: ab.length,
        sinTecnico: ab.filter((t) => !t.tecnicoId).length,
        vencidos: ab.filter((t) => vencido(t, ahora)).length,
        porConfirmar: tk.filter((t) => estadoOf(t, ahora) === "resuelto").length,
        mes: tk.filter((t) => t.creado >= ahora - 30 * DIA && real(t)).length,
        sla: { txt: pctTxt(s.sla), cls: pctCls(s.sla) },
        promedio: s.prom == null ? "" : `prom. ${durFmt(s.prom)}`,
      };
    })
    .sort((a, b) => b.vencidos - a.vencidos || b.sinTecnico - a.sinTecnico || b.abiertos - a.abiertos || a.nombre.localeCompare(b.nombre, "es"));
}

/** "hace 3h" si fue en las últimas 24 h; si no, la fecha y la hora. */
export const cuandoFue = (ms: number, ahora: number, stampDe: (ms: number) => string) => {
  const h = (ahora - ms) / H;
  return h < 24 ? `hace ${durFmt(Math.max(h, 1 / 60))}` : stampDe(ms);
};
