import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { exigirSesion, inicioDe, type Sesion } from "@/lib/auth";
import { T } from "@/lib/db/esquema";
import { consultaCon, num } from "@/lib/data/sql";
import { getSucursalElegida } from "@/lib/sucursal";
import type { Alcance, DatosCliente } from "../portal";
import type { MensajeSoporte } from "../local";
import { datosDe } from "./datos";
import { filtroTiendas, params } from "./db";
import { contarSinLeer, hayChat, leerMensajes } from "./soporte";
import { alcanceVista, leerVista, sesionVista, type InfoVista } from "./vista";

// Puerta única a los datos del portal de tienda (/local), solo para cuentas
// CLIENTE_TIENDA.
//
//   * Cualquier otra cuenta que llegue aquí va a SU portal (exigirTienda).
//   * La tienda sale del alcance de la cuenta en sys_clientes: ve solo las suyas. Con
//     más de una, la elegida se guarda en una cookie, pero se VUELVE A VALIDAR en
//     cada petición contra la lista que acaba de leer de la base.
//   * Todo se lee con el cliente_id de la sesión Y la tienda elegida. Que un
//     encargado vea solo su tienda lo decide el servidor, no la pantalla.

export interface SesionTienda extends Sesion {
  clienteId: number;
  /** Tiendas asignadas a la cuenta según la sesión (se contrastan con la base). */
  asignadas: number[];
}

/** Para páginas y acciones del portal de tienda: solo CLIENTE_TIENDA. Las demás cuentas van a su portal. */
export async function exigirTienda(): Promise<SesionTienda> {
  const sesion = await exigirSesion();
  const { usuario } = sesion;
  if (usuario.tipo !== "cliente" || usuario.clienteId === null || !usuario.roles.includes("CLIENTE_TIENDA")) {
    redirect(inicioDe(usuario));
  }
  return { ...sesion, clienteId: usuario.clienteId, asignadas: usuario.sucursales };
}

export interface Sucursal { id: number; nombre: string }

/** Las tiendas activas de la cuenta, de la base (cliente de la sesión + asignación). */
export async function sucursalesDe(s: Pick<SesionTienda, "clienteId" | "usuario">): Promise<Sucursal[]> {
  return tiendasActivas({ clienteId: s.clienteId, cuentaId: s.usuario.idReal, sucursales: s.usuario.sucursales } as Alcance);
}

/** Las tiendas activas dentro de un alcance. */
export async function tiendasActivas(a: Alcance): Promise<Sucursal[]> {
  const f = await consultaCon<{ id: string | number; nombre: string }>(
    `/* q:local.sucursales */ SELECT s.id, s.nombre FROM ${T.sucursal} s
      WHERE s.cliente_id = @cliente AND s.activo = 1 ${filtroTiendas(a)} ORDER BY s.nombre`,
    params(a),
  );
  return f.map((x) => ({ id: num(x.id), nombre: x.nombre }));
}

/** Alcance de la cuenta sobre UNA tienda (la que filtra todas las pantallas). */
export function alcanceTienda(s: SesionTienda, sucursalId: number): Alcance {
  const u = s.usuario;
  return { clienteId: s.clienteId, sucursales: s.asignadas, sucursalId, cuentaId: u.idReal, nombre: u.nombre, cargo: u.cargo };
}

export type DatosTienda =
  | { sesion: SesionTienda; sinSucursal: true; tiendas: [] }
  | {
      sesion: SesionTienda;
      sinSucursal: false;
      tiendas: Sucursal[];
      elegida: Sucursal;
      alcance: Alcance;
      datos: DatosCliente;
      /** ¿Existe la tabla del chat (sql/007)? */
      chat: boolean;
      sinLeer: number;
    };

/** Sesión + tienda + datos de la tienda, una sola lectura por petición. */
export const datosTienda = cache(async function datosTienda(): Promise<DatosTienda> {
  const sesion = await exigirTienda();
  const tiendas = await sucursalesDe(sesion);
  if (!tiendas.length) return { sesion, sinSucursal: true, tiendas: [] };
  const pedida = await getSucursalElegida();
  const elegida = tiendas.find((t) => t.id === pedida) ?? tiendas[0];
  const alcance = alcanceTienda(sesion, elegida.id);
  const [datos, chat] = await Promise.all([datosDe(alcance), hayChat()]);
  return { sesion, sinSucursal: false, tiendas, elegida, alcance, datos, chat, sinLeer: chat ? await contarSinLeer(alcance) : 0 };
});

/** Lo de datosTienda más la vista: null con la cuenta real; con valor, un admin mirando (solo lectura). */
export type DatosTiendaVista = DatosTienda & { vista: InfoVista | null };

/**
 * Para las LECTURAS del portal de tienda (layout y páginas): lo mismo que datosTienda o,
 * si un admin entró con «Ver como tienda» (lib/dmc/servidor/vista.ts), los datos de ESA
 * tienda, como los ve su encargado, sin cuenta y solo con permisos de ver. Sin vista
 * válida se comporta EXACTAMENTE como datosTienda (incluida la redirección por rol).
 * Las Server Actions NO la usan: escriben solo con datosTienda / exigirTienda.
 */
export const datosTiendaVista = cache(async function datosTiendaVista(): Promise<DatosTiendaVista> {
  const v = await leerVista();
  if (!v) return { ...(await datosTienda()), vista: null };
  // Una vista de cliente que abre /local vuelve al portal del cliente.
  if (v.carga.modo !== "tienda") redirect("/portal");
  const sesion = sesionVista(v);
  const alcance = alcanceVista(v);
  // La tienda se vuelve a buscar: si la dieron de baja o no es de ese cliente, no se muestra nada.
  const [tiendas, datos, chat] = await Promise.all([tiendasActivas(alcance), datosDe(alcance), hayChat()]);
  const info: InfoVista = { modo: "tienda", nombreCliente: datos.empresa.nombre, nombreSucursal: tiendas[0]?.nombre ?? datos.tiendas[0]?.nombre };
  const elegida = tiendas.find((t) => t.id === alcance.sucursalId);
  if (!elegida) return { sesion, sinSucursal: true, tiendas: [], vista: info };
  return {
    sesion, sinSucursal: false, tiendas: [elegida], elegida, alcance, datos, chat,
    sinLeer: chat ? await contarSinLeer(alcance) : 0, vista: info,
  };
});

/** La conversación con soporte (solo si el chat existe). */
export async function mensajesDe(a: Alcance): Promise<MensajeSoporte[]> {
  return leerMensajes(a);
}
