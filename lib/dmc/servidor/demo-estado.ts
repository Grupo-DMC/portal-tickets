import "server-only";
import type { Evento, Mensaje, Ticket } from "../tickets";

// Lo que las cuentas hacen sobre la demo (DATA_SOURCE=mock): vive en memoria de
// la instancia, en globalThis para sobrevivir a la recarga en caliente.
// Equivale a las filas que con la base se insertan en ticket_comentario,
// ticket_evento y el cambio de estado en tickets.ticket.

type Cambio = {
  coment: Mensaje[];
  eventos: Evento[];
  cerrado?: { fecha: number; por: string };
  /** Reaperturas: deja el ticket abierto otra vez. */
  reabierto?: number;
};

const g = globalThis as unknown as { __dmcPortalDemo?: Map<string, Cambio> };
const almacen = () => (g.__dmcPortalDemo ??= new Map());
const de = (folio: string) => {
  const m = almacen();
  let c = m.get(folio);
  if (!c) { c = { coment: [], eventos: [] }; m.set(folio, c); }
  return c;
};

export function estadoDemo() {
  return {
    comentar(folio: string, m: Mensaje) { de(folio).coment.push(m); },
    evento(folio: string, e: Evento) { de(folio).eventos.push(e); },
    cerrar(folio: string, fecha: number, por: string) { const c = de(folio); c.cerrado = { fecha, por }; },
    reabrir(folio: string, fecha: number) { const c = de(folio); c.reabierto = fecha; delete c.cerrado; },
    /** Solo para pruebas. */
    reiniciar() { almacen().clear(); },
    aplicar(tickets: Ticket[]): Ticket[] {
      const m = almacen();
      if (!m.size) return tickets;
      return tickets.map((t) => {
        const c = m.get(t.id);
        if (!c) return t;
        const x: Ticket = { ...t, coment: [...t.coment, ...c.coment], eventos: [...(t.eventos ?? []), ...c.eventos] };
        if (c.reabierto !== undefined && (t.resuelto === null || t.resuelto <= c.reabierto)) {
          x.resuelto = null; x.visita = null; x.cerrado = null; x.cerradoPor = null; x.solucion = null;
          x.estadoFijo = t.tecnico ? "asignado" : "ingresado";
        }
        if (c.cerrado) { x.cerrado = c.cerrado.fecha; x.cerradoPor = c.cerrado.por; }
        const ult = Math.max(0, ...c.coment.map((y: Mensaje) => y.fecha), ...c.eventos.map((y: Evento) => y.fecha), c.cerrado?.fecha ?? 0);
        if (ult) x.actualizado = Math.max(t.actualizado ?? 0, ult);
        return x;
      });
    },
  };
}
