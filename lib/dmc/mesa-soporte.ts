// Soporte en la mesa de ayuda: las conversaciones de las tiendas (tickets.soporte_mensaje)
// vistas desde DMC. Funciones puras.

import { iniciales } from "./catalogos";
import { diasEntre, dmy, etiquetaDiaChat, hm, plural } from "./formato";
import { credMask } from "./tickets";

export type Conversacion = {
  sucursalId: number; tienda: string; cliente: string;
  ultimo: { deTienda: boolean; autor: string; txt: string; fecha: number };
  /** Mensajes de la tienda que nadie de DMC ha leído. */
  sinLeer: number;
};

export type MensajeMesa = { id: number; deTienda: boolean; autor: string; txt: string; fecha: number; propio: boolean };

export type ItemConversacion = {
  sucursalId: number; tienda: string; cliente: string; iniciales: string; resumen: string; cuando: string; sinLeer: number;
};

export type LineaMesaSoporte =
  | { k: "dia"; txt: string }
  | { k: "msg"; clase: "me" | "loc"; av: string; autor: string; hora: string; txt: string; oculto: boolean };

export type ConversacionAbierta = {
  sucursalId: number; tienda: string; cliente: string; lineas: LineaMesaSoporte[];
  sinLeer: number;
  /** El último mensaje mostrado: solo se marcan leídos hasta él. */
  ultimoId: number;
};

const cuando = (ms: number, ahora: number) => {
  const n = diasEntre(ms, ahora);
  return n === 0 ? hm(ms) : n === 1 ? "ayer" : dmy(ms);
};

/** Primero las que esperan respuesta; dentro de cada grupo, la más reciente. */
export function listaConversaciones(lista: Conversacion[], ahora: number): ItemConversacion[] {
  return [...lista]
    .sort((a, b) => Number(b.sinLeer > 0) - Number(a.sinLeer > 0) || b.ultimo.fecha - a.ultimo.fecha)
    .map((c) => ({
      sucursalId: c.sucursalId, tienda: c.tienda, cliente: c.cliente, iniciales: iniciales(c.tienda), sinLeer: c.sinLeer,
      resumen: `${c.ultimo.deTienda ? "" : "DMC: "}${credMask(c.ultimo.txt).txt}`,
      cuando: cuando(c.ultimo.fecha, ahora),
    }));
}

export function lineasSoporte(msgs: MensajeMesa[], ahora: number): LineaMesaSoporte[] {
  const out: LineaMesaSoporte[] = [];
  let ultimo = "";
  for (const m of msgs) {
    const dia = dmy(m.fecha);
    if (dia !== ultimo) { ultimo = dia; out.push({ k: "dia", txt: etiquetaDiaChat(m.fecha, ahora) }); }
    const t = credMask(m.txt);
    out.push({
      k: "msg", clase: m.deTienda ? "loc" : "me", av: m.deTienda ? iniciales(m.autor) : "DMC",
      autor: m.deTienda ? `${m.autor} · tienda` : m.propio ? "Tú" : m.autor, hora: hm(m.fecha), txt: t.txt, oculto: t.hit,
    });
  }
  return out;
}

export const textoSinLeer = (n: number) => `${n} ${plural(n, "mensaje sin leer", "mensajes sin leer")}`;
