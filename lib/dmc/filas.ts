// Filas de la lista de tickets ya formateadas en el servidor (textos, colores y
// "hace X" calculados con la hora del servidor). La pantalla solo las pinta.

import { ESTADOS, PRIOS, type ClaseSla, type Estado, type Prioridad } from "./catalogos";
import { dmy, durFmt, etiquetaDia, haceCorto, hm, stamp } from "./formato";
import type { ResultadoLista } from "./lista";
import { eqTxt, equipoDe } from "./portal";
import { actualizadoOf, edadH, esPrueba, estadoOf, resueltoT, slaInfo, tipoOf, tiposOf, tiposTxt, type Ticket, type Tienda } from "./tickets";

export type FilaTicket = {
  id: string;
  prueba: boolean;
  tipoN: string;
  tipoC: string;
  /** Fallas adicionales a la principal ("+N"). */
  mas: number;
  tiposTxt: string;
  prio: Prioridad;
  prioN: string;
  prioC: string;
  tiendaId: string;
  tiendaN: string;
  equipo: string;
  serie: string;
  tecnico: string | null;
  creadoHm: string;
  creadoFull: string;
  edadTxt: string;
  sla: { cls: ClaseSla; txt: string; tip?: string };
  estado: Estado;
  estadoN: string;
  actTxt: string;
  actTitulo: string;
};

export type GrupoDia = { clave: string; etiqueta: string; n: number };

export function filaDe(t: Ticket, tiendaOf: (id: string) => Tienda, ahora: number): FilaTicket {
  const tn = tiendaOf(t.tienda);
  const tp = tipoOf(t.tipo);
  const pr = PRIOS[t.prio];
  const sl = slaInfo(t, ahora);
  const e = edadH(t, ahora);
  const act = actualizadoOf(t, ahora);
  const est = estadoOf(t, ahora);
  return {
    id: t.id,
    prueba: esPrueba(t, tn.nombre),
    tipoN: tp.n,
    tipoC: tp.c,
    mas: tiposOf(t).length - 1,
    tiposTxt: tiposTxt(t),
    prio: t.prio,
    prioN: pr.n,
    prioC: pr.c,
    tiendaId: tn.id,
    tiendaN: tn.nombre,
    equipo: eqTxt(equipoDe(t, tn)),
    serie: t.serie,
    tecnico: t.tecnico,
    creadoHm: hm(t.creado),
    creadoFull: `${dmy(t.creado)} ${hm(t.creado)}`,
    edadTxt: resueltoT(t, ahora) ? `Resuelto en ${durFmt(e)}` : `Abierto hace ${durFmt(e)}`,
    sla: { cls: sl.cls, txt: sl.txt, tip: sl.tip },
    estado: est,
    estadoN: ESTADOS[est],
    actTxt: `Act. ${haceCorto(act, ahora)}`,
    actTitulo: `Última actualización: ${stamp(act)}`,
  };
}

/** Grupos por día de la página visible, con el total del día en toda la lista. */
export function gruposDe(r: ResultadoLista, ahora: number): Record<string, GrupoDia> {
  const total = new Map<string, number>();
  for (const t of r.lista) { const k = dmy(t.creado); total.set(k, (total.get(k) ?? 0) + 1); }
  const out: Record<string, GrupoDia> = {};
  for (const t of r.pagina) {
    const k = dmy(t.creado);
    out[t.id] = { clave: k, etiqueta: etiquetaDia(t.creado, ahora), n: total.get(k) ?? 0 };
  }
  return out;
}
