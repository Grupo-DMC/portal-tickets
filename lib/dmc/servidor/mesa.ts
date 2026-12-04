import "server-only";
import { cache } from "react";
import { PORTAL as P, T } from "@/lib/db/esquema";
import { esBaseNoDisponible } from "@/lib/db/errores";
import { consultaCon, num, numONull, sql } from "@/lib/data/sql";
import { exigirAdmin } from "@/lib/auth";
import { esRolDeTienda } from "@/lib/cuenta-portal";
import { estadoDeBd, prioridadDeBd, tipoDeBd } from "../codigos";
import type { TipoFalla } from "../catalogos";
import { ahoraSantiago } from "../formato";
import { uno, type Consulta, type DatosMesa, type TicketMesa } from "../mesa";
import { vistaFicha, type DetalleMesa, type FichaPedida } from "../mesa-ficha";

// Lecturas de la mesa de ayuda DMC. SOLO LECTURA, de TODOS los clientes: cada una se
// hace como admin (es_admin = 1, ver lib/db/contexto.ts) y SIEMPRE después de
// exigirAdmin(). Las páginas lo exigen y aquí se vuelve a comprobar (va en la misma
// lectura de la sesión), para que nada pueda usar estas consultas sin ese permiso.

const ADMIN = { admin: true } as const;
const FOLIO = /^TKT-\d{4}-\d{4}$/;

/** Fecha de pared → ms (tedious entrega datetime2 como Date en UTC). */
const ms = (v: Date | string | null | undefined): number | null => (v == null ? null : new Date(v).getTime());

interface FilaTicket {
  id: string | number; folio: string; cliente_id: string | number; cliente: string; razon: string;
  sucursal_id: string | number; sucursal: string; mall: string | null; zona: string | null;
  serie: string | null; modelo: string | null; ubicacion: string | null;
  tipo: string; tipos: string | null; prioridad: string; estado: string; descripcion: string;
  contacto_nombre: string | null; contacto_telefono: string | null; tecnico_id: string | number | null; tecnico: string | null;
  creado_en: Date; actualizado_en: Date; asignado_en: Date | null; resuelto_en: Date | null; cerrado_en: Date | null;
  visita_en: Date | null; solucion: string | null; autor: string | null; rol_autor: string | null; autor_dmc: string | null;
  cerrado_por: string | null;
}
interface FilaTecnico { id: string | number; nombre: string; activo: boolean }
interface FilaCliente { id: string | number; nombre: string; razon: string; activo: boolean; tiendas: number | string; contacto: string | null }

function ticketDe(f: FilaTicket): TicketMesa {
  const tipo = tipoDeBd(f.tipo);
  const tipos = (f.tipos ?? "").split(",").filter(Boolean).map(tipoDeBd) as TipoFalla[];
  const estado = estadoDeBd(f.estado);
  const resuelto = ms(f.resuelto_en);
  const deTienda = esRolDeTienda(f.rol_autor);
  const tecnicoId = numONull(f.tecnico_id);
  return {
    dbId: num(f.id),
    id: f.folio,
    clienteId: String(num(f.cliente_id)),
    cliente: f.cliente,
    razon: f.razon,
    tienda: String(num(f.sucursal_id)),
    tiendaNombre: f.sucursal,
    mall: f.mall,
    zona: f.zona ?? "",
    serie: f.serie ?? "",
    modelo: f.modelo ?? "",
    ubicacion: f.ubicacion ?? "",
    creado: ms(f.creado_en)!,
    tipo,
    tipos: tipos.length ? tipos : [tipo],
    prio: prioridadDeBd(f.prioridad),
    desc: f.descripcion,
    contacto: { nombre: f.contacto_nombre ?? "", tel: f.contacto_telefono ?? "" },
    tecnicoId: tecnicoId === null ? null : String(tecnicoId),
    tecnico: f.tecnico,
    asignado: ms(f.asignado_en),
    visita: estado === "en_visita" || resuelto !== null ? ms(f.visita_en) : null,
    resuelto,
    cerrado: ms(f.cerrado_en),
    cerradoPor: f.cerrado_por,
    estadoFijo: estado,
    actualizado: ms(f.actualizado_en) ?? undefined,
    solucion: f.solucion,
    autor: f.autor ?? undefined,
    autorDmc: f.autor_dmc ?? undefined,
    creadoPor: deTienda ? (f.autor ?? undefined) : undefined,
    test: false,
    coment: [],
  };
}

/** `null` si la base no responde (el detalle ya quedó en el log del servidor). */
export async function oSinConexion<T>(leer: () => Promise<T>): Promise<{ v: T } | null> {
  try {
    return { v: await leer() };
  } catch (err) {
    if (esBaseNoDisponible(err)) return null;
    throw err;
  }
}

/** La hora de la base (hora de pared): con ella se calculan plazos y edades. */
export const leerAhora = cache(async function leerAhora(): Promise<number> {
  await exigirAdmin();
  const f = await consultaCon<{ ahora: Date }>(`/* q:mesa.ahora */ SELECT SYSDATETIME() AS ahora`, [], ADMIN);
  return ms(f[0]?.ahora) ?? ahoraSantiago();
});

/** Toda la cartera: tickets, técnicos y clientes. La comparten el layout y la página (cache). */
export const leerMesa = cache(async function leerMesa(): Promise<DatosMesa> {
  await exigirAdmin();
  const [ahora, tickets, tecnicos, clientes] = await Promise.all([
    leerAhora(),
    consultaCon<FilaTicket>(
      `/* q:mesa.tickets */ SELECT t.id, t.folio, s.cliente_id, c.nombre_fantasia AS cliente, c.razon_social AS razon,
              t.sucursal_id, s.nombre AS sucursal, m.nombre AS mall, s.region AS zona,
              e.serie, e.modelo_codigo AS modelo, e.ubicacion, t.tipo_falla_codigo AS tipo,
              (SELECT STRING_AGG(tt.tipo_falla_codigo, ',') WITHIN GROUP (ORDER BY tt.orden)
                 FROM ${T.ticket_tipo} tt WHERE tt.ticket_id = t.id) AS tipos,
              t.prioridad_codigo AS prioridad, t.estado_codigo AS estado, t.descripcion,
              t.contacto_nombre, t.contacto_telefono, t.tecnico_id, tec.nombre_completo AS tecnico,
              t.creado_en, t.actualizado_en, t.asignado_en, t.resuelto_en, t.cerrado_en,
              (SELECT MAX(ev.creado_en) FROM ${T.ticket_evento} ev WHERE ev.ticket_id = t.id AND ev.tipo = 'visita') AS visita_en,
              t.solucion, uc.nombre AS autor, pr.codigo AS rol_autor, u.nombre AS autor_dmc,
              (SELECT TOP 1 uc2.nombre FROM ${T.ticket_evento} ev2
                 JOIN ${T.usuario_cliente} uc2 ON uc2.id = ev2.usuario_cliente_id
                WHERE ev2.ticket_id = t.id AND ev2.tipo = 'cierre' ORDER BY ev2.id DESC) AS cerrado_por
         FROM ${T.ticket} t
         JOIN ${T.sucursal} s ON s.id = t.sucursal_id
         JOIN ${T.cliente} c ON c.id = s.cliente_id
         LEFT JOIN ${T.mall} m ON m.id = s.mall_id
         LEFT JOIN ${T.equipo} e ON e.id = t.equipo_id
         LEFT JOIN ${T.tecnico} tec ON tec.id = t.tecnico_id
         LEFT JOIN ${T.usuario_cliente} uc ON uc.id = t.creado_por_cliente
         LEFT JOIN ${P.cuenta} pc ON pc.cuenta_id = t.creado_por_cliente
         LEFT JOIN ${P.rol} pr ON pr.id = pc.rol_id AND pr.cliente_id = pc.cliente_id
         LEFT JOIN ${T.usuario} u ON u.id = t.creado_por
        WHERE t.activo = 1`, [], ADMIN),
    // Activos, más los inactivos que todavía figuran en algún ticket.
    consultaCon<FilaTecnico>(
      `/* q:mesa.tecnicos */ SELECT tec.id, tec.nombre_completo AS nombre, tec.activo FROM ${T.tecnico} tec
        WHERE tec.activo = 1 OR EXISTS (SELECT 1 FROM ${T.ticket} t WHERE t.tecnico_id = tec.id AND t.activo = 1)`, [], ADMIN),
    // Clientes activos, más los inactivos que aún tienen tickets abiertos.
    consultaCon<FilaCliente>(
      `/* q:mesa.clientes */ SELECT c.id, c.nombre_fantasia AS nombre, c.razon_social AS razon, c.activo,
              (SELECT COUNT(*) FROM ${T.sucursal} s WHERE s.cliente_id = c.id AND s.activo = 1) AS tiendas,
              (SELECT TOP 1 u.nombre FROM ${P.cuenta} pc
                 JOIN ${P.rol} pr ON pr.id = pc.rol_id AND pr.cliente_id = pc.cliente_id AND pr.codigo = 'r-adm'
                 JOIN ${T.usuario_cliente} u ON u.id = pc.cuenta_id AND u.activo = 1
                WHERE pc.cliente_id = c.id ORDER BY u.id) AS contacto
         FROM ${T.cliente} c
        WHERE c.activo = 1 OR EXISTS (SELECT 1 FROM ${T.ticket} t JOIN ${T.sucursal} s2 ON s2.id = t.sucursal_id
                                       WHERE s2.cliente_id = c.id AND t.activo = 1 AND t.estado_codigo NOT IN ('RESUELTO', 'CERRADO'))`, [], ADMIN),
  ]);

  return {
    ahora,
    tickets: tickets.map(ticketDe),
    tecnicos: tecnicos.map((f) => ({ id: String(num(f.id)), nombre: f.nombre, activo: Boolean(f.activo) })),
    clientes: clientes.map((f) => ({
      id: String(num(f.id)), nombre: f.nombre, razon: f.razon, activo: Boolean(f.activo), tiendas: num(f.tiendas), contacto: f.contacto,
    })),
  };
});

interface FilaComentario { id: string | number; origen: string; autor_nombre: string; texto: string; interno: boolean; creado_en: Date; rol_autor: string | null }
interface FilaEvento { tipo: string; titulo: string; creado_en: Date }
interface FilaAdjunto { id: string | number; nombre: string; mime: string; comentario_id: string | number | null }

/** Conversación completa (notas internas incluidas), eventos y adjuntos de un ticket. */
async function leerDetalleMesa(ticket: number): Promise<DetalleMesa> {
  await exigirAdmin();
  const p = [["ticket", sql.BigInt, ticket]] as Parameters<typeof consultaCon>[1];
  const [com, ev, adj] = await Promise.all([
    consultaCon<FilaComentario>(
      `/* q:mesa.ticket.comentarios */ SELECT c.id, c.origen, c.autor_nombre, c.texto, c.interno, c.creado_en, pr.codigo AS rol_autor
         FROM ${T.ticket_comentario} c
         LEFT JOIN ${P.cuenta} pc ON pc.cuenta_id = c.autor_cliente_id
         LEFT JOIN ${P.rol} pr ON pr.id = pc.rol_id AND pr.cliente_id = pc.cliente_id
        WHERE c.ticket_id = @ticket ORDER BY c.creado_en, c.id`, p, ADMIN),
    consultaCon<FilaEvento>(
      `/* q:mesa.ticket.eventos */ SELECT ev.tipo, ev.titulo, ev.creado_en FROM ${T.ticket_evento} ev
        WHERE ev.ticket_id = @ticket AND ev.tipo <> 'nota' ORDER BY ev.creado_en, ev.id`, p, ADMIN),
    consultaCon<FilaAdjunto>(
      `/* q:mesa.ticket.adjuntos */ SELECT a.id, a.nombre, a.mime, a.comentario_id FROM ${T.ticket_adjunto} a
        WHERE a.ticket_id = @ticket AND a.activo = 1 AND a.almacen_clave IS NOT NULL ORDER BY a.id`, p, ADMIN),
  ]);
  return {
    comentarios: com.map((c) => ({
      id: num(c.id),
      rol: c.origen !== "CLIENTE" ? "dmc" : esRolDeTienda(c.rol_autor) ? "local" : "cliente",
      autor: c.autor_nombre,
      txt: c.texto,
      interno: Boolean(c.interno),
      fecha: ms(c.creado_en)!,
    })),
    eventos: ev.map((e) => ({ tipo: e.tipo, titulo: e.titulo, fecha: ms(e.creado_en)! })),
    adjuntos: adj.map((a) => ({ id: num(a.id), nombre: a.nombre, mime: a.mime, comentarioId: numONull(a.comentario_id) })),
  };
}

/** La ficha que pide la URL (?ticket=FOLIO), o null si no pide ninguna. */
export async function leerFicha(d: DatosMesa, consulta: Consulta): Promise<FichaPedida | null> {
  const folio = uno(consulta, "ticket").toUpperCase();
  if (!folio) return null;
  const t = FOLIO.test(folio) ? d.tickets.find((x) => x.id === folio) : undefined;
  return t ? { folio, vista: vistaFicha(d, t, await leerDetalleMesa(t.dbId)) } : { folio, vista: null };
}
