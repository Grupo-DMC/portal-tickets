import "server-only";
import { PORTAL as P, T } from "@/lib/db/esquema";
import { consultaCon, num, sql, type Parametro } from "@/lib/data/sql";
import { esRolDeTienda, telefonoNacional } from "@/lib/cuenta-portal";
import { estadoDeBd, prioridadDeBd, tipoDeBd } from "../codigos";
import type { TipoFalla } from "../catalogos";
import type { Alcance, DatosCliente, Persona, Visita } from "../portal";
import { CIERRE_H } from "../catalogos";
import { H, ahoraSantiago } from "../formato";
import type { Equipo, Ticket } from "../tickets";

// Lecturas del portal del cliente y del portal de tienda en DMC_Core. SOLO LECTURA.
//
// Regla de oro: TODA consulta lleva `cliente_id = @cliente` (el de la SESIÓN) y,
// si la cuenta no ve todas las tiendas, `s.id IN (@sucursales)`: las tiendas de su
// alcance en sys_clientes (portal.cuenta), que lib/data/db/cuentas-portal.ts
// resuelve en cada petición. Un id de otra empresa no aparece nunca: para el
// portal simplemente no existe. En el portal de tienda se suma `s.id = @sucursal`
// (la tienda elegida, ya validada contra esa misma lista). Cada consulta lleva
// una etiqueta `/* q:… */` que las pruebas usan para reconocerla.
//
// Columnas verificadas contra sql/001 a 008 y ddl_dmc_core.sql. Lo que la base
// no tiene (zona de la tienda, duración de la visita) se toma de lo más
// cercano que sí existe y se anota en docs/DATOS_PENDIENTES.md.

/** Fecha de pared → ms. tedious entrega datetime2 como Date en UTC (useUTC). */
const ms = (v: Date | string | null | undefined): number | null => (v == null ? null : new Date(v).getTime());

export const filtroTiendas = (a: Alcance) =>
  [
    a.sucursales === null
      ? ""
      : "AND s.id IN (SELECT CAST(j.[value] AS bigint) FROM OPENJSON(@sucursales) j)",
    a.sucursalId == null ? "" : "AND s.id = @sucursal",
  ].join(" ");
export const params = (a: Alcance): Parametro[] => [
  ["cliente", sql.BigInt, a.clienteId],
  ["cuenta", sql.BigInt, a.cuentaId],
  ...(a.sucursales === null ? [] : [["sucursales", sql.NVarChar(sql.MAX), JSON.stringify(a.sucursales)] as Parametro]),
  ...(a.sucursalId == null ? [] : [["sucursal", sql.BigInt, a.sucursalId] as Parametro]),
];

interface FilaTienda { id: string | number; nombre: string; mall: string | null; zona: string; activo: boolean }
interface FilaEquipo { sucursal_id: string | number; serie: string; modelo: string; ubicacion: string }
interface FilaTicket {
  id: string | number; folio: string; sucursal_id: string | number; serie: string | null;
  tipo: string; tipos: string | null; prioridad: string; estado: string; descripcion: string;
  contacto_nombre: string | null; contacto_telefono: string | null; tecnico: string | null;
  creado_en: Date; actualizado_en: Date; asignado_en: Date | null; resuelto_en: Date | null; cerrado_en: Date | null;
  visita_en: Date | null; solucion: string | null; anterior: string | null;
  autor: string | null; rol_autor: string | null; cerrado_por: string | null; desde: string | null;
  /** Autor del último evento 'cierre': "Sistema" en el cierre automático de las 72 h (mesa-cierre.ts). */
  cierre_autor?: string | null;
}
/** AUTOR_CIERRE_AUTOMATICO de mesa-cierre.ts: el evento lo firma "Sistema". */
const SISTEMA = "Sistema";

/**
 * ¿El cierre guardado es el automático de las 72 h? Desde que la mesa lo persiste, el
 * ticket queda CERRADO con cerrado_en = resuelto_en + 72 h y un evento 'cierre' de
 * "Sistema", sin cuenta. Debe verse igual que antes de guardarse: "Cerrado
 * automáticamente", no "Cerrado por DMC".
 */
export function cierreAutomatico(f: Pick<FilaTicket, "cerrado_por" | "cierre_autor" | "cerrado_en" | "resuelto_en">): boolean {
  if (f.cerrado_por || f.cerrado_en == null) return false;
  if (f.cierre_autor === SISTEMA) return true;
  // Sin el evento (cerrado antes de registrarlo): la fecha exacta de las 72 h lo delata.
  return !f.cierre_autor && f.resuelto_en != null && ms(f.cerrado_en)! - ms(f.resuelto_en)! === CIERRE_H * H;
}

interface FilaVisita {
  folio: string; sucursal_id: string | number; fecha: string; hora: string | null; estado: string;
  motivo: string; trabajo: string; tecnico: string; ticket: string | null;
}
interface FilaEncargado { sucursal_id: string | number; nombre: string; telefono: string | null }

export async function leerDatosCliente(a: Alcance): Promise<DatosCliente> {
  const p = params(a);
  const [reloj, empresa, tiendasF, equiposF, ticketsF, visitasF, encargadosF] = await Promise.all([
    // La hora de la base: las fechas se guardan en hora del servidor (SYSDATETIME), sin zona.
    consultaCon<{ ahora: Date }>(`/* q:ahora */ SELECT SYSDATETIME() AS ahora`),
    consultaCon<{ nombre: string; razon: string; rut: string }>(
      `/* q:empresa */ SELECT c.nombre_fantasia AS nombre, c.razon_social AS razon, c.rut FROM ${T.cliente} c WHERE c.id = @cliente`, [p[0]]),
    // Zona: la base no tiene "zona"; se usa la región de la sucursal.
    consultaCon<FilaTienda>(
      `/* q:tiendas */ SELECT s.id, s.nombre, m.nombre AS mall, s.region AS zona, s.activo
         FROM ${T.sucursal} s LEFT JOIN ${T.mall} m ON m.id = s.mall_id
        WHERE s.cliente_id = @cliente ${filtroTiendas(a)}`, p),
    consultaCon<FilaEquipo>(
      `/* q:equipos */ SELECT e.sucursal_id, e.serie, e.modelo_codigo AS modelo, e.ubicacion
         FROM ${T.equipo} e JOIN ${T.sucursal} s ON s.id = e.sucursal_id
        WHERE s.cliente_id = @cliente AND e.activo = 1 ${filtroTiendas(a)}
        ORDER BY e.sucursal_id, e.id`, p),
    consultaCon<FilaTicket>(
      `/* q:tickets */ SELECT t.id, t.folio, t.sucursal_id, e.serie, t.tipo_falla_codigo AS tipo,
              (SELECT STRING_AGG(tt.tipo_falla_codigo, ',') WITHIN GROUP (ORDER BY tt.orden)
                 FROM ${T.ticket_tipo} tt WHERE tt.ticket_id = t.id) AS tipos,
              t.prioridad_codigo AS prioridad, t.estado_codigo AS estado, t.descripcion,
              t.contacto_nombre, t.contacto_telefono, tec.nombre_completo AS tecnico,
              t.creado_en, t.actualizado_en, t.asignado_en, t.resuelto_en, t.cerrado_en,
              -- La visita más reciente: tras una reapertura y una nueva visita, la que cuenta es la nueva.
              (SELECT MAX(ev.creado_en) FROM ${T.ticket_evento} ev WHERE ev.ticket_id = t.id AND ev.tipo = 'visita') AS visita_en,
              t.solucion, ant.folio AS anterior,
              uc.nombre AS autor, pr.codigo AS rol_autor, t.desde,
              (SELECT TOP 1 uc2.nombre FROM ${T.ticket_evento} ev2
                 JOIN ${T.usuario_cliente} uc2 ON uc2.id = ev2.usuario_cliente_id
                WHERE ev2.ticket_id = t.id AND ev2.tipo = 'cierre' ORDER BY ev2.id DESC) AS cerrado_por,
              (SELECT TOP 1 ev3.autor FROM ${T.ticket_evento} ev3
                WHERE ev3.ticket_id = t.id AND ev3.tipo = 'cierre' ORDER BY ev3.id DESC) AS cierre_autor
         FROM ${T.ticket} t
         JOIN ${T.sucursal} s ON s.id = t.sucursal_id
         LEFT JOIN ${T.equipo} e ON e.id = t.equipo_id
         LEFT JOIN ${T.tecnico} tec ON tec.id = t.tecnico_id
         LEFT JOIN ${T.ticket} ant ON ant.id = t.ticket_anterior_id
         LEFT JOIN ${T.usuario_cliente} uc ON uc.id = t.creado_por_cliente
         LEFT JOIN ${P.cuenta} pc ON pc.cuenta_id = t.creado_por_cliente
         LEFT JOIN ${P.rol} pr ON pr.id = pc.rol_id AND pr.cliente_id = pc.cliente_id
        WHERE s.cliente_id = @cliente AND t.activo = 1 ${filtroTiendas(a)}`, p),
    consultaCon<FilaVisita>(
      `/* q:visitas */ SELECT v.folio, v.sucursal_id, CONVERT(varchar(10), v.fecha_programada, 23) AS fecha,
              CONVERT(varchar(5), v.hora_programada, 108) AS hora, v.estado, cm.nombre AS motivo,
              v.trabajo_solicitado AS trabajo, tec.nombre_completo AS tecnico,
              (SELECT TOP 1 t.folio FROM ${T.ticket} t WHERE t.visita_id = v.id AND t.activo = 1) AS ticket
         FROM ${T.visita} v
         JOIN ${T.sucursal} s ON s.id = v.sucursal_id
         JOIN ${T.tecnico} tec ON tec.id = v.tecnico_id
         JOIN ${T.catalogo_motivo} cm ON cm.codigo = v.motivo_codigo
        WHERE v.cliente_id = @cliente AND s.cliente_id = @cliente AND v.activo = 1
          AND v.estado NOT IN ('CANCELADA', 'CANCELADA_ADMIN') ${filtroTiendas(a)}`, p),
    consultaCon<FilaEncargado>(
      `/* q:encargados */ SELECT cs.sucursal_id, u.nombre, pc.telefono
         FROM ${P.cuenta_sucursal} cs
         JOIN ${P.cuenta} pc ON pc.cuenta_id = cs.cuenta_id AND pc.cliente_id = @cliente
         JOIN ${P.rol} pr ON pr.id = pc.rol_id AND pr.cliente_id = pc.cliente_id AND pr.codigo IN ('r-tienda', 'r-local')
         JOIN ${T.usuario_cliente} u ON u.id = cs.cuenta_id AND u.activo = 1 AND u.cliente_id = @cliente
         JOIN ${T.sucursal} s ON s.id = cs.sucursal_id AND s.cliente_id = @cliente
        WHERE cs.cliente_id = @cliente ${filtroTiendas(a)}
        ORDER BY cs.sucursal_id, u.nombre`, p),
  ]);

  const equipos = new Map<string, Equipo[]>();
  for (const e of equiposF) {
    const k = String(num(e.sucursal_id));
    const l = equipos.get(k) ?? [];
    l.push({ serie: e.serie, modelo: e.modelo, ubic: e.ubicacion });
    equipos.set(k, l);
  }
  const tiendas = tiendasF.map((f) => {
    const id = String(num(f.id));
    return { id, nombre: f.nombre, mall: f.mall, zona: f.zona || "", equipos: equipos.get(id) ?? [], activa: Boolean(f.activo) };
  });

  const tickets: Ticket[] = ticketsF.map((f) => {
    const tipo = tipoDeBd(f.tipo);
    const tipos = (f.tipos ?? "").split(",").filter(Boolean).map(tipoDeBd) as TipoFalla[];
    const estado = estadoDeBd(f.estado);
    const resuelto = ms(f.resuelto_en);
    return {
      id: f.folio,
      creado: ms(f.creado_en)!,
      tienda: String(num(f.sucursal_id)),
      tipo,
      tipos: tipos.length ? tipos : [tipo],
      prio: prioridadDeBd(f.prioridad),
      serie: f.serie ?? "",
      desc: f.descripcion,
      contacto: { nombre: f.contacto_nombre ?? "", tel: f.contacto_telefono ?? "" },
      tecnico: f.tecnico,
      asignado: ms(f.asignado_en),
      visita: estado === "en_visita" || resuelto !== null ? ms(f.visita_en) : null,
      resuelto,
      cerrado: ms(f.cerrado_en),
      cerradoPor: f.cerrado_por,
      cierreAuto: cierreAutomatico(f),
      estadoFijo: estado,
      actualizado: ms(f.actualizado_en) ?? undefined,
      solucion: f.solucion,
      anterior: f.anterior,
      autor: f.autor ?? undefined,
      creadoPor: esRolDeTienda(f.rol_autor) ? (f.autor ?? undefined) : undefined,
      desde: f.desde,
      test: false,
      coment: [],
    };
  });

  const ahora = ms(reloj[0]?.ahora) ?? ahoraSantiago();
  const visitas: Visita[] = visitasF.map((f) => {
    const fecha = Date.parse(`${f.fecha}T${f.hora ?? "09:00"}:00Z`);
    const hecha = f.estado === "COMPLETADA";
    return {
      folio: f.folio, tienda: String(num(f.sucursal_id)), fecha, tipo: f.ticket ? "Atención de ticket" : f.motivo,
      tecnico: f.tecnico, ticket: f.ticket, res: f.trabajo, prev: !f.ticket,
      programada: !hecha && fecha > ahora, dur: null,
    };
  }).filter((v) => v.programada || v.fecha <= ahora);

  const encargados: Record<string, Persona> = {};
  for (const e of encargadosF) {
    const k = String(num(e.sucursal_id));
    encargados[k] ??= { nombre: e.nombre, tel: telefonoNacional(e.telefono) };
  }

  const emp = empresa[0] ?? { nombre: "Empresa", razon: "", rut: "" };
  return {
    ahora,
    empresa: { nombre: emp.nombre, razon: emp.razon, rut: emp.rut },
    tiendas,
    tiendaPrueba: { id: "", nombre: "", mall: null, zona: "", equipos: [] },
    tickets,
    visitas,
    encargados,
  };
}

interface FilaComentario { origen: string; autor_nombre: string; texto: string; creado_en: Date; autor_id: string | number | null; rol_autor: string | null }
interface FilaEvento { tipo: string; titulo: string; creado_en: Date }
interface FilaAdjunto { id: string | number; nombre: string; mime: string }

/**
 * Conversación, eventos y adjuntos de UN ticket, ya verificado como del cliente.
 * Los comentarios salen SOLO de v_ticket_comentario_cliente (sin notas internas)
 * y los adjuntos de v_ticket_adjunto_cliente. Se repite el filtro por cliente.
 */
export async function leerDetalleTicket(a: Alcance, folio: string): Promise<Pick<Ticket, "coment" | "eventos" | "adjuntos"> | null> {
  const p: Parametro[] = [...params(a), ["folio", sql.VarChar(16), folio]];
  const idF = await consultaCon<{ id: string | number }>(
    `/* q:ticket.id */ SELECT t.id FROM ${T.ticket} t JOIN ${T.sucursal} s ON s.id = t.sucursal_id
      WHERE t.folio = @folio AND t.activo = 1 AND s.cliente_id = @cliente ${filtroTiendas(a)}`, p);
  if (!idF[0]) return null;
  const pi: Parametro[] = [...params(a), ["ticket", sql.BigInt, num(idF[0].id)]];
  const [com, ev, adj] = await Promise.all([
    consultaCon<FilaComentario>(
      `/* q:ticket.comentarios */ SELECT c.origen, c.autor_nombre, c.texto, c.creado_en, tc.autor_cliente_id AS autor_id, pr.codigo AS rol_autor
         FROM ${T.v_ticket_comentario_cliente} c
         JOIN ${T.ticket_comentario} tc ON tc.id = c.id AND tc.ticket_id = c.ticket_id
         LEFT JOIN ${P.cuenta} pc ON pc.cuenta_id = tc.autor_cliente_id
         LEFT JOIN ${P.rol} pr ON pr.id = pc.rol_id AND pr.cliente_id = pc.cliente_id
        WHERE c.ticket_id = @ticket AND c.cliente_id = @cliente ORDER BY c.creado_en, c.id`, pi),
    // 'nota' queda fuera: los mensajes ya se muestran y una nota puede ser interna.
    // 'crea', 'asig', 'visita' y 'res' se dibujan desde las fechas del ticket.
    consultaCon<FilaEvento>(
      `/* q:ticket.eventos */ SELECT ev.tipo, ev.titulo, ev.creado_en FROM ${T.ticket_evento} ev
         JOIN ${T.ticket} t ON t.id = ev.ticket_id
         JOIN ${T.sucursal} s ON s.id = t.sucursal_id
        WHERE ev.ticket_id = @ticket AND s.cliente_id = @cliente AND ev.tipo IN ('est') ORDER BY ev.creado_en, ev.id`, pi),
    consultaCon<FilaAdjunto>(
      `/* q:ticket.adjuntos */ SELECT a.id, a.nombre, a.mime FROM ${T.v_ticket_adjunto_cliente} a
        WHERE a.ticket_id = @ticket AND a.cliente_id = @cliente AND a.comentario_id IS NULL ORDER BY a.id`, pi),
  ]);
  return {
    coment: com.map((c) => ({
      autor: c.autor_nombre,
      // Los mensajes de la tienda se distinguen de los de la oficina por el rol (en sys_clientes) de quien escribe.
      rol: c.origen !== "CLIENTE" ? "dmc" : esRolDeTienda(c.rol_autor) ? "local" : "cliente",
      fecha: ms(c.creado_en)!,
      txt: c.texto,
      propio: c.autor_id != null && num(c.autor_id) === a.cuentaId,
    })),
    eventos: ev.map((e) => ({ fecha: ms(e.creado_en)!, txt: e.titulo })),
    adjuntos: adj.map((x) => ({ id: num(x.id), nombre: x.nombre, mime: x.mime ?? "" })),
  };
}
