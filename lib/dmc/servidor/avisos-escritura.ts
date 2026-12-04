import "server-only";
import type { ContextoTransaccion } from "@/lib/db/ejecutor";
import { T } from "@/lib/db/esquema";
import { sql } from "@/lib/data/sql";

// Un aviso de la campanita (tickets.notificacion + sql/006). Se escribe DENTRO de la
// misma transacción que el cambio que lo origina.

/** La regla de «Qué quiero ver» a la que pertenece el aviso (ck_notificacion_regla). */
export type ReglaAviso = "asig" | "visita" | "msg" | "res" | "riesgo" | "sla" | "cierre" | "local";

/** ck_notificacion_tipo (sql/001). */
const TIPO_DE: Record<ReglaAviso, string> = {
  asig: "ticket_asignado", visita: "visita", msg: "ticket_comentario", res: "ticket_estado",
  riesgo: "sistema", sla: "sistema", cierre: "ticket_estado", local: "ticket_creado",
};

export interface Aviso {
  /** clientes.cliente.id dueño del ticket. */
  clienteId: number;
  ticketId: number | null;
  regla: ReglaAviso;
  texto: string;
  /** null = para todas las cuentas del cliente que vean ese ticket. */
  paraCuenta?: number | null;
}

export async function registrarAviso(tx: ContextoTransaccion, a: Aviso): Promise<void> {
  await tx.consultar(
    `/* q:aviso.crear */ INSERT INTO ${T.notificacion} (cliente_id, usuario_cliente_id, ticket_id, tipo, regla, texto)
     VALUES (@cliente, @paraCuenta, @ticket, @tipo, @regla, @texto)`,
    [
      ["cliente", sql.BigInt, a.clienteId], ["paraCuenta", sql.BigInt, a.paraCuenta ?? null], ["ticket", sql.BigInt, a.ticketId],
      ["tipo", sql.VarChar(20), TIPO_DE[a.regla]], ["regla", sql.VarChar(6), a.regla], ["texto", sql.NVarChar(300), a.texto.slice(0, 300)],
    ],
  );
}
