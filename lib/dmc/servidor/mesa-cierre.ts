import "server-only";
import { after } from "next/server";
import { T } from "@/lib/db/esquema";
import { ejecutor } from "@/lib/db/ejecutor";
import { consultaCon, num, sql, type Parametro } from "@/lib/data/sql";
import { log } from "@/lib/log";
import { CIERRE_H } from "../catalogos";
import { registrarAviso } from "./avisos-escritura";

// Cierre automático a las 72 h. Las pantallas ya muestran "Cerrado" pasado ese plazo
// (cierreOf), pero la base queda en RESUELTO: al usar la mesa se guardan los vencidos,
// sin tareas externas. Es idempotente: cada ticket se bloquea y se vuelve a comprobar
// en su propia transacción, así que dos visitas a la vez no lo cierran dos veces.
//
// Corre como admin y solo lo programan páginas que ya hicieron exigirAdmin().

const POR_TANDA = 50;
const ADMIN = { admin: true } as const;
const TITULO = `Cerrado automáticamente a las ${CIERRE_H} h`;

const horas = (): Parametro => ["horas", sql.Int, CIERRE_H];
const VENCIDO = "t.activo = 1 AND t.estado_codigo = 'RESUELTO' AND t.resuelto_en < DATEADD(HOUR, -@horas, SYSDATETIME())";

async function cerrarUno(id: number): Promise<boolean> {
  return ejecutor().transaccion(async (tx) => {
    const p: Parametro[] = [["id", sql.BigInt, id], horas()];
    const t = (await tx.consultar<{ folio: string; cliente_id: string | number }>(
      `/* q:mesa.cierre.bloquear */ SELECT t.folio, s.cliente_id
         FROM ${T.ticket} t WITH (UPDLOCK, ROWLOCK) JOIN ${T.sucursal} s ON s.id = t.sucursal_id
        WHERE t.id = @id AND ${VENCIDO}`, p,
    ))[0];
    if (!t) return false;
    // El cierre ocurrió a las 72 h de resuelto, no ahora. tg_ticket respeta cerrado_en si viene.
    await tx.consultar(
      `/* q:mesa.cierre.cerrar */ UPDATE ${T.ticket} SET estado_codigo = 'CERRADO', cerrado_en = DATEADD(HOUR, @horas, resuelto_en)
        WHERE id = @id AND estado_codigo = 'RESUELTO'`, p,
    );
    await tx.consultar(
      `/* q:mesa.cierre.evento */ INSERT INTO ${T.ticket_evento} (ticket_id, tipo, titulo, autor, creado_en)
       SELECT t.id, 'cierre', @titulo, @autor, t.cerrado_en FROM ${T.ticket} t WHERE t.id = @id`,
      [["id", sql.BigInt, id], ["titulo", sql.NVarChar(200), TITULO], ["autor", sql.NVarChar(160), "Sistema"]],
    );
    await registrarAviso(tx, {
      clienteId: num(t.cliente_id), ticketId: id, regla: "cierre",
      texto: `El sistema cerró ${t.folio} a las ${CIERRE_H} h: nadie lo reabrió`,
    });
    return true;
  }, ADMIN);
}

/** Cierra en la base los resueltos que ya cumplieron las 72 h. Devuelve cuántos cerró. */
export async function cerrarVencidos(): Promise<number> {
  const pendientes = await consultaCon<{ id: string | number }>(
    `/* q:mesa.cierre.pendientes */ SELECT TOP (${POR_TANDA}) t.id FROM ${T.ticket} t WHERE ${VENCIDO} ORDER BY t.resuelto_en`,
    [horas()], ADMIN,
  );
  let cerrados = 0;
  for (const { id } of pendientes) {
    try {
      if (await cerrarUno(num(id))) cerrados++;
    } catch (err) {
      // Un ticket que falla no detiene a los demás; se reintenta en la próxima visita.
      log.error("mesa.cierre", { err });
    }
  }
  return cerrados;
}

/** Programa el cierre para después de responder: la pantalla no espera y un fallo no la rompe. */
export function programarCierre(): void {
  after(async () => {
    try {
      await cerrarVencidos();
    } catch (err) {
      log.error("mesa.cierre", { err });
    }
  });
}
