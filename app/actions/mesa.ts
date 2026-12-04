"use server";

import { revalidatePath } from "next/cache";
import { exigirAdmin } from "@/lib/auth";
import { MENSAJE_BASE_NO_RESPONDE, esBaseNoDisponible } from "@/lib/db/errores";
import { log } from "@/lib/log";
import { CIERRE_H, PRIOS, type Prioridad } from "@/lib/dmc/catalogos";
import { firmaDmc, validarMensaje, validarRespuesta, validarSolucion } from "@/lib/dmc/mesa-reglas";
import {
  EstadoNoPermite, SinCambio, TecnicoNoDisponible, TicketNoEncontrado, asignarEnBd, escribirEnBd, llegadaEnBd, priorizarEnBd,
  reabrirDesdeMesaEnBd, resolverEnBd, type QuienDmc,
} from "@/lib/dmc/servidor/mesa-escritura";
import { ConversacionNoEncontrada, SoporteNoDisponible, marcarLeidoMesaEnBd, responderEnBd } from "@/lib/dmc/servidor/mesa-soporte";

// Acciones de la mesa de ayuda DMC. Cada una:
//   1. exige personal de DMC (exigirAdmin: las cuentas de cliente vuelven a su portal);
//   2. valida lo que llega del navegador;
//   3. comprueba el estado y escribe dentro de UNA transacción (lib/dmc/servidor).
// Quién firma sale de la sesión; el cliente y el estado, del ticket bloqueado.

export type ResultadoMesa = {
  ok: boolean; aviso: string;
  /** Mensaje bajo el campo que no pasó la validación. */
  error?: string;
  /** La pantalla quedó atrasada: conviene volver a leer. */
  recargar?: boolean;
};

const FOLIO = /^TKT-\d{4}-\d{4}$/;
const NO_EXISTE: ResultadoMesa = { ok: false, aviso: "No encontramos ese ticket." };
const NO_CONVERSACION: ResultadoMesa = { ok: false, aviso: "No encontramos esa conversación." };

const esId = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
const invalido = (error: string): ResultadoMesa => ({ ok: false, aviso: error, error });
const listo = (aviso: string): ResultadoMesa => ({ ok: true, aviso });

async function personalDmc(): Promise<QuienDmc> {
  const { usuario } = await exigirAdmin();
  return { usuarioId: usuario.idReal, nombre: firmaDmc(usuario.nombre) };
}

function fallo(accion: string, usuarioId: number, err: unknown): ResultadoMesa {
  if (err instanceof TicketNoEncontrado) return { ...NO_EXISTE, recargar: true };
  if (err instanceof EstadoNoPermite) {
    return { ok: false, aviso: err.message === "CERRADO" ? "El ticket está cerrado." : "El ticket cambió de estado. Revísalo de nuevo.", recargar: true };
  }
  if (err instanceof TecnicoNoDisponible) return { ok: false, aviso: "Ese técnico no está disponible.", recargar: true };
  if (err instanceof SinCambio) return { ok: false, aviso: "El ticket ya estaba así.", recargar: true };
  if (err instanceof SoporteNoDisponible) return { ok: false, aviso: "El chat de soporte no está disponible en la base." };
  if (err instanceof ConversacionNoEncontrada) return NO_CONVERSACION;
  if (esBaseNoDisponible(err)) return { ok: false, aviso: MENSAJE_BASE_NO_RESPONDE };
  log.error(accion, { err, usuarioId });
  return { ok: false, aviso: "No se pudo guardar. Intenta de nuevo en unos segundos." };
}

/** Ejecuta una escritura y refresca la mesa (menú incluido). */
async function aplicar(accion: string, q: QuienDmc, escribir: () => Promise<string>): Promise<ResultadoMesa> {
  let aviso: string;
  try {
    aviso = await escribir();
  } catch (err) {
    return fallo(accion, q.usuarioId, err);
  }
  revalidatePath("/mesa", "layout");
  return listo(aviso);
}

const esFolio = (v: unknown): v is string => typeof v === "string" && FOLIO.test(v);

export async function asignarAction(folio: string, tecnicoId: number): Promise<ResultadoMesa> {
  const q = await personalDmc();
  if (!esFolio(folio)) return NO_EXISTE;
  if (!esId(tecnicoId)) return { ok: false, aviso: "Elige un técnico." };
  return aplicar("mesa.asignar", q, async () => {
    const r = await asignarEnBd(q, folio, tecnicoId);
    return `${folio} ${r.reasignado ? "reasignado" : "asignado"} a ${r.tecnico}`;
  });
}

export async function llegadaAction(folio: string): Promise<ResultadoMesa> {
  const q = await personalDmc();
  if (!esFolio(folio)) return NO_EXISTE;
  return aplicar("mesa.llegada", q, async () => {
    await llegadaEnBd(q, folio);
    return `${folio}: técnico en tienda`;
  });
}

export async function resolverAction(folio: string, solucion: string): Promise<ResultadoMesa> {
  const q = await personalDmc();
  if (!esFolio(folio)) return NO_EXISTE;
  const v = validarSolucion(solucion);
  if (!v.ok) return invalido(v.error);
  return aplicar("mesa.resolver", q, async () => {
    await resolverEnBd(q, folio, v.txt);
    return `${folio} resuelto. Se cierra solo en ${CIERRE_H} h si el cliente no lo reabre.`;
  });
}

export async function reabrirMesaAction(folio: string): Promise<ResultadoMesa> {
  const q = await personalDmc();
  if (!esFolio(folio)) return NO_EXISTE;
  return aplicar("mesa.reabrir", q, async () => {
    await reabrirDesdeMesaEnBd(q, folio);
    return `${folio} reabierto`;
  });
}

export async function prioridadAction(folio: string, prioridad: Prioridad): Promise<ResultadoMesa> {
  const q = await personalDmc();
  if (!esFolio(folio)) return NO_EXISTE;
  if (typeof prioridad !== "string" || !Object.hasOwn(PRIOS, prioridad)) return { ok: false, aviso: "Prioridad desconocida." };
  return aplicar("mesa.prioridad", q, async () => {
    await priorizarEnBd(q, folio, prioridad);
    return `${folio}: prioridad ${PRIOS[prioridad].n.toLowerCase()}`;
  });
}

export async function escribirAction(folio: string, texto: string, interno: boolean): Promise<ResultadoMesa> {
  const q = await personalDmc();
  if (!esFolio(folio)) return NO_EXISTE;
  // Ante la duda no se publica: el modo tiene que venir dicho.
  if (typeof interno !== "boolean") return { ok: false, aviso: "Elige si es un mensaje o una nota interna." };
  const v = validarMensaje(texto);
  if (!v.ok) return invalido(v.error);
  return aplicar("mesa.escribir", q, async () => {
    const r = await escribirEnBd(q, folio, v.txt, interno);
    return interno ? "Nota interna guardada" : `Mensaje enviado a ${r.cliente}`;
  });
}

export async function responderSoporteAction(sucursalId: number, texto: string): Promise<ResultadoMesa> {
  const q = await personalDmc();
  if (!esId(sucursalId)) return NO_CONVERSACION;
  const v = validarRespuesta(texto);
  if (!v.ok) return invalido(v.error);
  return aplicar("mesa.soporte.responder", q, async () => {
    await responderEnBd(q, sucursalId, v.txt);
    return "";
  });
}

export async function leerSoporteAction(sucursalId: number, hasta: number): Promise<ResultadoMesa> {
  const q = await personalDmc();
  if (!esId(sucursalId) || !esId(hasta)) return NO_CONVERSACION;
  return aplicar("mesa.soporte.leer", q, async () => {
    await marcarLeidoMesaEnBd(sucursalId, hasta);
    return "";
  });
}
