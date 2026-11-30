"use server";

import { revalidatePath } from "next/cache";
import { fuenteDatos } from "@/lib/env";
import { log } from "@/lib/log";
import { estadoOf, ocultarClaves, resueltoT } from "@/lib/dmc/tickets";
import { datosPortal } from "@/lib/dmc/servidor/datos";
import { estadoDemo } from "@/lib/dmc/servidor/demo-estado";
import { EstadoNoPermite, TicketNoEncontrado, comentarEnBd, confirmarEnBd, reabrirEnBd } from "@/lib/dmc/servidor/db-escritura";

// Acciones del detalle del ticket en el portal del cliente. Cada una:
//   1. exige una cuenta de cliente (no encargado) y lee SUS datos;
//   2. comprueba que el ticket sea de su empresa y que el estado lo permita;
//   3. guarda el texto con las claves ocultas (el servidor también las oculta);
//   4. registra su ticket_evento.

export type ResultadoAccion = { ok: boolean; aviso: string; campo?: string; error?: string };

const NO_EXISTE: ResultadoAccion = { ok: false, aviso: "No encontramos ese ticket." };
const FOLIO = /^TKT-\d{4}-\d{4}$/;

async function cargar(folio: unknown) {
  if (typeof folio !== "string" || !FOLIO.test(folio)) return null;
  const { alcance, datos } = await datosPortal();
  const t = datos.tickets.find((x) => x.id === folio);
  return t ? { alcance, datos, t } : null;
}

function fallo(accion: string, err: unknown): ResultadoAccion {
  if (err instanceof TicketNoEncontrado) return NO_EXISTE;
  if (err instanceof EstadoNoPermite) return { ok: false, aviso: "El ticket cambió de estado. Recarga la página." };
  log.error(accion, { err });
  return { ok: false, aviso: "No se pudo guardar. Intenta de nuevo en unos segundos." };
}

export async function comentarAction(folio: string, texto: string): Promise<ResultadoAccion> {
  const c = await cargar(folio);
  if (!c) return NO_EXISTE;
  const limpio = typeof texto === "string" ? texto.trim() : "";
  if (limpio.length < 2) return { ok: false, aviso: "Escribe un comentario.", campo: "tdCmTxt", error: "Escribe un comentario." };
  if (limpio.length > 1000) return { ok: false, aviso: "El mensaje supera los 1.000 caracteres.", campo: "tdCmTxt", error: "Máximo 1.000 caracteres." };
  if (estadoOf(c.t, c.datos.ahora) === "cerrado") return { ok: false, aviso: "El ticket está cerrado." };
  const txt = ocultarClaves(limpio);
  try {
    if (fuenteDatos() === "mock") {
      estadoDemo().comentar(folio, { autor: c.alcance.nombre, rol: "cliente", fecha: c.datos.ahora, txt });
      estadoDemo().evento(folio, { fecha: c.datos.ahora, txt: `Comentario de ${c.alcance.nombre}` });
    } else await comentarEnBd(c.alcance, folio, txt);
  } catch (err) { return fallo("comentar", err); }
  revalidatePath(`/portal/tickets/${folio}`);
  return { ok: true, aviso: "Mensaje enviado" };
}

export async function confirmarAction(folio: string): Promise<ResultadoAccion> {
  const c = await cargar(folio);
  if (!c) return NO_EXISTE;
  if (estadoOf(c.t, c.datos.ahora) !== "resuelto") return { ok: false, aviso: "Solo se confirma un ticket resuelto." };
  try {
    if (fuenteDatos() === "mock") estadoDemo().cerrar(folio, c.datos.ahora, c.alcance.nombre);
    else await confirmarEnBd(c.alcance, folio);
  } catch (err) { return fallo("confirmar", err); }
  revalidatePath("/portal", "layout");
  return { ok: true, aviso: `${folio} quedó cerrado. Gracias por confirmar.` };
}

export async function reabrirAction(folio: string, motivo: string): Promise<ResultadoAccion> {
  const c = await cargar(folio);
  if (!c) return NO_EXISTE;
  const limpio = typeof motivo === "string" ? motivo.trim() : "";
  if (limpio.length < 10) {
    const e = "Cuéntanos qué sigue fallando (mínimo 10 caracteres).";
    return { ok: false, aviso: e, campo: "tdRoTxt", error: e };
  }
  if (limpio.length > 500) return { ok: false, aviso: "Máximo 500 caracteres.", campo: "tdRoTxt", error: "Máximo 500 caracteres." };
  if (estadoOf(c.t, c.datos.ahora) !== "resuelto" || !resueltoT(c.t, c.datos.ahora)) return { ok: false, aviso: "Solo se reabre un ticket resuelto." };
  const txt = ocultarClaves(limpio);
  try {
    if (fuenteDatos() === "mock") {
      const d = estadoDemo();
      d.reabrir(folio, c.datos.ahora);
      d.evento(folio, { fecha: c.t.resuelto!, txt: `Marcado como resuelto por ${c.t.tecnico || "DMC"}`, hecho: true });
      d.evento(folio, { fecha: c.datos.ahora, txt: `Reabierto por ${c.alcance.nombre}` });
      d.comentar(folio, { autor: c.alcance.nombre, rol: "cliente", fecha: c.datos.ahora, txt });
    } else await reabrirEnBd(c.alcance, folio, txt);
  } catch (err) { return fallo("reabrir", err); }
  revalidatePath("/portal", "layout");
  return { ok: true, aviso: `${folio} reabierto. DMC ya fue avisado.` };
}
