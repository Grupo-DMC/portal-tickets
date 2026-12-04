import "server-only";
import { getSesion } from "@/lib/auth";
import { consultaCon, num, sql, type Parametro } from "@/lib/data/sql";
import { esBaseNoDisponible } from "@/lib/db/errores";
import { ejecutor } from "@/lib/db/ejecutor";
import { T } from "@/lib/db/esquema";
import { log } from "@/lib/log";
import { REGLAS, esValor, recomendadas, type Preferencias, type VistaAvisos } from "../avisos";
import { armarAvisos, type FilaAviso, type FilaComentarioAviso, type FilaPropia } from "../avisos-armar";
import { SLA_H } from "../catalogos";
import { ahoraSantiago } from "../formato";
import type { Alcance } from "../portal";
import { alcanceDe } from "./datos";
import { filtroTiendas, params } from "./db";
import { tablaExiste } from "./objetos";

// La campanita del portal del cliente (tickets.notificacion* de sql/001 y sql/006).
//
// Alcance de TODA consulta: avisos del cliente de la SESIÓN, dirigidos a todas sus
// cuentas o a esta, y solo de tickets de tiendas que la cuenta ve. Las escrituras
// (leídos y preferencias) son siempre de la propia cuenta.
//
// Permisos que usa (sql/001, 002 y 006): SELECT en tickets; INSERT en notificacion,
// notificacion_leida, notificacion_lectura y notificacion_preferencia; UPDATE en las
// dos últimas.

const TABLAS = ["tickets.notificacion", "tickets.notificacion_lectura", "tickets.notificacion_preferencia", "tickets.notificacion_leida"];
const DIAS = 30;
/** Un plazo cruzado hace más de estas horas ya no se avisa (la ventana de 3 días del prototipo). */
const VENTANA_PLAZO_H = 72;

export class AvisosNoDisponibles extends Error {}

/** Sin las tablas de sql/006 la campanita queda vacía, sin romper el portal. */
export async function hayAvisos(): Promise<boolean> {
  for (const t of TABLAS) if (!(await tablaExiste(t))) return false;
  return true;
}

/**
 * La cuenta del portal del cliente, sin redirigir: la usan las rutas que se consultan
 * en segundo plano (un corte de la base no puede sacar a nadie de la pantalla).
 */
export async function alcanceDelPortal(): Promise<Alcance | null> {
  const s = await getSesion();
  if (!s || s.usuario.tipo !== "cliente" || s.usuario.clienteId === null || s.usuario.roles.includes("CLIENTE_TIENDA")) return null;
  return alcanceDe({ ...s, clienteId: s.usuario.clienteId });
}

/** El aviso `n` con su ticket `t` y su tienda `s`. Va siempre con `dentroDelAlcance`. */
const DE_AVISOS = () =>
  `FROM ${T.notificacion} n
   LEFT JOIN ${T.ticket} t ON t.id = n.ticket_id AND t.activo = 1
   LEFT JOIN ${T.sucursal} s ON s.id = t.sucursal_id AND s.cliente_id = @cliente`;
const dentroDelAlcance = (a: Alcance) =>
  `n.cliente_id = @cliente AND (n.usuario_cliente_id IS NULL OR n.usuario_cliente_id = @cuenta)
   AND (n.ticket_id IS NULL OR (s.id IS NOT NULL ${filtroTiendas(a)}))`;

const fallasDe = () =>
  `(SELECT STRING_AGG(tt.tipo_falla_codigo, ',') WITHIN GROUP (ORDER BY tt.orden) FROM ${T.ticket_tipo} tt WHERE tt.ticket_id = t.id)`;
const columnasDeTicket = () =>
  `t.id AS ticket_id, t.folio, s.nombre AS tienda, t.tipo_falla_codigo AS tipo, ${fallasDe()} AS tipos, t.descripcion`;

type FilaPreferencias = { propios: boolean | number; sonido: boolean | number } & Record<string, unknown>;

async function leerPreferencias(a: Alcance): Promise<Preferencias> {
  const [f] = await consultaCon<FilaPreferencias>(
    `/* q:avisos.prefs */ SELECT p.propios, p.sonido, p.asig, p.visita, p.msg, p.res, p.riesgo, p.sla, p.cierre, p.[local] AS [local]
       FROM ${T.notificacion_preferencia} p
       JOIN ${T.usuario_cliente} u ON u.id = p.usuario_cliente_id
      WHERE p.usuario_cliente_id = @cuenta AND u.cliente_id = @cliente`,
    params(a),
  );
  const p = recomendadas();
  if (!f) return p; // sin fila = lo recomendado
  p.propios = Boolean(f.propios);
  p.sonido = Boolean(f.sonido);
  for (const k of REGLAS) {
    const v = f[k];
    if (esValor(v)) p.reglas[k] = v;
  }
  return p;
}

const leerFilas = (a: Alcance) =>
  consultaCon<FilaAviso>(
    `/* q:avisos.lista */ SELECT TOP (100) n.id, n.regla, n.texto, n.creado_en, ${columnasDeTicket()},
            tec.nombre_completo AS tecnico, uc.nombre AS autor, t.creado_en AS ticket_creado, t.solucion, t.resuelto_en,
            l.leida_en, ll.leido_hasta
       ${DE_AVISOS()}
       LEFT JOIN ${T.tecnico} tec ON tec.id = t.tecnico_id
       LEFT JOIN ${T.usuario_cliente} uc ON uc.id = t.creado_por_cliente
       LEFT JOIN ${T.notificacion_leida} l ON l.usuario_cliente_id = @cuenta AND l.notificacion_id = n.id
       LEFT JOIN ${T.notificacion_lectura} ll ON ll.usuario_cliente_id = @cuenta
      WHERE ${dentroDelAlcance(a)} AND n.creado_en >= DATEADD(DAY, -${DIAS}, SYSDATETIME())
      ORDER BY n.creado_en DESC, n.id DESC`,
    params(a),
  );

/** «Mis cambios»: ticket_evento de la propia cuenta (los comentarios van aparte). */
const leerEventosPropios = (a: Alcance) =>
  consultaCon<FilaPropia>(
    `/* q:avisos.propios */ SELECT TOP (50) ev.id, ev.tipo AS tipo_evento, ev.titulo, ev.creado_en, ${columnasDeTicket()}
       FROM ${T.ticket_evento} ev
       JOIN ${T.ticket} t ON t.id = ev.ticket_id AND t.activo = 1
       JOIN ${T.sucursal} s ON s.id = t.sucursal_id
      WHERE s.cliente_id = @cliente ${filtroTiendas(a)} AND ev.usuario_cliente_id = @cuenta
        AND ev.tipo IN ('crea', 'est', 'cierre') AND ev.creado_en >= DATEADD(DAY, -${DIAS}, SYSDATETIME())
      ORDER BY ev.id DESC`,
    params(a),
  );

/** Comentarios recientes SIN notas internas (v_ticket_comentario_cliente): citas de los avisos y comentarios propios. */
const leerComentarios = (a: Alcance) =>
  consultaCon<FilaComentarioAviso>(
    `/* q:avisos.comentarios */ SELECT TOP (300) c.id, c.origen, c.autor_nombre, c.texto, c.creado_en, tc.autor_cliente_id AS autor_id, ${columnasDeTicket()}
       FROM ${T.v_ticket_comentario_cliente} c
       JOIN ${T.ticket_comentario} tc ON tc.id = c.id AND tc.ticket_id = c.ticket_id
       JOIN ${T.ticket} t ON t.id = c.ticket_id AND t.activo = 1
       JOIN ${T.sucursal} s ON s.id = t.sucursal_id
      WHERE c.cliente_id = @cliente AND s.cliente_id = @cliente ${filtroTiendas(a)}
        AND c.creado_en >= DATEADD(DAY, -${DIAS + 1}, SYSDATETIME())
      ORDER BY c.creado_en DESC, c.id DESC`,
    params(a),
  );

export async function leerVistaAvisos(a: Alcance): Promise<VistaAvisos> {
  if (!(await hayAvisos())) return { disponible: false, ahora: ahoraSantiago(), lista: [], prefs: recomendadas(), hasta: 0 };
  const [reloj, prefs, filas, eventos, comentarios] = await Promise.all([
    consultaCon<{ ahora: Date }>(`/* q:ahora */ SELECT SYSDATETIME() AS ahora`),
    leerPreferencias(a),
    leerFilas(a),
    leerEventosPropios(a),
    leerComentarios(a),
  ]);
  return {
    disponible: true,
    ahora: reloj[0] ? new Date(reloj[0].ahora).getTime() : ahoraSantiago(),
    lista: armarAvisos(filas, eventos, comentarios, a.cuentaId),
    prefs,
    hasta: filas.reduce((m, f) => Math.max(m, num(f.id)), 0),
  };
}

// ── Avisos de plazo ─────────────────────────────────────────────────────────
// Nadie «hace» que un ticket esté por vencer o venza: se generan al leer los avisos.
// Uno por ticket y regla (lo garantiza además el índice único uq_notificacion_plazo).
// El aviso de cierre a las 72 h lo escribe quien cierra (lib/dmc/servidor/mesa-cierre.ts).

type ReglaPlazo = "riesgo" | "sla";

const PLAZOS: { regla: ReglaPlazo; horas: number; antes: string; despues: string }[] = [
  { regla: "riesgo", horas: SLA_H * 0.75, antes: "", despues: ` está por vencer: quedan ${SLA_H * 0.25}h de plazo` },
  { regla: "sla", horas: SLA_H, antes: "El sistema: ", despues: ` venció el plazo de ${SLA_H} h` },
];

/** Tickets de la cuenta que cruzaron el plazo hace poco y todavía no tienen su aviso. */
function sinAviso(a: Alcance, p: (typeof PLAZOS)[number]): string {
  return `FROM ${T.ticket} t JOIN ${T.sucursal} s ON s.id = t.sucursal_id
    WHERE s.cliente_id = @cliente ${filtroTiendas(a)} AND t.activo = 1
      AND t.estado_codigo NOT IN ('RESUELTO', 'CERRADO') AND t.resuelto_en IS NULL
      AND t.creado_en <= DATEADD(HOUR, -@h_${p.regla}, SYSDATETIME())
      AND t.creado_en > DATEADD(HOUR, -@v_${p.regla}, SYSDATETIME())
      AND NOT EXISTS (SELECT 1 FROM ${T.notificacion} x WHERE x.ticket_id = t.id AND x.regla = '${p.regla}')`;
}

const horasDe = (p: (typeof PLAZOS)[number]): Parametro[] => [
  [`h_${p.regla}`, sql.Int, p.horas],
  [`v_${p.regla}`, sql.Int, p.horas + VENTANA_PLAZO_H],
];

/** Clave duplicada: otra pestaña o cuenta insertó lo mismo en el mismo instante. */
const esDuplicado = (err: unknown) => {
  const n = (err as { number?: unknown } | null)?.number;
  return n === 2601 || n === 2627;
};

export async function generarPlazos(a: Alcance): Promise<void> {
  if (!(await hayAvisos())) return;
  // Primero se pregunta (lectura barata): casi siempre no hay nada que escribir.
  const faltan = await consultaCon<{ regla: ReglaPlazo; n: number | string }>(
    `/* q:avisos.plazo.pendientes */ ${PLAZOS.map((p) => `SELECT '${p.regla}' AS regla, COUNT(*) AS n ${sinAviso(a, p)}`).join(" UNION ALL ")}`,
    [...params(a), ...PLAZOS.flatMap(horasDe)],
  );
  for (const p of PLAZOS) {
    if (!(num(faltan.find((f) => f.regla === p.regla)?.n ?? 0) > 0)) continue;
    try {
      await ejecutor().transaccion(async (tx) => {
        await tx.consultar(
          `/* q:avisos.plazo.${p.regla} */ INSERT INTO ${T.notificacion} (cliente_id, usuario_cliente_id, ticket_id, tipo, regla, texto, creado_en)
           SELECT s.cliente_id, NULL, t.id, 'sistema', '${p.regla}', CONCAT(@antes, t.folio, @despues), DATEADD(HOUR, @h_${p.regla}, t.creado_en)
           ${sinAviso(a, p)}`,
          [...params(a), ...horasDe(p), ["antes", sql.NVarChar(80), p.antes], ["despues", sql.NVarChar(80), p.despues]],
        );
      });
    } catch (err) {
      if (!esDuplicado(err)) throw err;
    }
  }
}

/** Lo que pide la pantalla: pone al día los plazos y devuelve la campanita. */
export async function ponerAlDia(a: Alcance): Promise<VistaAvisos> {
  try {
    await generarPlazos(a);
  } catch (err) {
    if (esBaseNoDisponible(err)) throw err;
    // Que falle un aviso de plazo no deja sin campanita: se muestran los que hay.
    log.error("avisos.plazos", { err });
  }
  return leerVistaAvisos(a);
}

// ── Escrituras sobre la propia cuenta ───────────────────────────────────────

async function exigirTablas() {
  if (!(await hayAvisos())) throw new AvisosNoDisponibles();
}

/** Marca un aviso. Si no está en el alcance de la cuenta no inserta nada. */
export async function marcarLeidoEnBd(a: Alcance, aviso: number): Promise<void> {
  await exigirTablas();
  try {
    await ejecutor().transaccion(async (tx) => {
      await tx.consultar(
        `/* q:avisos.leer.uno */ INSERT INTO ${T.notificacion_leida} (usuario_cliente_id, notificacion_id)
         SELECT @cuenta, n.id
         ${DE_AVISOS()}
         WHERE n.id = @aviso AND ${dentroDelAlcance(a)}
           AND NOT EXISTS (SELECT 1 FROM ${T.notificacion_leida} l WITH (UPDLOCK, HOLDLOCK)
                            WHERE l.usuario_cliente_id = @cuenta AND l.notificacion_id = n.id)`,
        [...params(a), ["aviso", sql.BigInt, aviso]],
      );
    });
  } catch (err) {
    if (!esDuplicado(err)) throw err;
  }
}

/** «Marcar todo como leído»: hasta el último aviso que la pantalla alcanzó a ver; nunca retrocede. */
export async function marcarTodoEnBd(a: Alcance, hasta: number): Promise<void> {
  await exigirTablas();
  await ejecutor().transaccion(async (tx) => {
    await tx.consultar(
      `/* q:avisos.leer.todo */ DECLARE @v bigint = (SELECT MAX(n.id) ${DE_AVISOS()} WHERE ${dentroDelAlcance(a)} AND n.id <= @hasta);
       IF @v IS NOT NULL
       BEGIN
         UPDATE ll SET leido_hasta = IIF(ll.leido_hasta < @v, @v, ll.leido_hasta), actualizado_en = SYSDATETIME()
           FROM ${T.notificacion_lectura} ll WITH (UPDLOCK, HOLDLOCK) WHERE ll.usuario_cliente_id = @cuenta;
         IF @@ROWCOUNT = 0
           INSERT INTO ${T.notificacion_lectura} (usuario_cliente_id, leido_hasta)
           SELECT u.id, @v FROM ${T.usuario_cliente} u WHERE u.id = @cuenta AND u.cliente_id = @cliente;
       END`,
      [...params(a), ["hasta", sql.BigInt, hasta]],
    );
  });
}

export async function guardarPreferenciasEnBd(a: Alcance, p: Preferencias): Promise<void> {
  await exigirTablas();
  const columnas = ["propios", "sonido", ...REGLAS].map((c) => `[${c}]`);
  const valores = ["propios", "sonido", ...REGLAS].map((c) => `@p_${c}`);
  await ejecutor().transaccion(async (tx) => {
    await tx.consultar(
      `/* q:avisos.prefs.guardar */ UPDATE p SET ${columnas.map((c, i) => `${c} = ${valores[i]}`).join(", ")}, actualizado_en = SYSDATETIME()
         FROM ${T.notificacion_preferencia} p WITH (UPDLOCK, HOLDLOCK)
         JOIN ${T.usuario_cliente} u ON u.id = p.usuario_cliente_id
        WHERE p.usuario_cliente_id = @cuenta AND u.cliente_id = @cliente;
       IF @@ROWCOUNT = 0
         INSERT INTO ${T.notificacion_preferencia} (usuario_cliente_id, ${columnas.join(", ")})
         SELECT u.id, ${valores.join(", ")} FROM ${T.usuario_cliente} u WHERE u.id = @cuenta AND u.cliente_id = @cliente`,
      [
        ...params(a),
        ["p_propios", sql.Bit, p.propios],
        ["p_sonido", sql.Bit, p.sonido],
        ...REGLAS.map((k) => [`p_${k}`, sql.VarChar(7), p.reglas[k]] as Parametro),
      ],
    );
  });
}
