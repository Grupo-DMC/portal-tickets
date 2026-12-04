"use server";

import { exigirCliente } from "@/lib/auth";
import { MENSAJE_BASE_NO_RESPONDE, esBaseNoDisponible } from "@/lib/db/errores";
import { validarPreferencias } from "@/lib/dmc/avisos";
import { AvisosNoDisponibles, guardarPreferenciasEnBd, marcarLeidoEnBd, marcarTodoEnBd } from "@/lib/dmc/servidor/avisos";
import { alcanceDe } from "@/lib/dmc/servidor/datos";
import { log } from "@/lib/log";

// Escrituras de la campanita. Cada una exige una cuenta del portal del cliente y
// escribe SOLO sobre esa cuenta (la de la sesión: del navegador no llega ningún id
// de cuenta ni de cliente). La lectura va por POST /api/avisos.

export type ResultadoAviso = { ok: boolean; aviso: string };

const INVALIDO: ResultadoAviso = { ok: false, aviso: "No pudimos guardar ese cambio." };
const esId = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;

async function guardar(accion: string, fn: (a: ReturnType<typeof alcanceDe>) => Promise<void>, aviso = ""): Promise<ResultadoAviso> {
  // Fuera del try: sin sesión, la redirección debe seguir su curso.
  const alcance = alcanceDe(await exigirCliente());
  try {
    await fn(alcance);
    return { ok: true, aviso };
  } catch (err) {
    if (err instanceof AvisosNoDisponibles) return { ok: false, aviso: "Los avisos todavía no están disponibles." };
    if (esBaseNoDisponible(err)) return { ok: false, aviso: MENSAJE_BASE_NO_RESPONDE };
    log.error(accion, { err });
    return { ok: false, aviso: "No se pudo guardar. Intenta de nuevo en unos segundos." };
  }
}

export async function marcarAvisoLeidoAction(id: number): Promise<ResultadoAviso> {
  if (!esId(id)) return INVALIDO;
  return guardar("avisos.leer", (a) => marcarLeidoEnBd(a, id));
}

export async function marcarTodoLeidoAction(hasta: number): Promise<ResultadoAviso> {
  if (!esId(hasta)) return INVALIDO;
  return guardar("avisos.leerTodo", (a) => marcarTodoEnBd(a, hasta));
}

export async function guardarPreferenciasAvisosAction(preferencias: unknown): Promise<ResultadoAviso> {
  const p = validarPreferencias(preferencias);
  if (!p) return INVALIDO;
  return guardar("avisos.preferencias", (a) => guardarPreferenciasEnBd(a, p), "Preferencias guardadas");
}
