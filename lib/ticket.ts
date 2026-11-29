import type { Comentario, Evento, TicketRow } from "./types";

// Derivados puros de un ticket: no consultan nada, así que los comparten la
// página de detalle, el PDF del acta y el adaptador mock.

/** Los comentarios del ticket; si no tiene hilo propio, el reporte inicial del local. */
export function comentariosDe(t: TicketRow): Comentario[] {
  return t.co ?? [{ a: t.tienda.cont, r: "Cliente", d: t.cre, x: t.desc }];
}

/** La línea de tiempo del ticket; si no tiene una propia, se deduce de su estado. */
export function lineaTiempoDe(t: TicketRow): Evento[] {
  const ti = t.tienda;
  const ev: Evento[] = t.tl ? [...t.tl] : [{ t: "Solicitud ingresada", a: `${ti.cont} · ${ti.n}`, d: t.cre, k: "crea" }];
  if (t.tl) return ev;
  if (t.est !== "Nuevo") ev.push({ t: `Ticket asignado a ${t.tec}`, a: "Mesa de ayuda DMC", d: t.cre, k: "asig" });
  if (t.est === "En espera cliente") ev.push({ t: "A la espera de confirmación del local", a: t.tec, d: t.act, k: "nota" });
  if (["En terreno", "Resuelto", "Cerrado"].includes(t.est)) ev.push({ t: "Visita en terreno registrada", a: t.tec, d: t.act, k: "visita" });
  if (t.est === "Resuelto" || t.est === "Cerrado") ev.push({ t: "Falla resuelta · equipo operativo", a: t.tec, d: t.act, k: "res" });
  if (t.est === "Cerrado") ev.push({ t: "Ticket cerrado", a: "Mesa de ayuda DMC", d: t.act, k: "cierre" });
  return ev;
}
