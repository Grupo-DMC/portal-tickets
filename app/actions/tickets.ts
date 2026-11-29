"use server";

import { revalidatePath } from "next/cache";
import { exigirSesion } from "@/lib/auth";
import { log } from "@/lib/log";
import { tiene } from "@/lib/permisos";
import {
  SoloLecturaError, agregarComentario, cambiarEstado, crearTicket, tiendaPorNombre, ticketPorId, valorarTicket,
} from "@/lib/repo";
import { validar } from "@/lib/validacion/comun";
import {
  MAX_ARCHIVOS, MAX_BYTES, TIPOS_ARCHIVO, entradaComentario, entradaEstado, entradaIdTicket, entradaNuevaSolicitud,
  entradaValoracion,
} from "@/lib/validacion/tickets";

export type SolicitudState = { errores?: Record<string, string>; aviso?: string; id?: string };
export type AccionTicket = { ok: boolean; aviso: string };

const SIN_PERMISO = "No tienes permiso para hacer esto.";
const SOLO_LECTURA = "El portal está en modo solo lectura: por ahora no se pueden registrar cambios.";

/** Nombre de archivo saneado: los archivos aún no se almacenan, solo se registra el nombre. */
const nombreSeguro = (a: File) => a.name.replace(/[^\w.\- ]/g, "_").slice(0, 80);

export async function crearSolicitudAction(_: SolicitudState, fd: FormData): Promise<SolicitudState> {
  const sesion = await exigirSesion();
  if (!tiene(sesion.permisos, "tickets.crear")) return { aviso: SIN_PERMISO };

  const raw = Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === "string"));
  const p = validar(entradaNuevaSolicitud, raw, "crearSolicitud");
  if (!p.ok) {
    return { errores: p.errores, aviso: "Completa tienda, equipo, tipo de falla y una descripción de al menos 12 caracteres" };
  }
  const f = p.datos;
  const tienda = await tiendaPorNombre(f.tienda);
  if (!tienda || !tienda.eq.some((e) => e.s === f.equipo)) {
    return { errores: { equipo: "El equipo no pertenece a la tienda" }, aviso: "El equipo no pertenece a la tienda" };
  }

  const archivos = fd.getAll("adjuntos").filter((x): x is File => x instanceof File && x.size > 0);
  if (archivos.length > MAX_ARCHIVOS) return { errores: { adj: `Máximo ${MAX_ARCHIVOS} archivos` }, aviso: `Máximo ${MAX_ARCHIVOS} archivos` };
  for (const a of archivos) {
    if (a.size > MAX_BYTES) return { errores: { adj: `${a.name} supera los 25 MB` }, aviso: `${a.name} supera los 25 MB` };
    if (!TIPOS_ARCHIVO.includes(a.type)) return { errores: { adj: `${a.name}: solo JPG, PNG o MP4` }, aviso: `${a.name}: solo JPG, PNG o MP4` };
  }

  const contexto: string[] = [];
  if (f.enciende) contexto.push(`¿Enciende?: ${f.enciende}`);
  if (f.alarma) contexto.push(`Alarma constante: ${f.alarma}`);
  if (f.reinicio) contexto.push(`Equipo reiniciado: ${f.reinicio}`);
  if (f.obras) contexto.push(`Obras o cambios recientes: ${f.obras}`);

  try {
    const id = await crearTicket(
      { tienda, equipo: f.equipo, tipo: f.tipo, prio: f.prio, desc: f.desc, adj: archivos.map(nombreSeguro), contexto, contacto: f.cnombre },
      sesion.usuario.nombre,
    );
    revalidatePath("/", "layout");
    return { id };
  } catch (err) {
    if (err instanceof SoloLecturaError) return { aviso: SOLO_LECTURA };
    log.error("crearSolicitud", { err, usuarioId: sesion.usuario.id });
    return { aviso: "No se pudo registrar la solicitud. Inténtalo otra vez en un momento." };
  }
}

export async function comentarAction(id: string, _: AccionTicket | null, fd: FormData): Promise<AccionTicket> {
  const sesion = await exigirSesion();
  if (!tiene(sesion.permisos, "tickets.comentar")) return { ok: false, aviso: SIN_PERMISO };

  const tid = validar(entradaIdTicket, id, "comentar");
  const p = validar(entradaComentario, { texto: fd.get("texto") }, "comentar");
  if (!tid.ok || !p.ok || !(await ticketPorId(tid.datos))) return { ok: false, aviso: "Escribe un comentario antes de publicar" };

  const adj = fd
    .getAll("adjuntos")
    .filter((x): x is File => x instanceof File && x.size > 0 && x.size <= MAX_BYTES && TIPOS_ARCHIVO.includes(x.type))
    .map(nombreSeguro);
  try {
    await agregarComentario(tid.datos, sesion.usuario.nombre, p.datos.texto, adj);
  } catch (err) {
    if (err instanceof SoloLecturaError) return { ok: false, aviso: SOLO_LECTURA };
    log.error("comentar", { err, usuarioId: sesion.usuario.id });
    return { ok: false, aviso: "No se pudo publicar el comentario" };
  }
  revalidatePath(`/tickets/${tid.datos}`);
  return { ok: true, aviso: "Comentario publicado en el ticket" };
}

export async function estadoAction(id: string, estado: string): Promise<AccionTicket> {
  const sesion = await exigirSesion();
  if (!tiene(sesion.permisos, "tickets.estado")) return { ok: false, aviso: SIN_PERMISO };

  const tid = validar(entradaIdTicket, id, "estado");
  const e = validar(entradaEstado, estado, "estado");
  if (!tid.ok || !e.ok) return { ok: false, aviso: "No se pudo actualizar el estado" };
  try {
    if (!(await cambiarEstado(tid.datos, e.datos, `${sesion.usuario.nombre} · Cliente`))) {
      return { ok: false, aviso: "No se pudo actualizar el estado" };
    }
  } catch (err) {
    if (err instanceof SoloLecturaError) return { ok: false, aviso: SOLO_LECTURA };
    log.error("estado", { err, usuarioId: sesion.usuario.id });
    return { ok: false, aviso: "No se pudo actualizar el estado" };
  }
  revalidatePath("/", "layout");
  return { ok: true, aviso: `Estado actualizado a ${e.datos}` };
}

export async function valorarAction(id: string, n: number): Promise<AccionTicket> {
  const sesion = await exigirSesion();
  if (!tiene(sesion.permisos, "tickets.valorar")) return { ok: false, aviso: SIN_PERMISO };

  const tid = validar(entradaIdTicket, id, "valorar");
  const v = validar(entradaValoracion, n, "valorar");
  if (!tid.ok || !v.ok) return { ok: false, aviso: "No se pudo registrar la valoración" };
  try {
    if (!(await valorarTicket(tid.datos, v.datos))) return { ok: false, aviso: "No se pudo registrar la valoración" };
  } catch (err) {
    if (err instanceof SoloLecturaError) return { ok: false, aviso: SOLO_LECTURA };
    log.error("valorar", { err, usuarioId: sesion.usuario.id });
    return { ok: false, aviso: "No se pudo registrar la valoración" };
  }
  revalidatePath(`/tickets/${tid.datos}`);
  return { ok: true, aviso: `Gracias, registramos tu valoración de ${v.datos} de 5` };
}
