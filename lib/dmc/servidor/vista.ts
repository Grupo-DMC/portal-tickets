import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { cache } from "react";
import { cookies } from "next/headers";
import { exigirAdmin, getSesion, type Sesion, type SesionCliente } from "@/lib/auth";
import { T } from "@/lib/db/esquema";
import { consultaCon, num } from "@/lib/data/sql";
import { PERMISOS_CLIENTE, tiene } from "@/lib/permisos";
import { secreto } from "@/lib/session";
import type { Usuario } from "@/lib/types";
import type { Alcance } from "../portal";

// «Ver como»: el personal de DMC con permiso de administración entra, SOLO PARA LEER,
// al portal de un cliente (/portal) o al de una de sus tiendas (/local).
//
//   * La vista vive en una cookie propia (dmc_vista), firmada con HMAC-SHA256 y el
//     mismo SESSION_SECRET de la sesión, con un prefijo de dominio distinto: un token
//     de sesión no sirve como vista ni al revés. Dura 2 h.
//   * NO es una credencial: en cada petición se vuelve a exigir la sesión, que el uid
//     de la vista sea el de la sesión y que la sesión tenga admin.ver. Si algo falla,
//     la cookie simplemente se ignora (y el portal se comporta como siempre).
//   * Solo sirve para LEER. Las escrituras (Server Actions y rutas POST) siguen
//     pidiendo la cuenta real con exigirCliente / exigirTienda / datosPortal /
//     datosTienda, que nunca miran esta cookie: un admin con vista no escribe nada.
//   * Las lecturas declaran el cliente de la vista (@cliente) igual que las del
//     portal: RLS entrega solo las filas de ese cliente, no las de todos.

export const COOKIE_VISTA = "dmc_vista";
/** Vigencia de la vista, en segundos (2 h). */
export const VIGENCIA_VISTA = 60 * 60 * 2;
/** El permiso que exige entrar y seguir en una vista. */
export const PERMISO_VISTA = "admin.ver";
/** Lo que se muestra como cargo de quien mira. */
export const CARGO_VISTA = "Vista de administración";

export type ModoVista = "cliente" | "tienda";

export interface CargaVista {
  /** usuario.id de la sesión del admin que entró. */
  uid: number;
  /** clientes.cliente.id que se mira. */
  cli: number;
  modo: ModoVista;
  /** clientes.sucursal.id en modo tienda; null en modo cliente. */
  suc: number | null;
  /** epoch en segundos */
  exp: number;
}

/** Lo que la pantalla muestra de la vista (barra de aviso). null = no hay vista. */
export interface InfoVista {
  modo: ModoVista;
  nombreCliente: string;
  nombreSucursal?: string;
}

const DOMINIO = "dmc_vista.v1.";
const firmaDe = (cuerpo: string) => createHmac("sha256", secreto()).update(DOMINIO + cuerpo).digest();
const idValido = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

/** Firma la vista y devuelve el valor de la cookie. */
export function firmarVista(c: Omit<CargaVista, "exp">, ahora = Date.now()): string {
  const carga: CargaVista = { uid: c.uid, cli: c.cli, modo: c.modo, suc: c.modo === "tienda" ? c.suc : null, exp: Math.floor(ahora / 1000) + VIGENCIA_VISTA };
  const cuerpo = Buffer.from(JSON.stringify(carga), "utf8").toString("base64url");
  return `${cuerpo}.${firmaDe(cuerpo).toString("base64url")}`;
}

/** La carga de la cookie, o null si la firma no cuadra, está mal formada o venció. */
export function verificarVista(token: string | undefined, ahora = Date.now()): CargaVista | null {
  if (!token || token.length > 1024) return null;
  const corte = token.indexOf(".");
  if (corte <= 0) return null;
  const cuerpo = token.slice(0, corte);
  try {
    const esperada = firmaDe(cuerpo);
    const dada = Buffer.from(token.slice(corte + 1), "base64url");
    if (dada.length !== esperada.length || !timingSafeEqual(dada, esperada)) return null;
    const c = JSON.parse(Buffer.from(cuerpo, "base64url").toString("utf8")) as Partial<CargaVista> | null;
    if (typeof c !== "object" || c === null) return null;
    if (!idValido(c.uid) || !idValido(c.cli)) return null;
    if (c.modo !== "cliente" && c.modo !== "tienda") return null;
    if (c.modo === "tienda" ? !idValido(c.suc) : c.suc != null) return null;
    if (typeof c.exp !== "number" || c.exp * 1000 <= ahora) return null;
    return { uid: c.uid, cli: c.cli, modo: c.modo, suc: c.modo === "tienda" ? (c.suc as number) : null, exp: c.exp };
  } catch {
    // base64 o JSON roto, o SESSION_SECRET ausente: no hay vista.
    return null;
  }
}

/** Atributos de la cookie de vista. */
export function opcionesCookieVista() {
  return { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: VIGENCIA_VISTA };
}

export interface VistaValida {
  /** La sesión REAL (del admin). */
  sesion: Sesion;
  carga: CargaVista;
}

/** ¿La vista vale para esta sesión? Personal DMC, el mismo uid y con admin.ver. */
export function validarVista(carga: CargaVista | null, sesion: Sesion | null): VistaValida | null {
  if (!carga || !sesion) return null;
  const u = sesion.usuario;
  if (u.tipo !== "dmc" || u.id !== carga.uid) return null;
  if (!tiene(sesion.permisos, PERMISO_VISTA)) return null;
  return { sesion, carga };
}

/** La vista de esta petición ya validada contra la sesión, o null. Una lectura por petición. */
export const leerVista = cache(async function leerVista(): Promise<VistaValida | null> {
  // Primero la sesión: a una cuenta de cliente (o sin sesión) ni se le mira la cookie.
  const sesion = await getSesion();
  if (!sesion || sesion.usuario.tipo !== "dmc" || !tiene(sesion.permisos, PERMISO_VISTA)) return null;
  return validarVista(verificarVista((await cookies()).get(COOKIE_VISTA)?.value), sesion);
});

/**
 * Para las rutas GET de /api que pinta el portal (buscador, logo): la vista si es válida y
 * del modo pedido; null si no, sin lanzar nunca (esas rutas fallan en silencio).
 */
export async function vistaParaLeer(modo: ModoVista): Promise<VistaValida | null> {
  try {
    const v = await leerVista();
    return v && v.carga.modo === modo ? v : null;
  } catch {
    return null;
  }
}

/**
 * Alcance de lectura de la vista: todas las tiendas del cliente (como CLIENTE_ADMIN) o
 * una sola tienda (como su encargado). Sin cuenta (cuentaId 0): nada se ve como «propio».
 */
export function alcanceVista(v: VistaValida): Alcance {
  const base = { clienteId: v.carga.cli, cuentaId: 0, nombre: v.sesion.usuario.nombre, cargo: CARGO_VISTA };
  return v.carga.modo === "tienda" && v.carga.suc !== null
    ? { ...base, sucursales: [v.carga.suc], sucursalId: v.carga.suc }
    : { ...base, sucursales: null };
}

/** Solo los permisos de ver: «puede crear», exportar con permiso, etc. quedan apagados. */
export const PERMISOS_VISTA: string[] = PERMISOS_CLIENTE.filter((p) => p.endsWith(".ver"));

/**
 * Una sesión «de pantalla» para las páginas del portal en modo vista: el nombre es el
 * del admin, sin correo ni teléfono, sin cuenta (idReal 0) y SOLO con permisos de ver.
 * Nunca sirve para escribir: las escrituras no la reciben, leen la sesión real.
 */
export function sesionVista(v: VistaValida): SesionCliente & { asignadas: number[] } {
  const u = v.sesion.usuario;
  const tienda = v.carga.modo === "tienda" && v.carga.suc !== null;
  const asignadas = tienda ? [v.carga.suc as number] : [];
  const usuario: Usuario = {
    ...u,
    id: 0, idReal: 0, cargo: CARGO_VISTA, rol: "Solo lectura", correo: "", tel: "",
    roles: [tienda ? "CLIENTE_TIENDA" : "CLIENTE_ADMIN"], tipo: "cliente", clienteId: v.carga.cli, sucursales: asignadas,
  };
  return { usuario, permisos: PERMISOS_VISTA, recordar: false, clienteId: v.carga.cli, asignadas };
}

export interface SucursalVista { id: number; nombre: string }

/** Las tiendas activas de cada cliente (por id de cliente), para elegir «Ver como tienda» en la mesa. */
export async function sucursalesParaVista(): Promise<Record<string, SucursalVista[]>> {
  await exigirAdmin(PERMISO_VISTA);
  const f = await consultaCon<{ id: string | number; cliente_id: string | number; nombre: string }>(
    `/* q:vista.sucursales */ SELECT s.id, s.cliente_id, s.nombre FROM ${T.sucursal} s WHERE s.activo = 1 ORDER BY s.nombre, s.id`,
    [],
    { admin: true },
  );
  const r: Record<string, SucursalVista[]> = {};
  for (const x of f) (r[String(num(x.cliente_id))] ??= []).push({ id: num(x.id), nombre: x.nombre });
  return r;
}
