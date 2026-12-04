// Detalle del ticket (#ticket-{id}) armado en el servidor, como renderTicket del
// prototipo. Devuelve solo textos y números: la pantalla no calcula nada.

import type { AdjuntoVista } from "./adjunto-vista";
import { CIERRE_H, ESTADOS, PRIOS, SLA_H, type Estado } from "./catalogos";
import { dmy, durFmt, etiquetaDiaChat, fechaLarga, H, haceCorto, hm, pad, stamp, telFmt } from "./formato";
import { equipoDe, lugarDe } from "./portal";
import {
  actualizadoOf, cierreOf, credMask, edadH, esPrueba, estadoOf, movimientos, resueltoT, slaInfo, tipoOf, tiposOf, type Ticket, type Tienda,
} from "./tickets";
import { iniciales } from "./catalogos";

export type LineaChat =
  | { k: "dia"; txt: string }
  | { k: "sys"; txt: string; hecho: boolean; hora: string }
  | { k: "msg"; clase: "me" | "dmc" | "loc"; av: string; autor: string; hora: string; txt: string; hit: boolean };

export type RefTicket = { id: string; txt: string; estado: Estado; estadoN: string };

export type Detalle = {
  id: string;
  estado: Estado;
  estadoN: string;
  prueba: boolean;
  abierto: boolean;
  tipos: { n: string; c: string }[];
  prio: { n: string; c: string; h: string };
  tienda: { id: string; nombre: string; lugar: string };
  meta: string;
  pasos: { k: Estado; n: string; cls: "" | "done" | "now"; cuando: string; actual: boolean }[];
  gauge: { pct: number; color: string; grande: string; chico: string; titulo: string; linea: string };
  solucion: null | { pregunta: boolean; texto: string; pie: string };
  desc: { txt: string; hit: boolean };
  adjuntos: AdjuntoVista[];
  autor: { av: string; txt: string };
  chat: LineaChat[];
  nMsg: number;
  cerrado: boolean;
  datos: [string, string, string?][];
  contacto: { nombre: string; tel: string; telTxt: string } | null;
  tecnico: string | null;
  equipo: { titulo: string; sub: string; serie: string | null };
  historial: RefTicket[];
  historialTotal: number;
  historialHref: string;
  historialVacio: string;
  anterior: RefTicket | null;
};

export function armarDetalle(
  t: Ticket,
  o: { ahora: number; tiendaOf: (id: string) => Tienda; reales: Ticket[]; usuario: string; empresa: string; cargo: string; todos: Ticket[] },
): Detalle {
  const { ahora } = o;
  const est = estadoOf(t, ahora);
  const tn = o.tiendaOf(t.tienda);
  const pr = PRIOS[t.prio];
  const eq = equipoDe(t, tn);
  const sl = slaInfo(t, ahora);
  const e = edadH(t, ahora);
  const abierto = !resueltoT(t, ahora);
  const cierre = cierreOf(t, ahora);

  // Recorrido
  const pasos: [Estado, string, number | null][] = [
    ["ingresado", "Ingresado", t.creado], ["asignado", "Asignado", t.asignado],
    ["en_visita", "En tienda", t.visita !== null && t.visita <= ahora ? t.visita : null],
    ["resuelto", "Resuelto", resueltoT(t, ahora) ? t.resuelto : null], ["cerrado", "Cerrado", cierre],
  ];
  const cur = pasos.findIndex(([k]) => k === est);
  const corta = (d: number) => { const x = new Date(d); return `${pad(x.getUTCDate())}/${pad(x.getUTCMonth() + 1)} ${hm(d)}`; };

  // Anillo del SLA
  const vence = t.creado + SLA_H * H;
  const gauge = abierto
    ? {
        pct: e / SLA_H, color: sl.cls === "bad" ? "#FF8A80" : sl.cls === "warn" ? "#F2B65A" : "#C39BD3",
        grande: e > SLA_H ? `+${durFmt(e - SLA_H)}` : durFmt(SLA_H - e), chico: e > SLA_H ? "VENCIDO" : "RESTANTES",
        titulo: e > SLA_H ? "Fuera de plazo" : sl.cls === "warn" ? "Por vencer" : "En plazo",
        linea: `${e > SLA_H ? "Venció" : "Vence"} el ${dmy(vence)} a las ${hm(vence)}`,
      }
    : {
        pct: 1, color: e > SLA_H ? "#FF8A80" : "#5FD4A0", grande: durFmt(e), chico: "RESUELTO",
        titulo: e > SLA_H ? "No cumplido" : "Cumplido",
        linea: e > SLA_H ? `Se pasó ${durFmt(e - SLA_H)} del plazo` : `Con ${durFmt(SLA_H - e)} de margen`,
      };

  // Solución
  const autoCierre = est === "resuelto" ? t.resuelto! + CIERRE_H * H : null;
  const solucion = abierto ? null : {
    pregunta: est === "resuelto",
    texto: credMask(t.solucion || "DMC marcó el ticket como resuelto.").txt,
    pie: `${t.tecnico ? `${t.tecnico} · ` : ""}${stamp(t.resuelto!)}${autoCierre ? `. Si no respondes, se cierra solo el ${stamp(autoCierre)}.` : ""}`,
  };

  // Conversación con separadores por día
  const chat: LineaChat[] = [];
  let ultimoDia = "";
  for (const x of movimientos(t, ahora, o.usuario)) {
    const dk = dmy(x.fecha);
    if (dk !== ultimoDia) { ultimoDia = dk; chat.push({ k: "dia", txt: etiquetaDiaChat(x.fecha, ahora) }); }
    if (x.k === "sys") { chat.push({ k: "sys", txt: x.txt, hecho: x.hecho, hora: hm(x.fecha) }); continue; }
    const m = credMask(x.txt);
    const yo = x.rol === "cliente" && x.autor === o.usuario;
    const clase = yo ? "me" : x.rol === "dmc" ? "dmc" : "loc";
    chat.push({
      k: "msg", clase, av: x.rol === "dmc" ? "DMC" : iniciales(x.autor),
      autor: yo ? "Tú" : `${x.autor}${x.rol === "local" ? " · tienda" : ""}`, hora: hm(x.fecha), txt: m.txt, hit: m.hit,
    });
  }

  // Historial del equipo (o de la tienda si no hay equipo)
  const ref = (x: Ticket): RefTicket => { const es = estadoOf(x, ahora); return { id: x.id, txt: `${tipoOf(x.tipo).n} · ${dmy(x.creado)}`, estado: es, estadoN: ESTADOS[es] }; };
  const hist = o.reales.filter((x) => x.id !== t.id && (t.serie ? x.serie === t.serie : x.tienda === t.tienda)).sort((a, b) => b.creado - a.creado);
  const ant = t.anterior ? o.todos.find((x) => x.id === t.anterior) : undefined;

  const desc = credMask(t.desc);
  const autor = t.creadoPor || t.autor || o.usuario;
  return {
    id: t.id, estado: est, estadoN: ESTADOS[est], prueba: esPrueba(t, tn.nombre), abierto,
    tipos: tiposOf(t).map((k) => ({ n: tipoOf(k).n, c: tipoOf(k).c })),
    prio: { n: pr.n, c: pr.c, h: pr.h },
    tienda: { id: tn.id, nombre: tn.nombre, lugar: lugarDe(tn) },
    meta: `Ingresado el ${fechaLarga(t.creado, ahora)} · actualizado ${haceCorto(actualizadoOf(t, ahora), ahora)}`,
    pasos: pasos.map(([k, n, d], i) => ({
      k, n, actual: i === cur,
      cls: i < cur || (k === "cerrado" && est === "cerrado") ? "done" : i === cur ? "now" : "",
      cuando: d !== null ? corta(d) : i === cur + 1 && est !== "cerrado" ? "Siguiente" : "—",
    })),
    gauge, solucion, desc, adjuntos: t.adjuntos ?? [],
    autor: { av: iniciales(autor), txt: `${t.creadoPor ? `${t.creadoPor}, desde el portal del local` : `${autor}${o.cargo && autor === o.usuario ? `, ${o.cargo}` : ""}`} · ${stamp(t.creado)}` },
    chat, nMsg: t.coment.filter((c) => !c.interno).length, cerrado: est === "cerrado",
    datos: [
      ["N° de ticket", t.id],
      ["Tienda", tn.nombre, lugarDe(tn)],
      ["Tipo de falla", tiposOf(t).map((k) => tipoOf(k).n).join(", ")],
      ["Prioridad", pr.n, pr.h],
      ["Ingresado", stamp(t.creado), `Hace ${durFmt((ahora - t.creado) / H)}`],
      ...(resueltoT(t, ahora) ? [["Resuelto", stamp(t.resuelto!), `En ${durFmt(e)}`] as [string, string, string]] : []),
    ],
    contacto: t.contacto.nombre ? { nombre: t.contacto.nombre, tel: t.contacto.tel.replace(/\D/g, ""), telTxt: t.contacto.tel ? `+56 ${telFmt(t.contacto.tel)}` : "Sin teléfono" } : null,
    tecnico: t.tecnico,
    equipo: { titulo: eq ? eq.modelo || eq.serie : "No informado", sub: eq ? eq.ubic || tn.nombre : tn.nombre, serie: eq ? eq.serie : null },
    historial: hist.slice(0, 3).map(ref),
    historialTotal: hist.length,
    historialHref: t.serie ? `/portal/tickets?q=${encodeURIComponent(t.serie)}` : `/portal/tickets?tienda=${encodeURIComponent(t.tienda)}`,
    historialVacio: `Es el primer ticket ${t.serie ? "de este equipo" : "de esta tienda"}.`,
    anterior: ant ? ref(ant) : t.anterior ? { id: t.anterior, txt: "Ticket anterior", estado: "cerrado", estadoN: ESTADOS.cerrado } : null,
  };
}

