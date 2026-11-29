import "server-only";
import { T } from "@/lib/db/esquema";
import { clientePortalId } from "@/lib/env";
import type { Tienda, Visita } from "@/lib/types";
import { F_FECHA, F_HORA, consultaCon, num, sql } from "../sql";

// Tiendas y visitas del cliente que atiende el portal. Columnas verificadas
// contra el script de esquema de sys_tecnicos (clientes.sucursal, mall,
// contacto, contacto_cargo; tecnico.visita, tecnico, catalogo_motivo).

interface FilaTienda {
  id: number | string;
  nombre: string;
  direccion: string;
  comuna: string;
  telefono: string | null;
  contacto: string | null;
  cargo: string | null;
  contacto_tel: string | null;
}

/**
 * Tiendas activas del cliente. El contacto es el primero cargado con alcance
 * SUCURSAL. NO hay en la base: horario de atención, equipos instalados ni
 * historial de incidencias por mes (ver docs/DATOS_PENDIENTES.md), así que esos
 * campos salen vacíos.
 */
export async function leerTiendas(): Promise<Tienda[]> {
  const filas = await consultaCon<FilaTienda>(
    `SELECT s.id, s.nombre, s.direccion, s.comuna, s.telefono,
            ct.nombre AS contacto, ct.cargo, ct.telefono AS contacto_tel
       FROM ${T.sucursal} s
       OUTER APPLY (
         SELECT TOP 1 c.nombre, c.telefono, cc.cargo
           FROM ${T.contacto_cargo} cc
           JOIN ${T.contacto} c ON c.id = cc.contacto_id
          WHERE cc.alcance_tipo = 'SUCURSAL' AND cc.alcance_id = s.id AND c.activo = 1
          ORDER BY cc.id
       ) ct
      WHERE s.cliente_id = @cliente AND s.activo = 1
      ORDER BY s.nombre`,
    [["cliente", sql.BigInt, clientePortalId()]],
  );
  return filas.map((f) => ({
    id: String(num(f.id)),
    n: f.nombre,
    dir: f.direccion,
    com: f.comuna,
    cont: f.contacto ?? "—",
    cargo: f.cargo ?? "—",
    tel: f.contacto_tel ?? f.telefono ?? "—",
    hor: "—",
    inc: Array.from({ length: 12 }, () => 0),
    eq: [],
  }));
}

interface FilaVisita {
  folio: string;
  sucursal_id: number | string;
  sucursal: string;
  tecnico: string;
  estado: string;
  fecha: string;
  hora: string | null;
  motivo: string;
  trabajo_solicitado: string;
}

/** Últimas 500 visitas del cliente, de la más reciente a la más antigua. */
export async function leerVisitas(): Promise<Visita[]> {
  const filas = await consultaCon<FilaVisita>(
    `SELECT TOP 500 v.folio, v.sucursal_id, s.nombre AS sucursal, t.nombre_completo AS tecnico, v.estado,
            ${F_FECHA("v.fecha_programada")} AS fecha, ${F_HORA("v.hora_programada")} AS hora,
            cm.nombre AS motivo, v.trabajo_solicitado
       FROM ${T.visita} v
       JOIN ${T.sucursal} s ON s.id = v.sucursal_id
       JOIN ${T.tecnico} t ON t.id = v.tecnico_id
       JOIN ${T.catalogo_motivo} cm ON cm.codigo = v.motivo_codigo
      WHERE v.cliente_id = @cliente AND v.activo = 1
      ORDER BY v.fecha_programada DESC, v.id DESC`,
    [["cliente", sql.BigInt, clientePortalId()]],
  );
  return filas.map((f) => ({
    folio: f.folio,
    tiendaId: String(num(f.sucursal_id)),
    tienda: f.sucursal,
    tecnico: f.tecnico,
    estado: f.estado,
    fecha: f.fecha,
    hora: f.hora,
    motivo: f.motivo,
    trabajoSolicitado: f.trabajo_solicitado,
  }));
}

/** Técnicos activos de DMC (para el filtro de la lista de tickets). */
export async function leerTecnicos(): Promise<string[]> {
  const filas = await consultaCon<{ nombre: string }>(
    `SELECT nombre_completo AS nombre FROM ${T.tecnico} WHERE activo = 1 ORDER BY nombre_completo`,
  );
  return filas.map((f) => f.nombre);
}
