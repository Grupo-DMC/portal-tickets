"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { crearSesion, exigirCliente, type SesionCliente } from "@/lib/auth";
import { MENSAJE_BASE_NO_RESPONDE, esBaseNoDisponible, resumenDeError } from "@/lib/db/errores";
import { CLAVE_MAX_BYTES, CORREO_REPETIDO, FOTO_MAX_BYTES, claveDemasiadoLarga, esFotoValida, reglasClave, validarDatos } from "@/lib/dmc/cuenta";
import {
  ClaveActualIncorrecta, CorreoEnUso, CuentaNoDisponible, SesionCambiada,
  cambiarClave, cerrarOtrasSesiones, guardarDatos, guardarFoto, quitarFoto, type Titular,
} from "@/lib/dmc/servidor/cuenta";
import { devolverIntento, olvidarIntentos, tomarIntento } from "@/lib/dmc/servidor/cuenta-freno";
import { log } from "@/lib/log";
import { COOKIE_SESION, verificarToken } from "@/lib/session";
import { entradaLogin } from "@/lib/validacion/auth";

// Acciones de «Mi cuenta». Cada una exige una cuenta de cliente (exigirCliente) y
// actúa SOLO sobre ella: ningún id llega desde el navegador. Una Server Action es un
// endpoint HTTP, así que todo lo recibido se revisa. Las contraseñas nunca van al log.

export type CampoCuenta = "nombre" | "correo" | "telefono" | "actual" | "nueva" | "foto";
export type ResultadoCuenta =
  | { ok: true; aviso: string }
  | { ok: false; aviso: string; errores?: Partial<Record<CampoCuenta, string>> };

const REVISA = "Revisa los datos marcados.";
const BLOQUEADA = "Demasiados intentos con la contraseña actual. Espera 15 minutos y vuelve a probar.";
const ACTUAL_MALA = "La contraseña actual no es correcta.";

const titularDe = (s: SesionCliente): Titular => ({ cuentaId: s.usuario.idReal, clienteId: s.clienteId });
const texto = (v: unknown) => (typeof v === "string" ? v : "");
const conError = (campo: CampoCuenta, mensaje: string): ResultadoCuenta => ({ ok: false, aviso: mensaje, errores: { [campo]: mensaje } });

function fallo(accion: string, s: SesionCliente, err: unknown): ResultadoCuenta {
  if (err instanceof SesionCambiada || err instanceof CuentaNoDisponible) {
    return { ok: false, aviso: "Tu sesión cambió. Vuelve a ingresar e inténtalo otra vez." };
  }
  if (esBaseNoDisponible(err)) return { ok: false, aviso: MENSAJE_BASE_NO_RESPONDE };
  // Solo el resumen del driver: sin parámetros ni texto SQL.
  log.error(accion, { usuarioId: s.usuario.idReal, motivo: resumenDeError(err) });
  return { ok: false, aviso: "No se pudo guardar. Intenta de nuevo en unos segundos." };
}

/** La versión de sesión de la cookie con la que llega la petición. */
async function versionDeLaCookie(): Promise<number> {
  const token = await verificarToken((await cookies()).get(COOKIE_SESION)?.value);
  if (!token) redirect("/login");
  return token.sv;
}

const refrescar = () => revalidatePath("/portal", "layout");

export async function guardarDatosAction(entrada: { nombre: string; correo: string; telefono: string }): Promise<ResultadoCuenta> {
  const s = await exigirCliente();
  const e: Record<string, unknown> = typeof entrada === "object" && entrada !== null ? entrada : {};
  const { datos, errores } = validarDatos({ nombre: texto(e.nombre), correo: texto(e.correo), telefono: texto(e.telefono) });
  const cambiaCorreo = datos.correo !== s.usuario.correo.trim().toLowerCase();
  if (!cambiaCorreo) {
    // Sin cambio se conserva el guardado tal cual, aunque venga de antes de estas reglas.
    delete errores.correo;
    datos.correo = s.usuario.correo;
  } else if (!errores.correo && !entradaLogin.shape.mail.safeParse(datos.correo).success) {
    // El correo nuevo tiene que servir para entrar: la misma regla del login.
    errores.correo = "Revisa el correo.";
  }
  if (Object.keys(errores).length) return { ok: false, aviso: REVISA, errores };
  try {
    await guardarDatos(titularDe(s), datos);
  } catch (err) {
    if (err instanceof CorreoEnUso) return conError("correo", CORREO_REPETIDO);
    return fallo("cuenta.datos", s, err);
  }
  refrescar();
  return { ok: true, aviso: cambiaCorreo ? "Datos guardados. Desde ahora entras con el correo nuevo." : "Datos guardados" };
}

export async function cambiarClaveAction(entrada: { actual: string; nueva: string; repetida: string }): Promise<ResultadoCuenta> {
  const s = await exigirCliente();
  const e: Record<string, unknown> = typeof entrada === "object" && entrada !== null ? entrada : {};
  const actual = texto(e.actual), nueva = texto(e.nueva), repetida = texto(e.repetida);
  if (!actual) return conError("actual", "Escribe tu contraseña actual.");
  if (claveDemasiadoLarga(nueva)) return conError("nueva", `La contraseña nueva es demasiado larga (máximo ${CLAVE_MAX_BYTES} caracteres; las tildes y la ñ cuentan doble).`);
  const falta = reglasClave(actual, nueva, repetida, s.usuario.correo).find((r) => !r.ok);
  if (falta) return conError("nueva", `La contraseña nueva no cumple la regla: ${falta.texto.toLowerCase()}.`);
  // Los dos logins admiten hasta 128: más larga no puede ser la actual.
  if (actual.length > 128) return conError("actual", ACTUAL_MALA);

  const version = await versionDeLaCookie();
  const t = titularDe(s);
  if (!tomarIntento(t.cuentaId)) return conError("actual", BLOQUEADA);
  let nuevaVersion: number;
  try {
    nuevaVersion = await cambiarClave(t, version, actual, nueva);
  } catch (err) {
    if (err instanceof ClaveActualIncorrecta) return conError("actual", ACTUAL_MALA);
    devolverIntento(t.cuentaId);
    return fallo("cuenta.clave", s, err);
  }
  olvidarIntentos(t.cuentaId);
  // La versión subió: se vuelve a firmar la cookie propia para que quien cambia no quede fuera.
  await crearSesion(s.usuario.id, nuevaVersion, s.recordar);
  refrescar();
  return { ok: true, aviso: "Contraseña cambiada. Cerramos tus sesiones en los demás equipos." };
}

export async function cerrarOtrasSesionesAction(): Promise<ResultadoCuenta> {
  const s = await exigirCliente();
  const version = await versionDeLaCookie();
  let nuevaVersion: number;
  try {
    nuevaVersion = await cerrarOtrasSesiones(titularDe(s), version);
  } catch (err) {
    return fallo("cuenta.sesiones", s, err);
  }
  await crearSesion(s.usuario.id, nuevaVersion, s.recordar);
  refrescar();
  return { ok: true, aviso: "Cerramos tus sesiones en los demás equipos." };
}

export async function subirFotoAction(formulario: FormData): Promise<ResultadoCuenta> {
  const s = await exigirCliente();
  const archivo = formulario instanceof FormData ? formulario.get("foto") : null;
  if (!(archivo instanceof Blob)) return conError("foto", "Elige una imagen.");
  if (archivo.size > FOTO_MAX_BYTES) return conError("foto", "La imagen pesa demasiado.");
  const bytes = Buffer.from(await archivo.arrayBuffer());
  // Se mira el contenido, no el nombre ni el tipo que diga el navegador.
  if (!esFotoValida(bytes)) return conError("foto", "No se pudo leer la imagen. Usa una JPG, PNG o WebP.");
  try {
    await guardarFoto(titularDe(s), bytes);
  } catch (err) {
    return fallo("cuenta.foto", s, err);
  }
  refrescar();
  return { ok: true, aviso: "Foto actualizada" };
}

export async function quitarFotoAction(): Promise<ResultadoCuenta> {
  const s = await exigirCliente();
  try {
    await quitarFoto(titularDe(s));
  } catch (err) {
    return fallo("cuenta.foto.quitar", s, err);
  }
  refrescar();
  return { ok: true, aviso: "Foto quitada" };
}
