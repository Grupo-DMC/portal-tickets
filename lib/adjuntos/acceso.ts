import "server-only";
import { exigirAdmin, type Sesion } from "@/lib/auth";
import { T } from "@/lib/db/esquema";
import { consultaCon, sql } from "@/lib/data/sql";
import { tiene } from "@/lib/permisos";
import type { Alcance } from "@/lib/dmc/portal";
import { alcanceDe } from "@/lib/dmc/servidor/datos";
import { filtroTiendas, params } from "@/lib/dmc/servidor/db";
import { alcanceTienda, tiendasActivas } from "@/lib/dmc/servidor/tienda";
import type { Origen } from "@/lib/dmc/servidor/tienda-escritura";

// Quién puede subir archivos a un reporte y quién puede ver un adjunto. Para las rutas
// bajo /api: no redirigen, responden. Todo sale de la sesión (que se vuelve a leer de
// la base en cada petición); nada de lo que mande el navegador decide la empresa.

export interface Reportante {
  sesion: Sesion;
  clienteId: number;
  /** "tienda": encargado de tienda (/local). "portal": cuenta del portal del cliente. */
  origen: Origen;
}

/** La cuenta de cliente de la sesión, vista como quien ingresa un reporte; null si no es de cliente. */
export function reportante(sesion: Sesion | null): Reportante | null {
  const u = sesion?.usuario;
  if (!sesion || !u || u.tipo !== "cliente" || u.clienteId === null) return null;
  return { sesion, clienteId: u.clienteId, origen: u.roles.includes("CLIENTE_TIENDA") ? "tienda" : "portal" };
}

export const puedeReportar = (r: Reportante) => tiene(r.sesion.permisos, "tickets.crear") || r.origen === "tienda";

/** El alcance sobre UNA tienda activa de la cuenta (leída de la base ahora), o null si no es suya. */
export async function alcanceParaReportar(r: Reportante, sucursalId: number): Promise<Alcance | null> {
  if (!Number.isSafeInteger(sucursalId) || sucursalId <= 0) return null;
  const sesion = { ...r.sesion, clienteId: r.clienteId };
  const alcance = r.origen === "tienda"
    ? alcanceTienda({ ...sesion, asignadas: sesion.usuario.sucursales }, sucursalId)
    : { ...alcanceDe(sesion), sucursalId };
  return (await tiendasActivas(alcance)).some((s) => s.id === sucursalId) ? alcance : null;
}

export interface AdjuntoGuardado { clave: string; nombre: string; mime: string }
type Fila = { nombre: string; mime: string; clave: string };

/**
 * El adjunto, SOLO si quien pregunta puede verlo:
 *   * personal DMC (mesa de ayuda): cualquiera, incluidos los de notas internas;
 *   * cuenta de cliente: los de SU empresa y SUS tiendas (el encargado, la suya), y
 *     nunca los de una nota interna (salen de v_ticket_adjunto_cliente).
 * null en cualquier otro caso, sin distinguir «no existe» de «no es tuyo».
 */
export async function adjuntoVisible(sesion: Sesion, id: number): Promise<AdjuntoGuardado | null> {
  const u = sesion.usuario;
  if (u.tipo === "dmc") {
    if (!tiene(sesion.permisos, "admin.ver")) return null;
    await exigirAdmin();
    const f = await consultaCon<Fila>(
      `/* q:descarga.mesa */ SELECT x.nombre, x.mime, x.almacen_clave AS clave
         FROM ${T.ticket_adjunto} x
         JOIN ${T.ticket} t ON t.id = x.ticket_id AND t.activo = 1
        WHERE x.id = @adjunto AND x.activo = 1`,
      [["adjunto", sql.BigInt, id]],
      { admin: true },
    );
    return f[0] ?? null;
  }
  const r = reportante(sesion);
  if (!r || !tiene(sesion.permisos, "tickets.ver")) return null;
  const alcance: Alcance = r.origen === "tienda"
    ? { clienteId: r.clienteId, cuentaId: u.idReal, nombre: u.nombre, cargo: u.cargo, sucursales: u.sucursales }
    : alcanceDe({ ...sesion, clienteId: r.clienteId });
  const f = await consultaCon<Fila>(
    `/* q:descarga.cliente */ SELECT x.nombre, x.mime, x.almacen_clave AS clave
       FROM ${T.v_ticket_adjunto_cliente} x
       JOIN ${T.ticket} t ON t.id = x.ticket_id AND t.activo = 1
       JOIN ${T.sucursal} s ON s.id = t.sucursal_id
      WHERE x.id = @adjunto AND x.cliente_id = @cliente AND s.cliente_id = @cliente ${filtroTiendas(alcance)}`,
    [...params(alcance), ["adjunto", sql.BigInt, id]],
  );
  return f[0] ?? null;
}
