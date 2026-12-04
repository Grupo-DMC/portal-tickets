// Ficha del ticket en la mesa de ayuda (adSheet del prototipo): qué toca hacer,
// datos, descripción y la conversación completa, notas internas incluidas.
// Funciones puras. SOLO para la mesa: nada de esto se usa en el portal del cliente.

import type { AdjuntoVista } from "./adjunto-vista";
import { CIERRE_H, PRIOS, SLA_H, iniciales, type ClaseSla, type Estado, type Prioridad } from "./catalogos";
import { H, dmy, durFmt, etiquetaDiaChat, hm, stamp, telFmt } from "./formato";
import { cuandoFue, estadoNombre, opcionesTecnico, type DatosMesa, type OpcionTecnico, type TicketMesa } from "./mesa";
import { eqTxt, lugarDe } from "./portal";
import { credMask, edadH, esPrueba, estadoOf, slaInfo, tiposTxt } from "./tickets";

export type ComentarioMesa = {
  id: number; rol: "dmc" | "cliente" | "local"; autor: string; txt: string; interno: boolean; fecha: number;
};
export type EventoMesa = { tipo: string; titulo: string; fecha: number };
export type AdjuntoMesa = AdjuntoVista & { comentarioId: number | null };
export type DetalleMesa = { comentarios: ComentarioMesa[]; eventos: EventoMesa[]; adjuntos: AdjuntoMesa[] };

export type AccionFicha =
  | { k: "sin_tecnico"; espera: string; sugerido: string | null; opciones: OpcionTecnico[] }
  | { k: "asignado"; tecnico: string; desde: string; opciones: OpcionTecnico[] }
  | { k: "en_visita"; tecnico: string; llego: string }
  | { k: "resuelto"; solucion: string; cierraEn: string }
  | { k: "cerrado"; solucion: string; resumen: string };

export type LineaMesa =
  | { k: "dia"; txt: string }
  | { k: "sys"; txt: string; hecho: boolean; hora: string }
  | { k: "msg"; nota: boolean; clase: "me" | "loc"; av: string; quien: string; hora: string; txt: string; adjuntos: AdjuntoVista[] };

export type VistaFicha = {
  folio: string; cliente: string; razon: string; tienda: string; lugar: string; tipos: string; prueba: boolean;
  estado: Estado; estadoN: string; sla: { cls: ClaseSla; txt: string };
  accion: AccionFicha;
  prioridad: Prioridad;
  equipo: { titulo: string; serie: string | null };
  reportado: { fecha: string; por: string };
  contacto: { nombre: string; tel: string; telTxt: string } | null;
  desc: { txt: string; hit: boolean };
  adjuntos: AdjuntoVista[];
  chat: LineaMesa[];
  cerrado: boolean;
};

/** La ficha que pide la URL (?ticket=FOLIO). `vista` null: ese ticket no existe. */
export type FichaPedida = { folio: string; vista: VistaFicha | null };

const SIN_DETALLE = "No se registró el detalle de la solución.";

function accionDe(d: DatosMesa, t: TicketMesa, estado: Estado): AccionFicha {
  const { ahora } = d;
  const solucion = t.solucion ? credMask(t.solucion).txt : SIN_DETALLE;
  if (estado === "resuelto") {
    return { k: "resuelto", solucion, cierraEn: durFmt(Math.max(CIERRE_H - (ahora - t.resuelto!) / H, 0)) };
  }
  if (estado === "cerrado") {
    const e = edadH(t, ahora);
    return {
      k: "cerrado", solucion,
      resumen: t.resuelto === null ? "" : `Resuelto en ${durFmt(e)}${e > SLA_H ? `, ${durFmt(e - SLA_H)} sobre el SLA` : ", dentro del SLA"}.`,
    };
  }
  if (estado === "en_visita") {
    return { k: "en_visita", tecnico: t.tecnico ?? "El técnico", llego: t.visita === null ? "" : cuandoFue(t.visita, ahora, stamp) };
  }
  if (t.tecnico) {
    return { k: "asignado", tecnico: t.tecnico, desde: t.asignado === null ? "" : cuandoFue(t.asignado, ahora, stamp), opciones: opcionesTecnico(d, t.tecnicoId) };
  }
  const opciones = opcionesTecnico(d);
  return { k: "sin_tecnico", espera: durFmt(edadH(t, ahora)), sugerido: opciones[0]?.nombre ?? null, opciones };
}

const vista = ({ id, nombre, mime }: AdjuntoMesa): AdjuntoVista => ({ id, nombre, mime });

function conversacion(d: DatosMesa, t: TicketMesa, det: DetalleMesa): LineaMesa[] {
  const { ahora } = d;
  type Entrada = { fecha: number; linea: Exclude<LineaMesa, { k: "dia" }> };
  const entradas: Entrada[] = [];
  const sys = (fecha: number | null, txt: string, hecho = false) => {
    if (fecha !== null) entradas.push({ fecha, linea: { k: "sys", txt, hecho, hora: hm(fecha) } });
  };
  const hay = (tipo: string) => det.eventos.some((e) => e.tipo === tipo);

  // El ingreso sale del ticket; lo demás, de ticket_evento. Si un ticket antiguo no
  // tiene el evento, se dibuja desde sus fechas.
  sys(t.creado, t.creadoPor ? `Ingresado por ${t.creadoPor} desde el portal del local` : `Solicitud ingresada por ${t.autor || t.autorDmc || t.cliente}`);
  if (t.tecnico && !hay("asig")) sys(t.asignado, `Asignado a ${t.tecnico}`);
  if (!hay("visita")) sys(t.visita, "Técnico en tienda");
  for (const e of det.eventos) {
    if (e.tipo === "crea" || e.tipo === "nota") continue;
    sys(e.fecha, credMask(e.titulo).txt, e.tipo === "res" || e.tipo === "cierre");
  }
  const estado = estadoOf(t, ahora);
  if ((estado === "resuelto" || estado === "cerrado") && !hay("res")) sys(t.resuelto, "Marcado como resuelto", true);
  if (estado === "cerrado") {
    if (t.cerrado == null) sys(t.resuelto === null ? null : t.resuelto + CIERRE_H * H, `Cerrado automáticamente a las ${CIERRE_H} h`, true);
    else if (!hay("cierre")) sys(t.cerrado, "Cerrado", true);
  }

  for (const m of det.comentarios) {
    const dmc = m.interno || m.rol === "dmc";
    entradas.push({
      fecha: m.fecha,
      linea: {
        k: "msg", nota: m.interno, clase: dmc ? "me" : "loc", av: dmc ? "DMC" : iniciales(m.autor),
        quien: m.interno ? `${m.autor} · nota interna` : m.rol === "dmc" ? m.autor : `${m.autor} · ${m.rol === "local" ? "tienda" : "cliente"}`,
        hora: hm(m.fecha), txt: credMask(m.txt).txt, adjuntos: det.adjuntos.filter((a) => a.comentarioId === m.id).map(vista),
      },
    });
  }

  const chat: LineaMesa[] = [];
  let ultimoDia = "";
  for (const { fecha, linea } of entradas.map((e, i) => ({ ...e, i })).sort((a, b) => a.fecha - b.fecha || a.i - b.i)) {
    const dia = dmy(fecha);
    if (dia !== ultimoDia) { ultimoDia = dia; chat.push({ k: "dia", txt: etiquetaDiaChat(fecha, ahora) }); }
    chat.push(linea);
  }
  return chat;
}

export function vistaFicha(d: DatosMesa, t: TicketMesa, det: DetalleMesa): VistaFicha {
  const { ahora } = d;
  const estado = estadoOf(t, ahora);
  const sl = slaInfo(t, ahora);
  const tienda = { id: t.tienda, nombre: t.tiendaNombre, mall: t.mall, zona: t.zona, equipos: [] };
  const tel = t.contacto.tel.replace(/\D/g, "");
  return {
    folio: t.id, cliente: t.cliente, razon: t.razon, tienda: t.tiendaNombre, lugar: lugarDe(tienda), tipos: tiposTxt(t),
    prueba: esPrueba(t, t.tiendaNombre), estado, estadoN: estadoNombre(estado), sla: { cls: sl.cls, txt: sl.txt },
    accion: accionDe(d, t, estado),
    prioridad: t.prio,
    equipo: { titulo: eqTxt(t.serie ? { serie: t.serie, modelo: t.modelo, ubic: t.ubicacion } : null), serie: t.serie || null },
    reportado: {
      fecha: stamp(t.creado),
      por: t.creadoPor ? `${t.creadoPor} · portal del local` : t.autor ? `${t.autor} · oficina` : t.autorDmc ? `${t.autorDmc} · DMC` : "",
    },
    contacto: t.contacto.nombre || tel ? { nombre: t.contacto.nombre || "Sin nombre", tel, telTxt: tel ? `+56 ${telFmt(tel)}` : "" } : null,
    desc: credMask(t.desc),
    adjuntos: det.adjuntos.filter((a) => a.comentarioId === null).map(vista),
    chat: conversacion(d, t, det),
    cerrado: estado === "cerrado",
  };
}

export const OPCIONES_PRIORIDAD = (Object.keys(PRIOS) as Prioridad[]).map((k) => ({ k, n: PRIOS[k].n, c: PRIOS[k].c }));
