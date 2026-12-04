// Buscador de la barra («Buscar ticket, tienda, serie o técnico»), como renderSearch
// del prototipo: sin tildes ni mayúsculas y con lo encontrado resaltado. Puro: el
// índice se arma en el servidor con los datos YA acotados a la cuenta.

import { ESTADOS, type Estado } from "./catalogos";
import { normalizar } from "./formato";
import { contexto, lugarDe, type DatosCliente } from "./portal";
import { estadoOf, tiposTxt } from "./tickets";

export const MAX_TICKETS = 7;
export const MAX_TIENDAS = 3;

export type TicketBuscable = { id: string; tienda: string; serie: string; tecnico: string; fallas: string; estado: Estado; creado: number };
export type TiendaBuscable = { id: string; nombre: string; lugar: string; series: string[] };
/** Lo único que viaja al navegador: sin descripciones, comentarios ni contactos. */
export type Indice = { tickets: TicketBuscable[]; tiendas: TiendaBuscable[] };

export function armarIndice(d: DatosCliente): Indice {
  const c = contexto(d);
  return {
    tickets: [...d.tickets]
      .sort((a, b) => b.creado - a.creado)
      .map((t) => ({
        id: t.id, tienda: c.nombreTienda(t.tienda), serie: t.serie, tecnico: t.tecnico ?? "",
        fallas: tiposTxt(t), estado: estadoOf(t, d.ahora), creado: t.creado,
      })),
    tiendas: d.tiendas
      .filter((t) => t.activa)
      .map((t) => ({ id: t.id, nombre: t.nombre, lugar: lugarDe(t), series: t.equipos.map((e) => e.serie) }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, "es")),
  };
}

export type Resultado =
  | { tipo: "ticket"; clave: string; href: string; titulo: string; detalle: string[]; estado: Estado; estadoN: string }
  | { tipo: "tienda"; clave: string; href: string; titulo: string; detalle: string[] };

export const consultaDe = (texto: string) => normalizar(texto.trim());

const contiene = (valor: string, q: string) => normalizar(valor).includes(q);

/** Primero los tickets (los más nuevos), después las tiendas que calzan. `q` ya normalizada. */
export function buscar(indice: Indice, q: string): Resultado[] {
  if (!q) return [];
  const tickets: Resultado[] = [];
  for (const t of indice.tickets) {
    if (tickets.length === MAX_TICKETS) break;
    if (![t.id, t.tienda, t.serie, t.tecnico, t.fallas].some((v) => contiene(v, q))) continue;
    // La serie o el técnico solo se muestran cuando son lo que calzó.
    const extra = contiene(t.serie, q) ? t.serie : contiene(t.tecnico, q) ? t.tecnico : "";
    tickets.push({
      tipo: "ticket", clave: t.id, href: `/portal/tickets/${encodeURIComponent(t.id)}`, titulo: t.id,
      detalle: [t.tienda, t.fallas, extra].filter(Boolean), estado: t.estado, estadoN: ESTADOS[t.estado],
    });
  }
  const tiendas: Resultado[] = [];
  for (const t of indice.tiendas) {
    if (tiendas.length === MAX_TIENDAS) break;
    const serie = t.series.find((s) => contiene(s, q)) ?? "";
    if (!serie && !contiene(t.nombre, q) && !contiene(t.lugar, q)) continue;
    tiendas.push({
      tipo: "tienda", clave: `tienda-${t.id}`, href: `/portal/tiendas/${encodeURIComponent(t.id)}`, titulo: t.nombre,
      detalle: ["Ver la ficha de la tienda", t.lugar, serie].filter(Boolean),
    });
  }
  return [...tickets, ...tiendas];
}

/**
 * Parte `texto` en [antes, lo que calzó, después] sin importar tildes ni mayúsculas.
 * Las posiciones se llevan letra a letra: el texto original no se altera.
 */
export function resaltar(texto: string, q: string): { t: string; m?: boolean }[] {
  if (!q) return [{ t: texto }];
  let plano = "";
  const origen: number[] = [];
  let i = 0;
  for (const letra of texto) {
    for (const c of normalizar(letra)) {
      plano += c;
      origen.push(i);
    }
    i += letra.length;
  }
  const desde = plano.indexOf(q);
  if (desde < 0) return [{ t: texto }];
  const a = origen[desde];
  const b = origen[desde + q.length] ?? texto.length;
  return [{ t: texto.slice(0, a) }, { t: texto.slice(a, b), m: true }, { t: texto.slice(b) }].filter((x) => x.t);
}
