// Reglas del ticket y series de los gráficos, tal como las calcula el prototipo.
// Funciones puras: no consultan nada.

import type { AdjuntoVista } from "./adjunto-vista";
import { CIERRE_H, SLA_H, TIPOS, type ClaseSla, type Estado, type Prioridad, type TipoFalla } from "./catalogos";
import { DIA, H, MES, MES_L, durFmt, normalizar } from "./formato";

export type Equipo = { serie: string; modelo: string; ubic: string };
export type Tienda = { id: string; nombre: string; mall: string | null; zona: string; equipos: Equipo[] };
export type Mensaje = {
  autor: string;
  /** "local": lo escribió el encargado desde el portal del local. */
  rol: "dmc" | "cliente" | "local";
  fecha: number;
  txt: string;
  /** Nota interna de DMC: NUNCA sale hacia el cliente (la fuente la descarta). */
  interno?: boolean;
  /** Lo escribió la cuenta de la sesión ("Tú" en la conversación). */
  propio?: boolean;
};
/** Evento del recorrido que guarda la base (ticket_evento). */
export type Evento = { fecha: number; txt: string; hecho?: boolean };

export type Ticket = {
  id: string;
  creado: number;
  tienda: string;
  tipo: TipoFalla;
  prio: Prioridad;
  serie: string;
  desc: string;
  contacto: { nombre: string; tel: string };
  tecnico: string | null;
  asignado: number | null;
  visita: number | null;
  resuelto: number | null;
  test: boolean;
  creadoPor?: string;
  coment: Mensaje[];
  /** Todas las fallas marcadas, la principal primero (tickets.ticket_tipo). */
  tipos?: TipoFalla[];
  /** Qué hizo DMC (sql/004). */
  solucion?: string | null;
  /** Folio del ticket anterior relacionado (ticket_anterior_id, sql/004). */
  anterior?: string | null;
  /** Fotos y videos de la solicitud original. */
  adjuntos?: AdjuntoVista[];
  /** Estado guardado en la base. Sin él, se deduce de las fechas. */
  estadoFijo?: Estado;
  /** Cierre registrado (confirmado por el cliente o por DMC). */
  cerrado?: number | null;
  /** Quién lo cerró confirmando la solución. */
  cerradoPor?: string | null;
  /** El cierre guardado es el automático de las 72 h (lo persiste la mesa de ayuda). */
  cierreAuto?: boolean;
  /** Última actividad registrada (tickets.ticket.actualizado_en). */
  actualizado?: number;
  /** Quién ingresó la solicitud desde el portal del cliente. */
  autor?: string;
  /** "¿Desde cuándo pasa?" del formulario de la tienda: hoy, ayer, semana o antes. */
  desde?: string | null;
  eventos?: Evento[];
};

export const tipoOf = (k: TipoFalla) => TIPOS.find((t) => t.k === k) ?? TIPOS[TIPOS.length - 1];

export const resueltoT = (t: Ticket, ahora: number) => t.resuelto !== null && t.resuelto <= ahora;
/** Un resuelto se cierra solo a las 72 h; si alguien lo cerró antes, vale esa fecha. */
export const cierreOf = (t: Ticket, ahora: number) => {
  if (!resueltoT(t, ahora)) return null;
  if (t.cerrado != null && t.cerrado <= ahora) return t.cerrado;
  return (ahora - t.resuelto!) / H > CIERRE_H ? t.resuelto! + CIERRE_H * H : null;
};
export function estadoOf(t: Ticket, ahora: number): Estado {
  if (resueltoT(t, ahora)) return cierreOf(t, ahora) ? "cerrado" : "resuelto";
  if (t.estadoFijo && t.estadoFijo !== "resuelto" && t.estadoFijo !== "cerrado") return t.estadoFijo;
  return t.visita ? "en_visita" : t.tecnico ? "asignado" : "ingresado";
}
/** Fallas del ticket, la principal primero. */
export const tiposOf = (t: Ticket): TipoFalla[] => (t.tipos && t.tipos.length ? t.tipos : [t.tipo]);
export const tiposTxt = (t: Ticket) => tiposOf(t).map((k) => tipoOf(k).n).join(", ");
/** Última actividad: la registrada o la fecha más reciente del recorrido. */
export const actualizadoOf = (t: Ticket, ahora: number) =>
  Math.max(t.actualizado ?? 0, ...[t.creado, t.asignado, t.visita, t.resuelto, cierreOf(t, ahora)].filter((d): d is number => d !== null && d <= ahora));
/** ¿Estaba abierto en el instante `en`? */
export const abierto = (t: Ticket, en: number) => t.creado <= en && !(t.resuelto !== null && t.resuelto <= en);
export const edadH = (t: Ticket, ahora: number) => ((resueltoT(t, ahora) ? t.resuelto! : ahora) - t.creado) / H;

const RX_PRUEBA = /(^zz\b|\bprueba\b|sucursal falsa|cliente de pruebas|wertghngf|\btest\b)/;
/** Datos de prueba que llegan desde producción: se muestran marcados y no cuentan. */
export const esPrueba = (t: Ticket, nombreTienda: string) =>
  t.test || RX_PRUEBA.test(normalizar(nombreTienda)) || RX_PRUEBA.test(normalizar(t.desc));

const RX_CRED = /\b(clave|contrase(?:ñ|n)a|password|pass|pin|c[oó]digo de acceso)\b(\s*(?:del?\s+[\wáéíóúñ]+\s*)?(?:[:=]|\bes\b)\s*)(\S+)/gi;
/** Oculta claves escritas en textos libres. */
export const ocultarClaves = (txt: string) => txt.replace(RX_CRED, (_m, k: string, sep: string) => `${k}${sep}••••`);
/** Como credMask del prototipo: el texto con las claves ocultas y si se ocultó alguna. */
export function credMask(txt: string): { txt: string; hit: boolean } {
  const out = ocultarClaves(txt);
  return { txt: out, hit: out !== txt };
}

export type InfoSla = { cls: ClaseSla; txt: string; tip?: string; rank: number };
/** Pastilla de SLA de la lista, igual que slaInfo del prototipo. */
export function slaInfo(t: Ticket, ahora: number): InfoSla {
  const e = edadH(t, ahora);
  if (resueltoT(t, ahora)) {
    return e > SLA_H
      ? { cls: "miss", txt: "No cumplido", tip: `Se pasó ${durFmt(e - SLA_H)} del SLA`, rank: 1e6 + e }
      : { cls: "done", txt: "Cumplido", rank: 2e6 + e };
  }
  const r = SLA_H - e;
  return r < 0 ? { cls: "bad", txt: `Vencido hace ${durFmt(-r)}`, rank: r } : { cls: r < 12 ? "warn" : "ok", txt: `${durFmt(r)} restantes`, rank: r };
}

export function claseSla(t: Ticket, ahora: number): ClaseSla {
  const e = edadH(t, ahora);
  if (resueltoT(t, ahora)) return e > SLA_H ? "miss" : "done";
  return SLA_H - e < 0 ? "bad" : SLA_H - e < 12 ? "warn" : "ok";
}

const mesUTC = (ahora: number, atras: number) => {
  const d = new Date(ahora);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - atras, 1);
};
export const inicioMes = (ahora: number) => mesUTC(ahora, 0);
export const inicioMesAnterior = (ahora: number) => mesUTC(ahora, 1);
export const desde12m = (ahora: number) => mesUTC(ahora, 11);

export function serieMeses(lista: Ticket[], ahora: number) {
  return Array.from({ length: 12 }, (_, n) => {
    const i = 11 - n;
    const a = mesUTC(ahora, i);
    const b = mesUTC(ahora, i - 1);
    const m = new Date(a).getUTCMonth();
    return {
      lbl: MES[m],
      full: `${MES_L[m]} ${new Date(a).getUTCFullYear()}${i === 0 ? " (en curso)" : ""}`,
      cre: lista.filter((t) => t.creado >= a && t.creado < b).length,
      res: lista.filter((t) => t.resuelto !== null && t.resuelto >= a && t.resuelto < b && t.resuelto <= ahora).length,
    };
  });
}

export function serieSemanas(lista: Ticket[], ahora: number) {
  const d = new Date(ahora);
  const lunes = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return Array.from({ length: 12 }, (_, n) => {
    const a = lunes - (11 - n) * 7 * DIA;
    const b = a + 7 * DIA;
    const rs = lista.filter((t) => t.resuelto !== null && t.resuelto >= a && t.resuelto < b && t.resuelto <= ahora);
    return {
      a,
      n: rs.length,
      v: rs.length ? rs.reduce((s, t) => s + (t.resuelto! - t.creado) / H, 0) / rs.length : null,
      actual: n === 11,
    };
  });
}

export type Movimiento =
  | { k: "sys"; fecha: number; txt: string; hecho: boolean }
  | { k: "msg"; fecha: number; txt: string; autor: string; rol: Mensaje["rol"]; propio?: boolean };

export function movimientos(t: Ticket, ahora: number, usuarioCliente: string): Movimiento[] {
  const ev: Movimiento[] = [];
  const sys = (fecha: number | null, txt: string, hecho = false) => {
    if (fecha !== null && fecha <= ahora) ev.push({ k: "sys", fecha, txt, hecho });
  };
  sys(t.creado, t.creadoPor ? `Ingresado por ${t.creadoPor} desde el portal del local` : `Solicitud ingresada por ${t.autor || usuarioCliente}`);
  if (t.tecnico) sys(t.asignado, `Asignado a ${t.tecnico}`);
  sys(t.visita, "Técnico en tienda");
  for (const e of t.eventos ?? []) sys(e.fecha, e.txt, e.hecho);
  if (resueltoT(t, ahora)) sys(t.resuelto, "Marcado como resuelto", true);
  const c = cierreOf(t, ahora);
  sys(c, t.cerradoPor ? `Cerrado. ${t.cerradoPor} confirmó la solución` : t.cerrado != null && !t.cierreAuto ? "Cerrado por DMC" : `Cerrado automáticamente a las ${CIERRE_H} h`, true);
  for (const m of t.coment) if (!m.interno) ev.push({ k: "msg", fecha: m.fecha, txt: m.txt, autor: m.autor, rol: m.rol, propio: m.propio });
  return ev.map((e, i) => ({ e, i })).sort((a, b) => a.e.fecha - b.e.fecha || a.i - b.i).map((x) => x.e);
}

export const textoPlazo = (t: Ticket, ahora: number) => {
  const e = edadH(t, ahora);
  if (resueltoT(t, ahora)) return `Resuelto en ${durFmt(e)}`;
  return e > SLA_H ? `Vencido hace ${durFmt(e - SLA_H)}` : `Quedan ${durFmt(SLA_H - e)}`;
};
