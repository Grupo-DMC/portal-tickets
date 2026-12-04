"use server";

import { revalidatePath } from "next/cache";
import { MENSAJE_BASE_NO_RESPONDE, esBaseNoDisponible } from "@/lib/db/errores";
import { estadoOf, ocultarClaves } from "@/lib/dmc/tickets";
import { EstadoNoPermite, TicketNoEncontrado, comentarEnBd, confirmarEnBd, reabrirEnBd } from "@/lib/dmc/servidor/db-escritura";
import { datosTienda, exigirTienda, sucursalesDe } from "@/lib/dmc/servidor/tienda";
import { SoporteNoDisponible, enviarSoporteEnBd, marcarSoporteLeidoEnBd } from "@/lib/dmc/servidor/tienda-escritura";
import { log } from "@/lib/log";
import { setSucursalElegida } from "@/lib/sucursal";

// Acciones del portal de tienda (/local). Cada una:
//   1. exige una cuenta CLIENTE_TIENDA y lee SU tienda (la elegida, ya validada);
//   2. comprueba que el reporte sea de esa tienda y que el estado lo permita;
//   3. guarda el texto con las claves ocultas;
//   4. registra su ticket_evento.
// El cliente y la tienda salen de la sesión y de la base, nunca de lo que mande el navegador.

export type ResultadoLocal = { ok: boolean; aviso: string; error?: string };

const NO_EXISTE: ResultadoLocal = { ok: false, aviso: "No encontramos ese reporte." };
const FOLIO = /^TKT-\d{4}-\d{4}$/;

function fallo(accion: string, err: unknown): ResultadoLocal {
  if (err instanceof TicketNoEncontrado) return NO_EXISTE;
  if (err instanceof EstadoNoPermite) return { ok: false, aviso: "El reporte cambió de estado. Recarga la página." };
  if (err instanceof SoporteNoDisponible) return { ok: false, aviso: "El chat de soporte no está disponible. Llama a la mesa de ayuda." };
  if (esBaseNoDisponible(err)) return { ok: false, aviso: MENSAJE_BASE_NO_RESPONDE };
  log.error(accion, { err });
  return { ok: false, aviso: "No se pudo guardar. Intenta de nuevo en unos segundos." };
}

async function cargar(folio: unknown) {
  if (typeof folio !== "string" || !FOLIO.test(folio)) return null;
  const t = await datosTienda();
  if (t.sinSucursal) return null;
  const ticket = t.datos.tickets.find((x) => x.id === folio);
  return ticket ? { alcance: t.alcance, datos: t.datos, ticket } : null;
}

/** Cambia la tienda que filtra las pantallas. Solo acepta una de las tiendas de la cuenta (leídas de la base). */
export async function elegirSucursalAction(id: number): Promise<ResultadoLocal> {
  try {
    const sesion = await exigirTienda();
    if (!Number.isSafeInteger(id) || !(await sucursalesDe(sesion)).some((s) => s.id === id)) return { ok: false, aviso: "Esa tienda no está en tu cuenta." };
    await setSucursalElegida(id);
  } catch (err) {
    return fallo("elegirSucursal", err);
  }
  revalidatePath("/local", "layout");
  return { ok: true, aviso: "" };
}

export async function comentarLocalAction(folio: string, texto: string): Promise<ResultadoLocal> {
  let c: Awaited<ReturnType<typeof cargar>>;
  try { c = await cargar(folio); } catch (err) { return fallo("local.comentar", err); }
  if (!c) return NO_EXISTE;
  const limpio = typeof texto === "string" ? texto.trim() : "";
  if (limpio.length < 2) return { ok: false, aviso: "Escribe un mensaje.", error: "Escribe un mensaje." };
  if (limpio.length > 1000) return { ok: false, aviso: "El mensaje supera los 1.000 caracteres.", error: "Máximo 1.000 caracteres." };
  if (estadoOf(c.ticket, c.datos.ahora) === "cerrado") return { ok: false, aviso: "El reporte está cerrado." };
  try {
    await comentarEnBd(c.alcance, folio, ocultarClaves(limpio), "tienda");
  } catch (err) { return fallo("local.comentar", err); }
  revalidatePath(`/local/reportes/${folio}`);
  return { ok: true, aviso: "Mensaje enviado" };
}

export async function confirmarLocalAction(folio: string): Promise<ResultadoLocal> {
  let c: Awaited<ReturnType<typeof cargar>>;
  try { c = await cargar(folio); } catch (err) { return fallo("local.confirmar", err); }
  if (!c) return NO_EXISTE;
  if (estadoOf(c.ticket, c.datos.ahora) !== "resuelto") return { ok: false, aviso: "Solo se confirma un reporte resuelto." };
  try {
    await confirmarEnBd(c.alcance, folio, "tienda");
  } catch (err) { return fallo("local.confirmar", err); }
  revalidatePath("/local", "layout");
  return { ok: true, aviso: "Gracias. El reporte quedó cerrado." };
}

export async function reabrirLocalAction(folio: string, motivo: string): Promise<ResultadoLocal> {
  let c: Awaited<ReturnType<typeof cargar>>;
  try { c = await cargar(folio); } catch (err) { return fallo("local.reabrir", err); }
  if (!c) return NO_EXISTE;
  const limpio = typeof motivo === "string" ? motivo.trim() : "";
  if (limpio.length < 2) return { ok: false, aviso: "Cuéntanos qué sigue fallando.", error: "Cuéntanos qué sigue fallando." };
  if (limpio.length > 1000) return { ok: false, aviso: "El mensaje supera los 1.000 caracteres.", error: "Máximo 1.000 caracteres." };
  if (estadoOf(c.ticket, c.datos.ahora) !== "resuelto") return { ok: false, aviso: "Solo se reabre un reporte resuelto." };
  try {
    await reabrirEnBd(c.alcance, folio, ocultarClaves(limpio), "tienda");
  } catch (err) { return fallo("local.reabrir", err); }
  revalidatePath("/local", "layout");
  return { ok: true, aviso: `${folio} reabierto. DMC ya fue avisado.` };
}

export async function enviarSoporteAction(texto: string): Promise<ResultadoLocal> {
  let t: Awaited<ReturnType<typeof datosTienda>>;
  try { t = await datosTienda(); } catch (err) { return fallo("local.soporte", err); }
  if (t.sinSucursal) return NO_EXISTE;
  if (!t.chat) return { ok: false, aviso: "El chat de soporte no está disponible. Llama a la mesa de ayuda." };
  const limpio = typeof texto === "string" ? texto.trim() : "";
  if (!limpio) return { ok: false, aviso: "Escribe un mensaje.", error: "Escribe un mensaje." };
  if (limpio.length > 1000) return { ok: false, aviso: "El mensaje supera los 1.000 caracteres.", error: "Máximo 1.000 caracteres." };
  try {
    await enviarSoporteEnBd(t.alcance, ocultarClaves(limpio));
  } catch (err) { return fallo("local.soporte", err); }
  revalidatePath("/local", "layout");
  return { ok: true, aviso: "" };
}

export async function marcarSoporteLeidoAction(): Promise<ResultadoLocal> {
  try {
    const t = await datosTienda();
    if (t.sinSucursal || !t.chat) return { ok: true, aviso: "" };
    await marcarSoporteLeidoEnBd(t.alcance);
  } catch (err) {
    return fallo("local.soporteLeido", err);
  }
  revalidatePath("/local", "layout");
  return { ok: true, aviso: "" };
}
