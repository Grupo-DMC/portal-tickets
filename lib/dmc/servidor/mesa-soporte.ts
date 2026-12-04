import "server-only";
import { cache } from "react";
import { T } from "@/lib/db/esquema";
import { ejecutor } from "@/lib/db/ejecutor";
import { consultaCon, num, numONull, sql } from "@/lib/data/sql";
import { exigirAdmin } from "@/lib/auth";
import type { Conversacion, MensajeMesa } from "../mesa-soporte";
import type { QuienDmc } from "./mesa-escritura";
import { tablaExiste } from "./objetos";

// El otro lado del chat de la tienda (tickets.soporte_mensaje, sql/007): DMC lee las
// conversaciones de todas las tiendas, responde y marca como leídos los mensajes de
// la tienda (`leido_en` lo marca el lado que NO escribió). Todo como admin y después
// de exigirAdmin. Permisos que usa: INSERT y UPDATE (leido_en) sobre soporte_mensaje.

const ADMIN = { admin: true } as const;

export class SoporteNoDisponible extends Error {}
export class ConversacionNoEncontrada extends Error {}

export const hayChatMesa = () => tablaExiste("tickets.soporte_mensaje");

/** Mensajes de las tiendas que nadie de DMC ha leído; null si el chat no existe en la base. */
export const contarSoporteSinLeer = cache(async function contarSoporteSinLeer(): Promise<number | null> {
  await exigirAdmin();
  if (!(await hayChatMesa())) return null;
  const f = await consultaCon<{ n: number | string }>(
    `/* q:mesa.soporte.sinleer */ SELECT COUNT(*) AS n FROM ${T.soporte_mensaje} m WHERE m.origen = 'TIENDA' AND m.leido_en IS NULL`,
    [], ADMIN,
  );
  return num(f[0]?.n ?? 0);
});

interface FilaConversacion {
  sucursal_id: string | number; tienda: string; cliente: string; origen: string; autor_nombre: string; texto: string; creado_en: Date;
  sin_leer: number | string;
}

/** Una conversación por tienda que haya escrito (o recibido) algún mensaje. */
export async function leerConversaciones(): Promise<Conversacion[]> {
  await exigirAdmin();
  const f = await consultaCon<FilaConversacion>(
    `/* q:mesa.soporte.conversaciones */ SELECT TOP (500) s.id AS sucursal_id, s.nombre AS tienda, c.nombre_fantasia AS cliente,
            u.origen, u.autor_nombre, u.texto, u.creado_en,
            (SELECT COUNT(*) FROM ${T.soporte_mensaje} x WHERE x.sucursal_id = s.id AND x.origen = 'TIENDA' AND x.leido_en IS NULL) AS sin_leer
       FROM ${T.sucursal} s
       JOIN ${T.cliente} c ON c.id = s.cliente_id
      CROSS APPLY (SELECT TOP (1) m.origen, m.autor_nombre, m.texto, m.creado_en
                     FROM ${T.soporte_mensaje} m WHERE m.sucursal_id = s.id ORDER BY m.id DESC) u
      ORDER BY u.creado_en DESC`,
    [], ADMIN,
  );
  return f.map((x) => ({
    sucursalId: num(x.sucursal_id), tienda: x.tienda, cliente: x.cliente, sinLeer: num(x.sin_leer),
    ultimo: { deTienda: x.origen === "TIENDA", autor: x.autor_nombre, txt: x.texto, fecha: new Date(x.creado_en).getTime() },
  }));
}

interface FilaMensaje { id: string | number; origen: string; autor_nombre: string; texto: string; creado_en: Date; autor_usuario_id: string | number | null }

export async function leerConversacion(sucursalId: number, usuarioId: number): Promise<MensajeMesa[]> {
  await exigirAdmin();
  const f = await consultaCon<FilaMensaje>(
    `/* q:mesa.soporte.mensajes */ SELECT TOP (200) m.id, m.origen, m.autor_nombre, m.texto, m.creado_en, m.autor_usuario_id
       FROM ${T.soporte_mensaje} m WHERE m.sucursal_id = @sucursal ORDER BY m.id DESC`,
    [["sucursal", sql.BigInt, sucursalId]], ADMIN,
  );
  return f
    .map((x) => ({
      id: num(x.id), deTienda: x.origen === "TIENDA", autor: x.autor_nombre, txt: x.texto,
      fecha: new Date(x.creado_en).getTime(), propio: x.origen !== "TIENDA" && numONull(x.autor_usuario_id) === usuarioId,
    }))
    .sort((a, b) => a.id - b.id);
}

/** Responde en una conversación existente y da por leído lo que la tienda había escrito. */
export async function responderEnBd(q: QuienDmc, sucursalId: number, texto: string): Promise<void> {
  if (!(await hayChatMesa())) throw new SoporteNoDisponible();
  await ejecutor().transaccion(async (tx) => {
    const r = await tx.consultar<{ n: number }>(
      `/* q:mesa.soporte.responder */ INSERT INTO ${T.soporte_mensaje} (sucursal_id, origen, autor_usuario_id, autor_nombre, texto)
       SELECT s.id, 'SOPORTE_DMC', @usuario, @autor, @texto FROM ${T.sucursal} s
        WHERE s.id = @sucursal AND EXISTS (SELECT 1 FROM ${T.soporte_mensaje} x WHERE x.sucursal_id = s.id);
       SELECT @@ROWCOUNT AS n;`,
      [["sucursal", sql.BigInt, sucursalId], ["usuario", sql.BigInt, q.usuarioId], ["autor", sql.NVarChar(160), q.nombre], ["texto", sql.NVarChar(1000), texto]],
    );
    if (Number(r[0]?.n) !== 1) throw new ConversacionNoEncontrada();
    await tx.consultar(
      `/* q:mesa.soporte.leer */ UPDATE ${T.soporte_mensaje} SET leido_en = SYSDATETIME()
        WHERE sucursal_id = @sucursal AND origen = 'TIENDA' AND leido_en IS NULL`,
      [["sucursal", sql.BigInt, sucursalId]],
    );
  }, ADMIN);
}

/** Marca como leídos los mensajes de una tienda hasta el último que se mostró. */
export async function marcarLeidoMesaEnBd(sucursalId: number, hasta: number): Promise<void> {
  if (!(await hayChatMesa())) throw new SoporteNoDisponible();
  await ejecutor().transaccion(async (tx) => {
    await tx.consultar(
      `/* q:mesa.soporte.leerhasta */ UPDATE ${T.soporte_mensaje} SET leido_en = SYSDATETIME()
        WHERE sucursal_id = @sucursal AND id <= @hasta AND origen = 'TIENDA' AND leido_en IS NULL`,
      [["sucursal", sql.BigInt, sucursalId], ["hasta", sql.BigInt, hasta]],
    );
  }, ADMIN);
}
