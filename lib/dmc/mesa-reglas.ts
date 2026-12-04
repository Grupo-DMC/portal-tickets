// Qué puede hacer la mesa de ayuda con un ticket y qué texto acepta. Funciones puras:
// las usan las pantallas y se vuelven a comprobar en el servidor, dentro de la
// transacción que bloquea el ticket (lib/dmc/servidor/mesa-escritura.ts).
//
// Estados de la base: NUEVO → ASIGNADO → EN_TERRENO → RESUELTO → CERRADO.
// EN_ESPERA_CLIENTE se trata como ASIGNADO (igual que el resto del código).

import { CIERRE_H } from "./catalogos";
import { H } from "./formato";
import { ocultarClaves } from "./tickets";

export const SOLUCION_MIN = 10;
export const SOLUCION_MAX = 600;
export const MENSAJE_MIN = 2;
export const MENSAJE_MAX = 1000;

export type EstadoBloqueado = {
  /** tickets.ticket.estado_codigo */
  estado: string;
  tecnicoId: number | null;
  resueltoEn: number | null;
  /** Hora de la base. */
  ahora: number;
};

const POR_ATENDER = ["NUEVO", "ASIGNADO", "EN_ESPERA_CLIENTE"];

/** Cerrado en la base, o resuelto hace más de 72 h (se cierra solo aunque aún no se haya guardado). */
export const estaCerrado = (t: EstadoBloqueado) =>
  t.estado === "CERRADO" || (t.estado === "RESUELTO" && t.resueltoEn !== null && (t.ahora - t.resueltoEn) / H > CIERRE_H);

/** Asignar (sin técnico) o reasignar. No se cambia el técnico con alguien en la tienda ni después de resolver. */
export const puedeAsignar = (t: EstadoBloqueado) => POR_ATENDER.includes(t.estado);
export const puedeLlegar = (t: EstadoBloqueado) => POR_ATENDER.includes(t.estado) && t.tecnicoId !== null;
export const puedeResolver = (t: EstadoBloqueado) => t.estado === "EN_TERRENO";
export const puedeReabrir = (t: EstadoBloqueado) => t.estado === "RESUELTO" || t.estado === "CERRADO";
export const puedeEscribir = (t: EstadoBloqueado) => !estaCerrado(t);

export type Texto = { ok: true; txt: string } | { ok: false; error: string };

/** Recorta, oculta claves y comprueba el largo (antes y después de ocultar). */
function texto(valor: unknown, min: number, max: number, corto: string): Texto {
  const limpio = typeof valor === "string" ? valor.trim() : "";
  if (limpio.length < min) return { ok: false, error: corto };
  if (limpio.length > max) return { ok: false, error: `Máximo ${max.toLocaleString("es-CL")} caracteres.` };
  const oculto = ocultarClaves(limpio).slice(0, max).trim();
  if (oculto.length < min) return { ok: false, error: corto };
  return { ok: true, txt: oculto };
}

export const ERROR_SOLUCION = "Cuenta qué se hizo (mínimo 10 caracteres). El cliente lo ve.";
export const validarSolucion = (v: unknown) => texto(v, SOLUCION_MIN, SOLUCION_MAX, ERROR_SOLUCION);
export const validarMensaje = (v: unknown) => texto(v, MENSAJE_MIN, MENSAJE_MAX, "Escribe un mensaje.");
/** El chat de soporte acepta respuestas cortas ("Sí"). */
export const validarRespuesta = (v: unknown) => texto(v, 1, MENSAJE_MAX, "Escribe un mensaje.");

/**
 * El nombre con que firma el personal de DMC lo que ve el cliente. Una cuenta sin
 * nombre trae su correo en ese lugar: no se publica.
 */
export const firmaDmc = (nombre: string) => (!nombre.trim() || nombre.includes("@") ? "Coordinación DMC" : nombre.trim()).slice(0, 160);
