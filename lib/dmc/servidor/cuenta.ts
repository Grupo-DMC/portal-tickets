import "server-only";
import bcrypt from "bcryptjs";
import { ejecutor, type ContextoTransaccion, type Parametro } from "@/lib/db/ejecutor";
import { PORTAL as P, T } from "@/lib/db/esquema";
import { F_TS, consultaCon, num, sql } from "@/lib/data/sql";
import { verificarPassword } from "@/lib/password";

// «Mi cuenta» del portal del cliente. Las cuentas son LAS MISMAS de sys_clientes
// (seguridad.usuario_cliente + portal.cuenta): lo que se cambia aquí cambia en los
// dos portales. Solo se escriben las columnas que sys_clientes permite a la cuenta
// SQL de la app (sus migraciones 003, 005, 007 y 012):
//   seguridad.usuario_cliente       nombre, email, password_hash, debe_cambiar_password, sesion_version
//   portal.cuenta                   telefono
//   portal.sesion                   revocada_en
//   seguridad.usuario_cliente_foto  INSERT, UPDATE y DELETE
//
// El titular sale SIEMPRE de la sesión; toda sentencia queda acotada a su cuenta y
// a su empresa (@cliente, que además activa la seguridad por fila).

/** La cuenta de la sesión. Nunca se arma con datos de un formulario ni de la URL. */
export interface Titular {
  /** seguridad.usuario_cliente.id */
  cuentaId: number;
  clienteId: number;
}

/** Costo de bcrypt de sys_clientes al guardar una contraseña. */
export const COSTO_BCRYPT = 12;

export class CuentaNoDisponible extends Error {}
/** La versión de sesión cambió mientras tanto: la cookie de quien pide ya no vale. */
export class SesionCambiada extends Error {}
export class ClaveActualIncorrecta extends Error {}
export class CorreoEnUso extends Error {}

const propios = (t: Titular): Parametro[] => [
  ["cuenta", sql.BigInt, t.cuentaId],
  ["cliente", sql.BigInt, t.clienteId],
];

// ── Lecturas ────────────────────────────────────────────────────────────────

/** Lo que muestra la tarjeta y no viaja en la sesión. */
export async function leerFicha(t: Titular): Promise<{ ultimoAcceso: string | null; creada: string | null }> {
  const [f] = await consultaCon<{ ultimo_acceso: string | null; creada: string | null }>(
    `/* q:cuenta.ficha */ SELECT ${F_TS("u.ultimo_acceso_en")} AS ultimo_acceso, ${F_TS("u.creado_en")} AS creada
       FROM ${T.usuario_cliente} u WHERE u.id = @cuenta AND u.cliente_id = @cliente`,
    propios(t),
  );
  return { ultimoAcceso: f?.ultimo_acceso ?? null, creada: f?.creada ?? null };
}

const DE_LA_FOTO = () =>
  `FROM ${T.usuario_cliente_foto} f JOIN ${T.usuario_cliente} u ON u.id = f.usuario_cliente_id
      WHERE f.usuario_cliente_id = @cuenta AND u.cliente_id = @cliente`;

/** Marca que cambia cada vez que cambia la foto, o null si la cuenta no tiene. */
export async function versionDeFoto(t: Titular): Promise<string | null> {
  const [f] = await consultaCon<{ marca: string; bytes: number | string }>(
    `/* q:cuenta.foto.version */ SELECT ${F_TS("f.actualizado_en")} AS marca, DATALENGTH(f.contenido) AS bytes ${DE_LA_FOTO()}`,
    propios(t),
  );
  return f ? `${f.marca.replace(/\D/g, "")}-${num(f.bytes)}` : null;
}

export async function leerFoto(t: Titular): Promise<{ mime: string; contenido: Buffer } | null> {
  const [f] = await consultaCon<{ mime: string; contenido: Buffer }>(
    `/* q:cuenta.foto.leer */ SELECT f.mime, f.contenido ${DE_LA_FOTO()}`,
    propios(t),
  );
  return f ?? null;
}

// ── Escrituras ──────────────────────────────────────────────────────────────

/** Toma la fila de la propia cuenta; si no existe en su empresa o está inactiva, no se escribe nada. */
async function bloquear(tx: ContextoTransaccion, t: Titular): Promise<{ email: string }> {
  const [f] = await tx.consultar<{ email: string; activo: boolean }>(
    `/* q:cuenta.bloquear */ SELECT u.email, u.activo FROM ${T.usuario_cliente} u WITH (UPDLOCK)
      WHERE u.id = @cuenta AND u.cliente_id = @cliente`,
    propios(t),
  );
  if (!f || !f.activo) throw new CuentaNoDisponible();
  return f;
}

/** 2601/2627: choca con un índice único. */
function esDuplicado(err: unknown): boolean {
  const e = err as { number?: number; precedingErrors?: { number?: number }[] };
  return [e?.number, ...(e?.precedingErrors ?? []).map((x) => x.number)].some((n) => n === 2601 || n === 2627);
}

/**
 * Nombre, correo y teléfono (9 dígitos o ""). El correo es único entre las cuentas
 * de cliente y las del equipo DMC:
 *   * seguridad.usuario (equipo) no tiene seguridad por fila: se cuenta aquí;
 *   * las cuentas de OTRAS empresas no se pueden ni se deben leer: de eso responde
 *     la restricción UNIQUE de la base (uq_usuario_cliente_email), cuyo error se traduce.
 */
export async function guardarDatos(t: Titular, d: { nombre: string; correo: string; telefono: string }): Promise<void> {
  await ejecutor().transaccion(async (tx) => {
    const actual = await bloquear(tx, t);
    if (d.correo.toLowerCase() !== actual.email.toLowerCase()) {
      const [equipo] = await tx.consultar<{ n: number }>(
        `/* q:cuenta.correo.equipo */ SELECT COUNT(*) AS n FROM ${T.usuario} s WHERE s.email = @email`,
        [["email", sql.NVarChar(160), d.correo]],
      );
      if (num(equipo?.n ?? 0) > 0) throw new CorreoEnUso();
    }
    try {
      await tx.consultar(
        `/* q:cuenta.datos */ UPDATE ${T.usuario_cliente} SET nombre = @nombre, email = @email
          WHERE id = @cuenta AND cliente_id = @cliente`,
        [...propios(t), ["nombre", sql.NVarChar(120), d.nombre], ["email", sql.NVarChar(160), d.correo]],
      );
    } catch (err) {
      if (esDuplicado(err)) throw new CorreoEnUso();
      throw err;
    }
    // sys_clientes guarda el teléfono como +56 y los 9 dígitos (CHECK ck_portal_cuenta_tel).
    await tx.consultar(
      `/* q:cuenta.telefono */ UPDATE ${P.cuenta} SET telefono = @telefono
        WHERE cuenta_id = @cuenta AND cliente_id = @cliente`,
      [...propios(t), ["telefono", sql.VarChar(12), d.telefono ? `+56${d.telefono}` : null]],
    );
  });
}

async function revocarSesionesDelPortal(tx: ContextoTransaccion, t: Titular): Promise<void> {
  await tx.consultar(
    `/* q:cuenta.sesiones.revocar */ UPDATE ${P.sesion} SET revocada_en = SYSDATETIME()
      WHERE cuenta_tipo = 'C' AND cuenta_id = @cuenta AND cliente_id = @cliente AND revocada_en IS NULL`,
    propios(t),
  );
}

/**
 * Cambia la contraseña de quien tiene la sesión `version`, sube sesion_version (mueren
 * las cookies de este portal) y revoca las sesiones de sys_clientes. Devuelve la
 * versión nueva, con la que hay que volver a firmar la cookie propia.
 */
export async function cambiarClave(t: Titular, version: number, actual: string, nueva: string): Promise<number> {
  const [f] = await consultaCon<{ password_hash: string; sesion_version: number | string; activo: boolean }>(
    `/* q:cuenta.clave */ SELECT u.password_hash, u.sesion_version, u.activo FROM ${T.usuario_cliente} u
      WHERE u.id = @cuenta AND u.cliente_id = @cliente`,
    propios(t),
  );
  if (!f || !f.activo) throw new CuentaNoDisponible();
  if (num(f.sesion_version) !== version) throw new SesionCambiada();
  if (!(await verificarPassword(actual, f.password_hash))) throw new ClaveActualIncorrecta();
  // El hash se calcula fuera de la transacción: tarda y no hay que retener la fila.
  const hash = await bcrypt.hash(nueva, COSTO_BCRYPT);
  await ejecutor().transaccion(async (tx) => {
    const [r] = await tx.consultar<{ n: number }>(
      `/* q:cuenta.clave.guardar */ UPDATE ${T.usuario_cliente}
          SET password_hash = @hash, debe_cambiar_password = 0, sesion_version = sesion_version + 1
        WHERE id = @cuenta AND cliente_id = @cliente AND sesion_version = @version AND activo = 1;
       SELECT @@ROWCOUNT AS n`,
      [...propios(t), ["hash", sql.NVarChar(200), hash], ["version", sql.Int, version]],
    );
    if (num(r?.n ?? 0) !== 1) throw new SesionCambiada();
    await revocarSesionesDelPortal(tx, t);
  });
  return version + 1;
}

/** «Cerrar en los demás equipos»: igual que arriba, sin tocar la contraseña. */
export async function cerrarOtrasSesiones(t: Titular, version: number): Promise<number> {
  await ejecutor().transaccion(async (tx) => {
    const [r] = await tx.consultar<{ n: number }>(
      `/* q:cuenta.sesiones.subir */ UPDATE ${T.usuario_cliente} SET sesion_version = sesion_version + 1
        WHERE id = @cuenta AND cliente_id = @cliente AND sesion_version = @version AND activo = 1;
       SELECT @@ROWCOUNT AS n`,
      [...propios(t), ["version", sql.Int, version]],
    );
    if (num(r?.n ?? 0) !== 1) throw new SesionCambiada();
    await revocarSesionesDelPortal(tx, t);
  });
  return version + 1;
}

/** Guarda el JPEG ya validado. cliente_id lo completa el trigger de la tabla (migración 010 de sys_clientes). */
export async function guardarFoto(t: Titular, jpeg: Buffer): Promise<void> {
  await ejecutor().transaccion(async (tx) => {
    await bloquear(tx, t);
    await tx.consultar(
      `/* q:cuenta.foto.guardar */ UPDATE ${T.usuario_cliente_foto} WITH (UPDLOCK, HOLDLOCK)
          SET mime = 'image/jpeg', contenido = @contenido, actualizado_en = SYSDATETIME()
        WHERE usuario_cliente_id = @cuenta;
       IF @@ROWCOUNT = 0
         INSERT INTO ${T.usuario_cliente_foto} (usuario_cliente_id, mime, contenido)
         SELECT u.id, 'image/jpeg', @contenido FROM ${T.usuario_cliente} u WHERE u.id = @cuenta AND u.cliente_id = @cliente`,
      [...propios(t), ["contenido", sql.VarBinary(sql.MAX), jpeg]],
    );
  });
}

export async function quitarFoto(t: Titular): Promise<void> {
  await ejecutor().transaccion(async (tx) => {
    await bloquear(tx, t);
    // Texto exacto: es el único DELETE que admiten los guardias (lib/db/guardias.ts).
    await tx.consultar(
      `/* q:cuenta.foto.quitar */ DELETE FROM ${T.usuario_cliente_foto} WHERE usuario_cliente_id = @cuenta`,
      propios(t),
    );
  });
}
