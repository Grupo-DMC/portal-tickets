import "server-only";
import { T } from "@/lib/db/esquema";
import { ejecutor, type Parametro } from "@/lib/db/ejecutor";
import { consultaCon, num, sql } from "@/lib/data/sql";
import { PRIORIDAD_A_BD, TIPO_A_BD } from "../codigos";
import type { Alcance } from "../portal";
import type { EntradaReporte } from "../reporte";
import { registrarAviso } from "./avisos-escritura";
import { filtroTiendas, params } from "./db";
import { evento } from "./db-escritura";

// Crear un reporte (desde el portal de tienda o con «Nueva solicitud» del portal del
// cliente) y las escrituras de soporte de la tienda. Cada una va en UNA transacción,
// con el cliente de la SESIÓN y la tienda elegida: una tienda ajena o no asignada a la
// cuenta no se toca nunca.
//
// Permisos que usan (sql/001 a 003 y 007): INSERT en ticket, ticket_tipo, ticket_adjunto,
// ticket_evento, notificacion y soporte_mensaje; EXECUTE de sp_siguiente_folio_ticket.

/** El equipo o la tienda del formulario no corresponden a la cuenta. */
export class ReporteInvalido extends Error {
  constructor(readonly seccion: "eq") { super("Reporte inválido"); }
}

export interface ArchivoGuardado { clave: string; nombre: string; mime: string; bytes: number }

/** Desde dónde se ingresa: el portal de tienda avisa a la empresa; el del cliente, no. */
export type Origen = "tienda" | "portal";

/** Alguna de las subidas ya quedó en un ticket. */
export class AdjuntosYaUsados extends Error {
  constructor() { super("Adjuntos ya usados"); }
}

export interface SubidaUsada { prefijo: string; clave: string; folio: string; cuentaId: number | null }

/** La consulta de «¿alguna de estas subidas ya está en un ticket de la empresa?». */
function consultaUsadas(a: Alcance, prefijos: string[]): { texto: string; params: Parametro[] } {
  return {
    texto: `/* q:adjunto.usado */ SELECT x.almacen_clave AS clave, t.folio, x.creado_por_cliente AS cuenta
       FROM ${T.ticket_adjunto} x
       JOIN ${T.ticket} t ON t.id = x.ticket_id
       JOIN ${T.sucursal} s ON s.id = t.sucursal_id
      WHERE s.cliente_id = @cliente ${filtroTiendas(a)}
        AND (${prefijos.map((_, i) => `x.almacen_clave LIKE @subida${i}`).join(" OR ")})`,
    params: [...params(a), ...prefijos.map((p, i): Parametro => [`subida${i}`, sql.NVarChar(400), `${p}%`])],
  };
}

type FilaUsada = { clave: string; folio: string; cuenta: string | number | null };
const usadas = (filas: FilaUsada[], prefijos: string[]): SubidaUsada[] =>
  filas.flatMap((f) => {
    const prefijo = prefijos.find((p) => f.clave.startsWith(p));
    return prefijo ? [{ prefijo, clave: f.clave, folio: f.folio, cuentaId: f.cuenta == null ? null : num(f.cuenta) }] : [];
  });

export async function subidasUsadas(a: Alcance, prefijos: string[]): Promise<SubidaUsada[]> {
  if (!prefijos.length) return [];
  const q = consultaUsadas(a, prefijos);
  return usadas(await consultaCon<FilaUsada>(q.texto, q.params), prefijos);
}

export interface OpcionesCrear {
  origen?: Origen;
  /** Prefijos de las subidas directas: ningún ticket puede tenerlos todavía. */
  unicos?: string[];
}

/** Crea el ticket de una tienda con sus fallas, adjuntos, evento y aviso. Devuelve el folio real. */
export async function crearReporteEnBd(a: Alcance, e: EntradaReporte, archivos: ArchivoGuardado[], opciones: OpcionesCrear = {}): Promise<string> {
  const { origen = "tienda", unicos = [] } = opciones;
  return ejecutor().transaccion(async (tx) => {
    const base = params(a);
    const sucursal = await tx.consultar<{ id: string | number }>(
      `/* q:crear.sucursal */ SELECT s.id FROM ${T.sucursal} s WHERE s.cliente_id = @cliente ${filtroTiendas(a)}`, base,
    );
    if (!sucursal[0]) throw new ReporteInvalido("eq");

    let equipoId: number | null = null;
    if (e.serie) {
      const eq = await tx.consultar<{ id: string | number }>(
        `/* q:crear.equipo */ SELECT q.id FROM ${T.equipo} q JOIN ${T.sucursal} s ON s.id = q.sucursal_id
          WHERE q.serie = @serie AND q.activo = 1 AND s.cliente_id = @cliente ${filtroTiendas(a)}`,
        [...base, ["serie", sql.VarChar(40), e.serie]],
      );
      if (!eq[0]) throw new ReporteInvalido("eq");
      equipoId = num(eq[0].id);
    }

    // "Volver a reportar": solo vale un reporte de la MISMA tienda; cualquier otro folio se ignora.
    let anteriorId: number | null = null;
    if (e.anterior) {
      const ant = await tx.consultar<{ id: string | number }>(
        `/* q:crear.anterior */ SELECT t.id FROM ${T.ticket} t JOIN ${T.sucursal} s ON s.id = t.sucursal_id
          WHERE t.folio = @anterior AND t.activo = 1 AND s.cliente_id = @cliente ${filtroTiendas(a)}`,
        [...base, ["anterior", sql.VarChar(16), e.anterior]],
      );
      anteriorId = ant[0] ? num(ant[0].id) : null;
    }

    // El folio se pide DENTRO de esta transacción: si algo falla se revierte y no queda un hueco.
    const f = await tx.consultar<{ folio: string }>(
      `/* q:crear.folio */ DECLARE @folio varchar(16);
       EXEC tickets.sp_siguiente_folio_ticket @folio = @folio OUTPUT;
       SELECT @folio AS folio;`,
    );
    const folio = f[0]?.folio;
    if (!folio) throw new Error("No se pudo reservar el folio.");

    // El contador del folio queda tomado hasta el final: los envíos simultáneos pasan de a uno,
    // así que esta comprobación no puede cruzarse con otro envío de las mismas subidas.
    if (unicos.length) {
      const q = consultaUsadas(a, unicos);
      if ((await tx.consultar<FilaUsada>(q.texto, q.params)).length) throw new AdjuntosYaUsados();
    }

    // El INSERT ... SELECT repite el filtro de cliente y tienda: una tienda ajena inserta 0 filas.
    const t = await tx.consultar<{ id: string | number | null }>(
      `/* q:crear.ticket */ INSERT INTO ${T.ticket}
         (folio, sucursal_id, equipo_id, tipo_falla_codigo, prioridad_codigo, descripcion, contacto_nombre, contacto_telefono,
          desde, ticket_anterior_id, creado_por_cliente)
       SELECT @folio, s.id, @equipo, @tipo, @prioridad, @descripcion, @contacto, @telefono, @desde, @anteriorId, @cuenta
         FROM ${T.sucursal} s WHERE s.cliente_id = @cliente ${filtroTiendas(a)};
       SELECT CAST(SCOPE_IDENTITY() AS bigint) AS id;`,
      [
        ...base, ["folio", sql.VarChar(16), folio], ["equipo", sql.BigInt, equipoId], ["tipo", sql.VarChar(30), TIPO_A_BD[e.tipos[0]]],
        ["prioridad", sql.VarChar(10), PRIORIDAD_A_BD[e.prioridad]], ["descripcion", sql.NVarChar(2000), e.descripcion],
        ["contacto", sql.NVarChar(80), e.nombre], ["telefono", sql.VarChar(30), e.telefono], ["desde", sql.VarChar(6), e.desde || null],
        ["anteriorId", sql.BigInt, anteriorId],
      ],
    );
    if (t[0]?.id == null) throw new ReporteInvalido("eq");
    const ticket = num(t[0].id);

    // Todas las fallas marcadas; la primera es la principal (sql/003).
    for (const [i, tipo] of e.tipos.entries()) {
      await tx.consultar(
        `/* q:crear.tipo */ INSERT INTO ${T.ticket_tipo} (ticket_id, tipo_falla_codigo, orden) VALUES (@ticket, @tipo, @orden)`,
        [["ticket", sql.BigInt, ticket], ["tipo", sql.VarChar(30), TIPO_A_BD[tipo]], ["orden", sql.TinyInt, i + 1]],
      );
    }
    for (const x of archivos) {
      await tx.consultar(
        `/* q:crear.adjunto */ INSERT INTO ${T.ticket_adjunto} (ticket_id, comentario_id, nombre, mime, bytes, almacen_clave, creado_por_cliente)
         VALUES (@ticket, NULL, @nombre, @mime, @bytes, @clave, @cuenta)`,
        [
          ["ticket", sql.BigInt, ticket], ["nombre", sql.NVarChar(200), x.nombre], ["mime", sql.VarChar(40), x.mime],
          ["bytes", sql.Int, x.bytes], ["clave", sql.NVarChar(400), x.clave], ["cuenta", sql.BigInt, a.cuentaId],
        ],
      );
    }
    await evento(tx, ticket, a, "crea", `Solicitud ingresada por ${a.nombre}${origen === "tienda" ? " desde el portal del local" : ""}`);
    if (origen === "tienda") {
      await registrarAviso(tx, { clienteId: a.clienteId, ticketId: ticket, regla: "local", texto: `${a.nombre} reportó ${folio} desde el portal del local`, paraCuenta: null });
    }
    return folio;
  });
}

export class SoporteNoDisponible extends Error {}

/** Un mensaje de la tienda a la mesa de ayuda. */
export async function enviarSoporteEnBd(a: Alcance, texto: string): Promise<void> {
  await ejecutor().transaccion(async (tx) => {
    const r = await tx.consultar<{ n: number }>(
      `/* q:soporte.enviar */ INSERT INTO ${T.soporte_mensaje} (sucursal_id, origen, autor_cliente_id, autor_nombre, texto)
       SELECT s.id, 'TIENDA', @cuenta, @autor, @texto FROM ${T.sucursal} s WHERE s.cliente_id = @cliente ${filtroTiendas(a)};
       SELECT @@ROWCOUNT AS n;`,
      [...params(a), ["autor", sql.NVarChar(160), a.nombre], ["texto", sql.NVarChar(1000), texto]],
    );
    if (Number(r[0]?.n) !== 1) throw new SoporteNoDisponible();
  });
}

/** Marca como leídos los mensajes de la mesa de ayuda de esta tienda. */
export async function marcarSoporteLeidoEnBd(a: Alcance): Promise<void> {
  await ejecutor().transaccion(async (tx) => {
    await tx.consultar(
      `/* q:soporte.leer */ UPDATE m SET leido_en = SYSDATETIME()
         FROM ${T.soporte_mensaje} m JOIN ${T.sucursal} s ON s.id = m.sucursal_id
        WHERE s.cliente_id = @cliente ${filtroTiendas(a)} AND m.origen = 'SOPORTE_DMC' AND m.leido_en IS NULL`,
      params(a),
    );
  });
}
