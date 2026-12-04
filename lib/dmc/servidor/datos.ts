import "server-only";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { exigirCliente, type SesionCliente } from "@/lib/auth";
import type { Alcance, DatosCliente } from "../portal";
import type { Ticket } from "../tickets";
import { leerDatosCliente, leerDetalleTicket } from "./db";
import { alcanceVista, leerVista, sesionVista, type InfoVista } from "./vista";

// Puerta única a los datos del portal del cliente (todo sale de DMC_Core).
//
//   * Exige una cuenta de cliente que no sea encargado de tienda (exigirCliente).
//   * TODO se lee con el cliente_id de la SESIÓN (y sus tiendas asignadas): ningún
//     id que llegue en la URL, en un formulario o en un archivo decide la empresa.
//   * "Ahora" es la hora de la base (SYSDATETIME), la misma de las fechas guardadas.

export function alcanceDe(s: Awaited<ReturnType<typeof exigirCliente>>): Alcance {
  const u = s.usuario;
  return {
    clienteId: s.clienteId,
    sucursales: u.roles.includes("CLIENTE_ADMIN") ? null : u.sucursales,
    cuentaId: u.idReal,
    nombre: u.nombre,
    cargo: u.cargo,
  };
}

/** Quita lo que la cuenta no puede ver: notas internas y tiendas fuera de su alcance. */
export function recortar(datos: DatosCliente, a: Alcance): DatosCliente {
  const visibles = a.sucursales === null ? null : new Set(a.sucursales.map(String));
  const ve = (id: string) => visibles === null || visibles.has(id);
  return {
    ...datos,
    tiendas: datos.tiendas.filter((t) => ve(t.id)),
    tickets: datos.tickets.filter((t) => ve(t.tienda)).map((t) => ({ ...t, coment: t.coment.filter((c) => !c.interno) })),
    visitas: datos.visitas.filter((v) => ve(v.tienda)),
    encargados: Object.fromEntries(Object.entries(datos.encargados).filter(([k]) => ve(k))),
  };
}

/** Datos del cliente para un alcance dado (sin sesión: lo usan las pruebas y el portal de tienda). */
export async function datosDe(a: Alcance): Promise<DatosCliente> {
  return recortar(await leerDatosCliente(a), a);
}

/** Sesión + datos, una sola lectura por petición. */
export const datosPortal = cache(async function datosPortal() {
  const sesion = await exigirCliente();
  const alcance = alcanceDe(sesion);
  return { sesion, alcance, datos: await datosDe(alcance) };
});

export interface DatosPortalVista {
  sesion: SesionCliente;
  alcance: Alcance;
  datos: DatosCliente;
  /** null: la cuenta real. Con valor: un admin mirando como el cliente (solo lectura). */
  vista: InfoVista | null;
}

/**
 * Para las LECTURAS del portal (layout, páginas y exportaciones GET): lo mismo que
 * datosPortal o, si un admin entró con «Ver como cliente» (lib/dmc/servidor/vista.ts),
 * los datos de ese cliente con todas sus tiendas y solo permisos de ver. Sin vista
 * válida se comporta EXACTAMENTE como datosPortal (incluida la redirección por rol).
 * Las Server Actions NO la usan: escriben solo con datosPortal / exigirCliente.
 */
export const datosPortalVista = cache(async function datosPortalVista(): Promise<DatosPortalVista> {
  const v = await leerVista();
  if (!v) return { ...(await datosPortal()), vista: null };
  // Una vista de tienda que abre /portal vuelve a su tienda.
  if (v.carga.modo !== "cliente") redirect("/local");
  const alcance = alcanceVista(v);
  const datos = await datosDe(alcance);
  return { sesion: sesionVista(v), alcance, datos, vista: { modo: "cliente", nombreCliente: datos.empresa.nombre } };
});

/** El ticket con su conversación, o 404 si no es de la empresa de la sesión. */
export async function ticketDe(a: Alcance, datos: DatosCliente, folio: string): Promise<Ticket> {
  const t = datos.tickets.find((x) => x.id === folio);
  if (!t) notFound();
  const det = await leerDetalleTicket(a, folio);
  if (!det) notFound();
  return { ...t, ...det, coment: det.coment.filter((c) => !c.interno) };
}
