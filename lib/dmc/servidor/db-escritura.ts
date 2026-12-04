import "server-only";
import { T } from "@/lib/db/esquema";
import { ejecutor, type ContextoTransaccion } from "@/lib/db/ejecutor";
import { num, sql } from "@/lib/data/sql";
import type { Alcance } from "../portal";
import { registrarAviso } from "./avisos-escritura";
import { filtroTiendas, params } from "./db";

// Las escrituras del portal del cliente y del portal de tienda sobre sus tickets.
// Cada acción va en UNA transacción y registra su ticket_evento, como piden los
// comentarios "API:" del prototipo:
//
//   comentar   POST …/tickets/{id}/comentarios → ticket_comentario + evento 'nota'
//   confirmar  POST …/tickets/{id}/cierre      → estado CERRADO     + evento 'cierre'
//   reabrir    POST …/tickets/{id}/reapertura  → estado NUEVO/ASIGNADO, sin solución,
//                                                comentario con el motivo + evento 'est'
//
// Permisos que usan (sql/002): INSERT en ticket_comentario y ticket_evento,
// UPDATE en ticket.
//
// El ticket se vuelve a buscar DENTRO de la transacción con el cliente de la
// SESIÓN (y la tienda elegida, en el portal de tienda): un folio de otra empresa
// o de otra tienda no se toca nunca.

export class TicketNoEncontrado extends Error {}
export class EstadoNoPermite extends Error {}

/**
 * Desde dónde se actúa: cambia el texto del evento y, desde la tienda, avisa en la
 * campanita a las cuentas de la empresa (regla «local» de NT_RULES). Lo que hace una
 * cuenta del portal del cliente no genera aviso: para ella es «tu actividad» y la
 * campanita la arma con sus propios eventos. No cambia los permisos.
 */
export type Desde = "portal" | "tienda";

type Fila = { id: string | number; estado: string };

async function bloquear(tx: ContextoTransaccion, a: Alcance, folio: string): Promise<{ id: number; estado: string }> {
  const filas = await tx.consultar<Fila>(
    `/* q:escribir.bloquear */ SELECT t.id, t.estado_codigo AS estado
       FROM ${T.ticket} t WITH (UPDLOCK, ROWLOCK)
       JOIN ${T.sucursal} s ON s.id = t.sucursal_id
      WHERE t.folio = @folio AND t.activo = 1 AND s.cliente_id = @cliente ${filtroTiendas(a)}`,
    [["folio", sql.VarChar(16), folio], ...params(a)],
  );
  const f = filas[0];
  if (!f) throw new TicketNoEncontrado(folio);
  return { id: num(f.id), estado: f.estado };
}

async function comentario(tx: ContextoTransaccion, ticket: number, a: Alcance, texto: string) {
  await tx.consultar(
    `/* q:escribir.comentario */ INSERT INTO ${T.ticket_comentario} (ticket_id, origen, autor_cliente_id, autor_nombre, texto, interno)
     VALUES (@ticket, 'CLIENTE', @cuenta, @autor, @texto, 0)`,
    [["ticket", sql.BigInt, ticket], ["cuenta", sql.BigInt, a.cuentaId], ["autor", sql.NVarChar(160), a.nombre], ["texto", sql.NVarChar(2000), texto]],
  );
}

export async function evento(tx: ContextoTransaccion, ticket: number, a: Alcance, tipo: "crea" | "nota" | "est" | "cierre", titulo: string) {
  await tx.consultar(
    `/* q:escribir.evento */ INSERT INTO ${T.ticket_evento} (ticket_id, tipo, titulo, autor, usuario_cliente_id)
     VALUES (@ticket, @tipo, @titulo, @autor, @cuenta)`,
    [
      ["ticket", sql.BigInt, ticket], ["tipo", sql.VarChar(8), tipo], ["titulo", sql.NVarChar(200), titulo.slice(0, 200)],
      ["autor", sql.NVarChar(160), a.nombre], ["cuenta", sql.BigInt, a.cuentaId],
    ],
  );
}

async function avisarDeTienda(tx: ContextoTransaccion, ticket: number, a: Alcance, desde: Desde, texto: string) {
  if (desde !== "tienda") return;
  await registrarAviso(tx, { clienteId: a.clienteId, ticketId: ticket, regla: "local", texto, paraCuenta: null });
}

export async function comentarEnBd(a: Alcance, folio: string, texto: string, desde: Desde = "portal"): Promise<void> {
  await ejecutor().transaccion(async (tx) => {
    const t = await bloquear(tx, a, folio);
    if (t.estado === "CERRADO") throw new EstadoNoPermite("cerrado");
    await comentario(tx, t.id, a, texto);
    await evento(tx, t.id, a, "nota", `Comentario de ${a.nombre}`);
    await avisarDeTienda(tx, t.id, a, desde, `${a.nombre} escribió en ${folio} desde la tienda`);
  });
}

export async function confirmarEnBd(a: Alcance, folio: string, desde: Desde = "portal"): Promise<void> {
  await ejecutor().transaccion(async (tx) => {
    const t = await bloquear(tx, a, folio);
    if (t.estado !== "RESUELTO") throw new EstadoNoPermite(t.estado);
    await tx.consultar(
      `/* q:escribir.confirmar */ UPDATE ${T.ticket} SET estado_codigo = 'CERRADO' WHERE id = @id AND estado_codigo = 'RESUELTO'`,
      [["id", sql.BigInt, t.id]],
    );
    await evento(tx, t.id, a, "cierre", `Cerrado. ${a.nombre} confirmó la solución`);
    await avisarDeTienda(tx, t.id, a, desde, `${a.nombre} confirmó la solución de ${folio} desde la tienda`);
  });
}

export async function reabrirEnBd(a: Alcance, folio: string, motivo: string, desde: Desde = "portal"): Promise<void> {
  await ejecutor().transaccion(async (tx) => {
    const t = await bloquear(tx, a, folio);
    if (t.estado !== "RESUELTO") throw new EstadoNoPermite(t.estado);
    // tg_ticket limpia resuelto_en y cerrado_en al salir de RESUELTO.
    await tx.consultar(
      `/* q:escribir.reabrir */ UPDATE ${T.ticket}
          SET estado_codigo = CASE WHEN tecnico_id IS NULL THEN 'NUEVO' ELSE 'ASIGNADO' END, solucion = NULL
        WHERE id = @id AND estado_codigo = 'RESUELTO'`,
      [["id", sql.BigInt, t.id]],
    );
    await comentario(tx, t.id, a, motivo);
    await evento(tx, t.id, a, "est", `Reabierto por ${a.nombre}${desde === "tienda" ? " desde la tienda" : ""}`);
    await avisarDeTienda(tx, t.id, a, desde, `${a.nombre} reabrió ${folio} desde la tienda`);
  });
}
