import "server-only";
import { T } from "@/lib/db/esquema";
import { getPool } from "@/lib/db/pool";
import { num, sql } from "@/lib/data/sql";
import type { Alcance } from "../portal";

// Las ÚNICAS escrituras del portal del cliente sobre DMC_Core. Cada acción va en
// una transacción y registra su ticket_evento, como piden los comentarios
// "API:" del prototipo:
//
//   comentar   POST /api/cliente/tickets/{id}/comentarios  → ticket_comentario + evento 'nota'
//   confirmar  POST /api/cliente/tickets/{id}/cierre       → estado CERRADO     + evento 'cierre'
//   reabrir    POST /api/cliente/tickets/{id}/reapertura   → estado NUEVO/ASIGNADO, sin solución,
//                                                            comentario con el motivo + evento 'est'
//
// Permisos que usan (sql/002): INSERT en ticket_comentario y ticket_evento,
// UPDATE en ticket. El resto de lib/data sigue siendo solo lectura.
// El ticket se vuelve a buscar DENTRO de la transacción con el cliente de la
// sesión: un folio de otra empresa no se toca nunca.

export class TicketNoEncontrado extends Error {}
export class EstadoNoPermite extends Error {}

type Fila = { id: string | number; estado: string };

async function enTransaccion<T>(fn: (req: () => sql.Request) => Promise<T>): Promise<T> {
  const pool = await getPool();
  const tx = new sql.Transaction(pool);
  await tx.begin();
  try {
    const r = await fn(() => new sql.Request(tx));
    await tx.commit();
    return r;
  } catch (err) {
    try { await tx.rollback(); } catch { /* ya revertida */ }
    throw err;
  }
}

async function bloquear(req: () => sql.Request, a: Alcance, folio: string): Promise<{ id: number; estado: string }> {
  const r = await req()
    .input("folio", sql.VarChar(16), folio)
    .input("cliente", sql.BigInt, a.clienteId)
    .input("cuenta", sql.BigInt, a.cuentaId)
    .query<Fila>(
      `SELECT t.id, t.estado_codigo AS estado
         FROM ${T.ticket} t WITH (UPDLOCK, ROWLOCK)
         JOIN ${T.sucursal} s ON s.id = t.sucursal_id
        WHERE t.folio = @folio AND t.activo = 1 AND s.cliente_id = @cliente
          ${a.sucursales === null ? "" : `AND s.id IN (SELECT us.sucursal_id FROM ${T.usuario_sucursal} us WHERE us.usuario_cliente_id = @cuenta)`}`,
    );
  const f = r.recordset[0];
  if (!f) throw new TicketNoEncontrado(folio);
  return { id: num(f.id), estado: f.estado };
}

async function comentario(req: () => sql.Request, ticket: number, a: Alcance, texto: string) {
  await req()
    .input("ticket", sql.BigInt, ticket)
    .input("cuenta", sql.BigInt, a.cuentaId)
    .input("autor", sql.NVarChar(160), a.nombre)
    .input("texto", sql.NVarChar(2000), texto)
    .query(`INSERT INTO ${T.ticket_comentario} (ticket_id, origen, autor_cliente_id, autor_nombre, texto, interno)
            VALUES (@ticket, 'CLIENTE', @cuenta, @autor, @texto, 0)`);
}

async function evento(req: () => sql.Request, ticket: number, a: Alcance, tipo: "nota" | "est" | "cierre", titulo: string) {
  await req()
    .input("ticket", sql.BigInt, ticket)
    .input("tipo", sql.VarChar(8), tipo)
    .input("titulo", sql.NVarChar(200), titulo.slice(0, 200))
    .input("autor", sql.NVarChar(160), a.nombre)
    .input("cuenta", sql.BigInt, a.cuentaId)
    .query(`INSERT INTO ${T.ticket_evento} (ticket_id, tipo, titulo, autor, usuario_cliente_id)
            VALUES (@ticket, @tipo, @titulo, @autor, @cuenta)`);
}

export async function comentarEnBd(a: Alcance, folio: string, texto: string): Promise<void> {
  await enTransaccion(async (req) => {
    const t = await bloquear(req, a, folio);
    if (t.estado === "CERRADO") throw new EstadoNoPermite("cerrado");
    await comentario(req, t.id, a, texto);
    await evento(req, t.id, a, "nota", `Comentario de ${a.nombre}`);
  });
}

export async function confirmarEnBd(a: Alcance, folio: string): Promise<void> {
  await enTransaccion(async (req) => {
    const t = await bloquear(req, a, folio);
    if (t.estado !== "RESUELTO") throw new EstadoNoPermite(t.estado);
    await req().input("id", sql.BigInt, t.id)
      .query(`UPDATE ${T.ticket} SET estado_codigo = 'CERRADO' WHERE id = @id AND estado_codigo = 'RESUELTO'`);
    await evento(req, t.id, a, "cierre", `Cerrado. ${a.nombre} confirmó la solución`);
  });
}

export async function reabrirEnBd(a: Alcance, folio: string, motivo: string): Promise<void> {
  await enTransaccion(async (req) => {
    const t = await bloquear(req, a, folio);
    if (t.estado !== "RESUELTO") throw new EstadoNoPermite(t.estado);
    // tg_ticket limpia resuelto_en y cerrado_en al salir de RESUELTO.
    await req().input("id", sql.BigInt, t.id).query(
      `UPDATE ${T.ticket}
          SET estado_codigo = CASE WHEN tecnico_id IS NULL THEN 'NUEVO' ELSE 'ASIGNADO' END, solucion = NULL
        WHERE id = @id AND estado_codigo = 'RESUELTO'`);
    await comentario(req, t.id, a, motivo);
    await evento(req, t.id, a, "est", `Reabierto por ${a.nombre}`);
  });
}
