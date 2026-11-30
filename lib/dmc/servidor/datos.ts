import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { exigirCliente } from "@/lib/auth";
import { CUENTA_DEMO } from "@/lib/data/mock/cuenta";
import { fuenteDatos } from "@/lib/env";
import { AHORA_DEMO, CLIENTE_DEMO, SOLUCION_DEMO, datosDemo, encargadoDemo, visitasDemo } from "../demo";
import { ahoraSantiago, H } from "../formato";
import type { Alcance, DatosCliente } from "../portal";
import { esPrueba, type Ticket } from "../tickets";
import { estadoDemo } from "./demo-estado";
import { leerDatosCliente, leerDetalleTicket } from "./db";

// Puerta única a los datos del portal del cliente.
//
//   * Exige una cuenta de cliente que no sea encargado de tienda (exigirCliente).
//   * TODO se lee con el cliente_id de la sesión (y sus tiendas asignadas).
//   * "Ahora" es la hora del servidor en America/Santiago.
//
// Con DATA_SOURCE=mock los datos son los del prototipo, corridos para que
// "hoy" sea hoy, y SOLO los ve la empresa de la cuenta de demostración.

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

/** Corre todas las fechas de un ticket de la demo en `d` ms. */
function correr(t: Ticket, d: number): Ticket {
  const m = (x: number | null) => (x === null ? null : x + d);
  return {
    ...t, creado: t.creado + d, asignado: m(t.asignado), visita: m(t.visita), resuelto: m(t.resuelto),
    coment: t.coment.map((c) => ({ ...c, fecha: c.fecha + d })),
  };
}

function datosMock(a: Alcance, ahora: number): DatosCliente {
  const vacio: DatosCliente = {
    ahora, empresa: { nombre: "Empresa", razon: "", rut: "" }, tiendas: [],
    tiendaPrueba: { id: "", nombre: "", mall: null, zona: "", equipos: [] }, tickets: [], visitas: [], encargados: {},
  };
  // La demo es de UNA empresa: cualquier otra no ve nada.
  if (a.clienteId !== CUENTA_DEMO.clienteId) return vacio;
  const demo = datosDemo();
  const d = Math.round((ahora - AHORA_DEMO) / 60e3) * 60e3;
  const nombre = (id: string) => demo.tiendas.find((t) => t.id === id)?.nombre ?? demo.tiendaPrueba.nombre;
  let tickets = demo.tickets.map((t) => correr(t, d));

  // Datos que el prototipo muestra y la semilla no trae: varias fallas,
  // solución, adjuntos, ticket anterior y una nota interna (que NO debe salir).
  const reales = tickets.filter((t) => !esPrueba(t, nombre(t.tienda)));
  for (const t of tickets) if (t.resuelto !== null) t.solucion = SOLUCION_DEMO[t.tipo];
  const enVisita = tickets.find((t) => t.tienda === "cc" && t.tipo === "conect" && t.resuelto === null);
  if (enVisita) {
    enVisita.tipos = ["conect", "sync"];
    enVisita.adjuntos = ["antena-entrada.jpg", "panel-monitoreo.png"];
    enVisita.coment.push({ autor: "Coordinación DMC", rol: "dmc", fecha: ahora - 3 * H, txt: "NOTA INTERNA: revisar facturación del repuesto.", interno: true });
  }
  const vencido = tickets.find((t) => t.tienda === "pv" && t.tipo === "nodet" && t.resuelto === null);
  if (vencido) {
    const previo = reales.filter((t) => t.tienda === "pv" && t.resuelto !== null && t.creado < vencido.creado).sort((x, y) => y.creado - x.creado)[0];
    if (previo) vencido.anterior = previo.id;
  }

  // Lo que hicieron las cuentas en esta instancia (comentar, confirmar, reabrir).
  tickets = estadoDemo().aplicar(tickets);

  const tiendas = demo.tiendas.map((t) => ({ ...t, activa: true }));
  const visitas = visitasDemo(demo.tiendas, tickets, ahora);
  const encargados = Object.fromEntries(demo.tiendas.map((t, i) => [t.id, encargadoDemo(i)]));
  return {
    ahora, empresa: { nombre: CLIENTE_DEMO.nombre, razon: CLIENTE_DEMO.razon, rut: CLIENTE_DEMO.rut },
    tiendas, tiendaPrueba: demo.tiendaPrueba, tickets, visitas, encargados,
  };
}

/** Quita lo que la cuenta no puede ver: notas internas y tiendas fuera de su alcance. */
function recortar(datos: DatosCliente, a: Alcance): DatosCliente {
  const visibles = a.sucursales === null ? null : new Set(a.sucursales.map(String));
  const ve = (id: string) => visibles === null || visibles.has(id);
  return {
    ...datos,
    tiendas: datos.tiendas.filter((t) => ve(t.id)),
    tickets: datos.tickets.filter((t) => ve(t.tienda) || (visibles === null && t.tienda === datos.tiendaPrueba.id))
      .map((t) => ({ ...t, coment: t.coment.filter((c) => !c.interno) })),
    visitas: datos.visitas.filter((v) => ve(v.tienda)),
    encargados: Object.fromEntries(Object.entries(datos.encargados).filter(([k]) => ve(k))),
  };
}

/** Datos del cliente para un alcance dado (sin sesión: lo usan las pruebas). */
export async function datosDe(a: Alcance, ahora = ahoraSantiago()): Promise<DatosCliente> {
  const datos = fuenteDatos() === "mock" ? datosMock(a, ahora) : await leerDatosCliente(a, ahora);
  return recortar(datos, a);
}

/** Sesión + datos, una sola lectura por petición. */
export const datosPortal = cache(async function datosPortal() {
  const sesion = await exigirCliente();
  const alcance = alcanceDe(sesion);
  return { sesion, alcance, datos: await datosDe(alcance) };
});

/** El ticket con su conversación, o 404 si no es de la empresa de la sesión. */
export async function ticketDe(a: Alcance, datos: DatosCliente, folio: string): Promise<Ticket> {
  const t = datos.tickets.find((x) => x.id === folio);
  if (!t) notFound();
  if (fuenteDatos() === "mock") return t;
  const det = await leerDetalleTicket(a, folio);
  if (!det) notFound();
  return { ...t, ...det, coment: det.coment.filter((c) => !c.interno) };
}
