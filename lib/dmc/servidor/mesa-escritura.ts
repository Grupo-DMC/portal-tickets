import "server-only";
import { T } from "@/lib/db/esquema";
import { ejecutor, type ContextoTransaccion } from "@/lib/db/ejecutor";
import { num, numONull, sql, type Parametro } from "@/lib/data/sql";
import { PRIORIDAD_A_BD, prioridadDeBd } from "../codigos";
import { PRIOS, type Prioridad } from "../catalogos";
import { estaCerrado, puedeAsignar, puedeEscribir, puedeLlegar, puedeReabrir, puedeResolver, type EstadoBloqueado } from "../mesa-reglas";
import { registrarAviso, type ReglaAviso } from "./avisos-escritura";

// Las escrituras de la mesa de ayuda sobre los tickets. Cada acción va en UNA
// transacción como admin (SOLO después de exigirAdmin, en app/actions/mesa.ts) que:
//   1. bloquea el ticket y lo vuelve a leer;
//   2. comprueba que su estado permita el cambio;
//   3. lo aplica y registra su ticket_evento con el usuario de DMC;
//   4. deja el aviso de la campanita del cliente (las notas internas no avisan).
// El cliente del aviso sale del ticket bloqueado, nunca del navegador.
//
// Permisos que usan (sql/002 y 006): UPDATE en ticket; INSERT en ticket_evento,
// ticket_comentario y notificacion; SELECT en tecnico.tecnico.

export class TicketNoEncontrado extends Error {}
export class EstadoNoPermite extends Error {}
export class TecnicoNoDisponible extends Error {}
/** El cambio pedido ya está hecho (mismo técnico o misma prioridad). */
export class SinCambio extends Error {}

/** Quién actúa: seguridad.usuario y el nombre con que firma. */
export type QuienDmc = { usuarioId: number; nombre: string };

/** Firma de los mensajes automáticos de la mesa. */
const COORDINACION = "Coordinación DMC";

const ADMIN = { admin: true } as const;

interface FilaBloqueo {
  id: string | number; folio: string; estado: string; prioridad: string; tecnico_id: string | number | null; tecnico: string | null;
  resuelto_en: Date | null; contacto_nombre: string | null; cliente_id: string | number; cliente: string; ahora: Date;
}

type Bloqueado = EstadoBloqueado & {
  id: number; folio: string; prioridad: Prioridad; tecnico: string | null; contacto: string; clienteId: number; cliente: string;
};

async function bloquear(tx: ContextoTransaccion, folio: string): Promise<Bloqueado> {
  const f = (await tx.consultar<FilaBloqueo>(
    `/* q:mesa.bloquear */ SELECT t.id, t.folio, t.estado_codigo AS estado, t.prioridad_codigo AS prioridad, t.tecnico_id,
            tec.nombre_completo AS tecnico, t.resuelto_en, t.contacto_nombre, s.cliente_id, c.nombre_fantasia AS cliente,
            SYSDATETIME() AS ahora
       FROM ${T.ticket} t WITH (UPDLOCK, ROWLOCK)
       JOIN ${T.sucursal} s ON s.id = t.sucursal_id
       JOIN ${T.cliente} c ON c.id = s.cliente_id
       LEFT JOIN ${T.tecnico} tec ON tec.id = t.tecnico_id
      WHERE t.folio = @folio AND t.activo = 1`,
    [["folio", sql.VarChar(16), folio]],
  ))[0];
  if (!f) throw new TicketNoEncontrado(folio);
  return {
    id: num(f.id), folio: f.folio, estado: f.estado, prioridad: prioridadDeBd(f.prioridad), tecnicoId: numONull(f.tecnico_id),
    tecnico: f.tecnico, resueltoEn: f.resuelto_en == null ? null : new Date(f.resuelto_en).getTime(),
    contacto: f.contacto_nombre?.trim() ?? "", clienteId: num(f.cliente_id), cliente: f.cliente, ahora: new Date(f.ahora).getTime(),
  };
}

const idDe = (t: Bloqueado): Parametro => ["id", sql.BigInt, t.id];

async function evento(tx: ContextoTransaccion, t: Bloqueado, q: QuienDmc, tipo: "asig" | "nota" | "visita" | "est" | "res", titulo: string) {
  await tx.consultar(
    `/* q:mesa.evento */ INSERT INTO ${T.ticket_evento} (ticket_id, tipo, titulo, autor, usuario_id)
     VALUES (@ticket, @tipo, @titulo, @autor, @usuario)`,
    [
      ["ticket", sql.BigInt, t.id], ["tipo", sql.VarChar(8), tipo], ["titulo", sql.NVarChar(200), titulo.slice(0, 200)],
      ["autor", sql.NVarChar(160), q.nombre], ["usuario", sql.BigInt, q.usuarioId],
    ],
  );
}

async function comentario(tx: ContextoTransaccion, t: Bloqueado, usuarioId: number, autor: string, texto: string, interno: boolean) {
  await tx.consultar(
    `/* q:mesa.comentario */ INSERT INTO ${T.ticket_comentario} (ticket_id, origen, autor_usuario_id, autor_nombre, texto, interno)
     VALUES (@ticket, 'SOPORTE_DMC', @usuario, @autor, @texto, @interno)`,
    [
      ["ticket", sql.BigInt, t.id], ["usuario", sql.BigInt, usuarioId], ["autor", sql.NVarChar(160), autor],
      ["texto", sql.NVarChar(2000), texto], ["interno", sql.Bit, interno],
    ],
  );
}

const avisar = (tx: ContextoTransaccion, t: Bloqueado, regla: ReglaAviso, texto: string) =>
  registrarAviso(tx, { clienteId: t.clienteId, ticketId: t.id, regla, texto });

/** Asigna o reasigna. Un ticket nuevo pasa a ASIGNADO; el cliente recibe el mensaje de coordinación. */
export async function asignarEnBd(q: QuienDmc, folio: string, tecnicoId: number): Promise<{ tecnico: string; reasignado: boolean }> {
  return ejecutor().transaccion(async (tx) => {
    const t = await bloquear(tx, folio);
    if (!puedeAsignar(t)) throw new EstadoNoPermite(t.estado);
    if (t.tecnicoId === tecnicoId && t.estado !== "NUEVO") throw new SinCambio();
    const nuevo = (await tx.consultar<{ nombre: string }>(
      `/* q:mesa.tecnico */ SELECT tec.nombre_completo AS nombre FROM ${T.tecnico} tec WHERE tec.id = @tecnico AND tec.activo = 1`,
      [["tecnico", sql.BigInt, tecnicoId]],
    ))[0];
    if (!nuevo) throw new TecnicoNoDisponible();
    // tg_ticket fija asignado_en la primera vez.
    await tx.consultar(
      `/* q:mesa.asignar */ UPDATE ${T.ticket}
          SET tecnico_id = @tecnico, estado_codigo = CASE WHEN estado_codigo = 'NUEVO' THEN 'ASIGNADO' ELSE estado_codigo END
        WHERE id = @id AND estado_codigo IN ('NUEVO', 'ASIGNADO', 'EN_ESPERA_CLIENTE')`,
      [idDe(t), ["tecnico", sql.BigInt, tecnicoId]],
    );
    const antes = t.tecnicoId !== null && t.tecnicoId !== tecnicoId ? t.tecnico : null;
    if (antes) await evento(tx, t, q, "est", `Reasignado a ${nuevo.nombre} (antes ${antes})`);
    else await evento(tx, t, q, "asig", `Asignado a ${nuevo.nombre}`);
    await comentario(
      tx, t, q.usuarioId, COORDINACION,
      antes
        ? `Cambiamos el técnico: ahora lo atiende ${nuevo.nombre}.`
        : `Asignamos a ${nuevo.nombre}.${t.contacto ? ` Coordinamos la visita con ${t.contacto}.` : ""}`,
      false,
    );
    await avisar(
      tx, t, "asig",
      antes ? `${COORDINACION} cambió el técnico de ${t.folio}: ahora lo atiende ${nuevo.nombre}` : `${COORDINACION} asignó a ${nuevo.nombre} en ${t.folio}`,
    );
    return { tecnico: nuevo.nombre, reasignado: antes !== null };
  }, ADMIN);
}

/** "Técnico llegó a la tienda". */
export async function llegadaEnBd(q: QuienDmc, folio: string): Promise<void> {
  await ejecutor().transaccion(async (tx) => {
    const t = await bloquear(tx, folio);
    if (!puedeLlegar(t)) throw new EstadoNoPermite(t.estado);
    await tx.consultar(
      `/* q:mesa.llegada */ UPDATE ${T.ticket} SET estado_codigo = 'EN_TERRENO'
        WHERE id = @id AND tecnico_id IS NOT NULL AND estado_codigo IN ('NUEVO', 'ASIGNADO', 'EN_ESPERA_CLIENTE')`,
      [idDe(t)],
    );
    await evento(tx, t, q, "visita", "Técnico en tienda");
    await avisar(tx, t, "visita", `${t.tecnico ?? "El técnico"} llegó a la tienda por ${t.folio}`);
  }, ADMIN);
}

/** Marca resuelto con "Qué se hizo". El texto llega ya validado y sin claves. */
export async function resolverEnBd(q: QuienDmc, folio: string, solucion: string): Promise<void> {
  await ejecutor().transaccion(async (tx) => {
    const t = await bloquear(tx, folio);
    if (!puedeResolver(t)) throw new EstadoNoPermite(t.estado);
    // tg_ticket fija resuelto_en.
    await tx.consultar(
      `/* q:mesa.resolver */ UPDATE ${T.ticket} SET estado_codigo = 'RESUELTO', solucion = @solucion
        WHERE id = @id AND estado_codigo = 'EN_TERRENO'`,
      [idDe(t), ["solucion", sql.NVarChar(600), solucion]],
    );
    await evento(tx, t, q, "res", "Marcado como resuelto");
    await avisar(tx, t, "res", `${t.tecnico ?? "DMC"} resolvió ${t.folio}`);
  }, ADMIN);
}

export async function reabrirDesdeMesaEnBd(q: QuienDmc, folio: string): Promise<void> {
  await ejecutor().transaccion(async (tx) => {
    const t = await bloquear(tx, folio);
    if (!puedeReabrir(t)) throw new EstadoNoPermite(t.estado);
    // tg_ticket limpia resuelto_en y cerrado_en al salir de RESUELTO / CERRADO.
    await tx.consultar(
      `/* q:mesa.reabrir */ UPDATE ${T.ticket}
          SET estado_codigo = CASE WHEN tecnico_id IS NULL THEN 'NUEVO' ELSE 'ASIGNADO' END, solucion = NULL
        WHERE id = @id AND estado_codigo IN ('RESUELTO', 'CERRADO')`,
      [idDe(t)],
    );
    await evento(tx, t, q, "est", `Reabierto por ${q.nombre} (DMC)`);
    await avisar(tx, t, "res", `DMC reabrió ${t.folio}`);
  }, ADMIN);
}

export async function priorizarEnBd(q: QuienDmc, folio: string, prioridad: Prioridad): Promise<void> {
  await ejecutor().transaccion(async (tx) => {
    const t = await bloquear(tx, folio);
    if (t.prioridad === prioridad) throw new SinCambio();
    await tx.consultar(
      `/* q:mesa.prioridad */ UPDATE ${T.ticket} SET prioridad_codigo = @prioridad WHERE id = @id`,
      [idDe(t), ["prioridad", sql.VarChar(10), PRIORIDAD_A_BD[prioridad]]],
    );
    await evento(tx, t, q, "est", `Prioridad cambiada de ${PRIOS[t.prioridad].n} a ${PRIOS[prioridad].n} por ${q.nombre}`);
    await avisar(tx, t, "asig", `DMC cambió la prioridad de ${t.folio} a ${PRIOS[prioridad].n.toLowerCase()}`);
  }, ADMIN);
}

/**
 * Mensaje al cliente o nota interna (interno = 1: solo DMC). El evento es de tipo
 * 'nota', que el portal del cliente nunca lista; la nota interna además no avisa.
 * El texto llega ya validado y sin claves.
 */
export async function escribirEnBd(q: QuienDmc, folio: string, texto: string, interno: boolean): Promise<{ cliente: string }> {
  return ejecutor().transaccion(async (tx) => {
    const t = await bloquear(tx, folio);
    if (!puedeEscribir(t)) throw new EstadoNoPermite(estaCerrado(t) ? "CERRADO" : t.estado);
    await comentario(tx, t, q.usuarioId, q.nombre, texto, interno);
    await evento(tx, t, q, "nota", interno ? `Nota interna de ${q.nombre}` : `Mensaje de ${q.nombre}`);
    if (!interno) await avisar(tx, t, "msg", `${q.nombre} te escribió en ${t.folio}`);
    return { cliente: t.cliente };
  }, ADMIN);
}
