import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { repo } from "@/lib/data";
import { CUENTA_DEMO } from "@/lib/data/mock/cuenta";
import { fuenteDatos } from "@/lib/env";
import { log } from "@/lib/log";
import { gastarTiempoDeVerificacion, verificarPassword } from "@/lib/password";
import { permisosDeRoles, tiene } from "@/lib/permisos";
import { COOKIE_SESION, firmarToken, opcionesCookie, verificarToken } from "@/lib/session";
import type { Usuario } from "@/lib/types";

export interface Sesion {
  usuario: Usuario;
  /** Lo que puede hacer: "<módulo>.<acción>". Ver lib/permisos.ts. */
  permisos: string[];
  /** Con «Recordarme»; se conserva al renovar el token. */
  recordar: boolean;
}

/**
 * La IP de quien hace la petición. En Vercel x-forwarded-for la pone la propia
 * plataforma (descarta la que mande el cliente) y su primer valor es el origen.
 */
export async function ipDeLaPeticion(): Promise<string | null> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim();
  return ip ? ip.slice(0, 45) : null;
}

// ── Freno de intentos ───────────────────────────────────────────────────────
// En memoria, por instancia. sys_tecnicos lo guarda en seguridad.intento_login,
// pero el portal no escribe en la base (solo lectura), así que acá es
// best-effort: en serverless cada instancia lleva su cuenta. No sustituye al
// freno de la base cuando se habilite la escritura.

export const MAX_INTENTOS = 3;
const VENTANA_MS = 15 * 60 * 1000;
const intentos = new Map<string, { n: number; hasta: number }>();

const claveIntento = (correo: string) => correo.slice(0, 160);

function intentosUsados(correo: string): number {
  const e = intentos.get(claveIntento(correo));
  if (!e) return 0;
  if (e.hasta <= Date.now()) {
    intentos.delete(claveIntento(correo));
    return 0;
  }
  return e.n;
}

function anotarFallo(correo: string): void {
  const k = claveIntento(correo);
  const e = intentos.get(k);
  if (e && e.hasta > Date.now()) e.n += 1;
  else intentos.set(k, { n: 1, hasta: Date.now() + VENTANA_MS });
  // Acotado: nunca crece sin límite aunque alguien pruebe miles de correos.
  if (intentos.size > 5000) intentos.delete(intentos.keys().next().value as string);
}

/** Solo para tests. */
export function reiniciarIntentos(): void {
  intentos.clear();
}

export type ResultadoAutenticacion =
  | { ok: true; usuario: Usuario; sesionVersion: number }
  /** `bloqueado`: demasiados intentos; no se miró la contraseña. */
  | { ok: false; bloqueado: boolean; restantes: number };

/**
 * Valida credenciales. Ante cualquier fallo —correo desconocido, contraseña
 * mala, cuenta inactiva— responde lo mismo sin distinguir cuál: quien intenta
 * entrar no tiene por qué saber qué correos existen. Se gasta el tiempo de un
 * bcrypt aunque el correo no exista, para que tampoco lo delate la demora.
 */
export async function autenticar(correo: string, password: string): Promise<ResultadoAutenticacion> {
  const normalizado = correo.trim().toLowerCase();

  if (intentosUsados(normalizado) >= MAX_INTENTOS) {
    await gastarTiempoDeVerificacion();
    return { ok: false, bloqueado: true, restantes: 0 };
  }

  const credencial = await (await repo()).credencialPorCorreo(normalizado);
  let valido = false;
  if (!credencial) {
    await gastarTiempoDeVerificacion();
  } else {
    valido = await verificarPassword(password, credencial.passwordHash);
    // El chequeo de "activo" va después de verificar la contraseña, para que una
    // cuenta desactivada no se delate respondiendo más rápido que una activa.
    if (!credencial.usuario.activo) valido = false;
  }

  if (!credencial || !valido) {
    anotarFallo(normalizado);
    return { ok: false, bloqueado: false, restantes: Math.max(0, MAX_INTENTOS - intentosUsados(normalizado)) };
  }
  intentos.delete(claveIntento(normalizado));
  return { ok: true, usuario: credencial.usuario, sesionVersion: credencial.sesionVersion };
}

/** Firma la cookie de sesión. */
export async function crearSesion(usuarioId: number, sesionVersion: number, recordar: boolean): Promise<void> {
  const store = await cookies();
  store.set(COOKIE_SESION, await firmarToken(usuarioId, sesionVersion, recordar), opcionesCookie(recordar));
}

export async function cerrarSesion(): Promise<void> {
  const store = await cookies();
  // Se sobrescribe con maxAge 0 además de borrar, para que el navegador descarte
  // también la cookie si quedó fijada con otros atributos.
  store.set(COOKIE_SESION, "", { ...opcionesCookie(false), maxAge: 0 });
  store.delete(COOKIE_SESION);
}

/**
 * Sesión del usuario actual. Verifica la firma del token y vuelve a leer al
 * usuario en cada petición: si lo desactivan, o si su versión de sesión cambió,
 * la sesión muere sin esperar a que expire la cookie. Va con `cache` para que
 * el layout, la página y sus consultas compartan una sola lectura por petición.
 */
export const getSesion = cache(async function getSesion(): Promise<Sesion | null> {
  const token = await verificarToken((await cookies()).get(COOKIE_SESION)?.value);
  if (!token) return null;
  try {
    const registro = await (await repo()).usuarioPorId(token.uid);
    if (!registro || !registro.usuario.activo || registro.sesionVersion !== token.sv) return null;
    return { usuario: registro.usuario, permisos: permisosDeRoles(registro.usuario.roles), recordar: token.rec };
  } catch (err) {
    // Base inalcanzable o entorno mal configurado: sin poder confirmar al
    // usuario no hay sesión. El detalle va al log, no a la pantalla.
    log.error("getSesion", { err });
    return null;
  }
});

/** Para páginas y acciones que exigen sesión: sin ella, al login. */
export async function exigirSesion(): Promise<Sesion> {
  const sesion = await getSesion();
  if (!sesion) redirect("/login");
  return sesion;
}

/**
 * Para el panel de administración (/admin): exige sesión Y el permiso indicado.
 * Sin sesión va al login; con sesión pero sin permiso (un cliente) va a su portal.
 *
 * Hay que llamarla en CADA página del panel y no solo en el layout: en una
 * navegación el layout no se vuelve a ejecutar, así que no protege a las páginas.
 */
export async function exigirAdmin(permiso = "admin.ver"): Promise<Sesion> {
  const sesion = await exigirSesion();
  if (!tiene(sesion.permisos, permiso)) redirect(inicioDe(sesion.usuario));
  return sesion;
}

/** Sesión de una cuenta de cliente, con su empresa ya resuelta. */
export interface SesionCliente extends Sesion {
  clienteId: number;
}

/**
 * Para el portal del cliente (/portal): exige una cuenta de cliente que NO sea
 * encargado de tienda. Personal DMC y encargados van a su propio inicio.
 * Como exigirAdmin, se llama en cada página y en cada acción, no solo en el layout.
 */
export async function exigirCliente(): Promise<SesionCliente> {
  const sesion = await exigirSesion();
  const { usuario } = sesion;
  if (usuario.tipo !== "cliente" || usuario.clienteId === null || usuario.roles.includes("CLIENTE_TIENDA")) {
    redirect(inicioDe(usuario));
  }
  return { ...sesion, clienteId: usuario.clienteId };
}

/**
 * Adónde entra cada cuenta: el personal de DMC a la mesa de ayuda, el encargado
 * de tienda al portal del local y el resto de las cuentas de cliente a su portal.
 */
export function inicioDe(usuario: Pick<Usuario, "tipo" | "roles">): string {
  if (usuario.tipo === "dmc") return "/mesa";
  return usuario.roles.includes("CLIENTE_TIENDA") ? "/local" : "/portal";
}

/** La cuenta de demostración, o null si los datos no son de demostración. */
export function cuentaDemo(): { correo: string; nombre: string; clave: string } | null {
  return fuenteDatos() === "mock" ? { correo: CUENTA_DEMO.correo, nombre: CUENTA_DEMO.nombre, clave: CUENTA_DEMO.password } : null;
}
