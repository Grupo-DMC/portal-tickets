// Validación del formulario "Reportar una falla". Pura: la usa el servidor para
// decidir (la pantalla repite las mismas reglas solo para avisar antes), con los
// mismos textos de error del prototipo (lrErrores).

import { PRIOS, TIPOS, type Prioridad, type TipoFalla } from "./catalogos";
import { CODIGOS_DESDE, REGLAS, type SeccionReporte } from "./local";

export interface EntradaReporte {
  /** Tienda del formulario (se vuelve a validar contra las tiendas de la cuenta). */
  sucursal: number;
  /** Serie del equipo, o "" si no está seguro. */
  serie: string;
  /** Fallas marcadas, la principal primero. */
  tipos: TipoFalla[];
  prioridad: Prioridad;
  desde: string;
  descripcion: string;
  nombre: string;
  /** 9 dígitos, sin el +56. */
  telefono: string;
  /** Folio del reporte que se repite ("Volver a reportar esta falla"), si viene. */
  anterior: string | null;
}

export type ErroresReporte = Partial<Record<SeccionReporte, string>>;

export const MENSAJES: Record<SeccionReporte, string> = {
  eq: 'Elige el equipo o marca "No estoy seguro".',
  tipo: "Marca al menos una opción.",
  urg: "Elige qué tan urgente es.",
  ev: "Sube al menos una foto o video.",
  det: "Cuéntanos qué viste (mínimo 10 caracteres).",
};
export const MENSAJE_NOMBRE = "Indica quién recibe al técnico.";
export const MENSAJE_TELEFONO = "El teléfono debe tener 9 dígitos.";

const FOLIO = /^TKT-\d{4}-\d{4}$/;
const SERIE = /^[A-Za-z0-9._-]{1,40}$/;

/** Lo que llega de un FormData: solo textos. */
export interface CamposReporte {
  sucursal: FormDataEntryValue | null;
  equipo: FormDataEntryValue | null;
  tipos: FormDataEntryValue[];
  urgencia: FormDataEntryValue | null;
  desde: FormDataEntryValue | null;
  descripcion: FormDataEntryValue | null;
  nombre: FormDataEntryValue | null;
  telefono: FormDataEntryValue | null;
  anterior: FormDataEntryValue | null;
}

const texto = (v: FormDataEntryValue | null) => (typeof v === "string" ? v : "");

export function validarReporte(c: CamposReporte, nArchivos: number): { ok: true; datos: EntradaReporte } | { ok: false; errores: ErroresReporte } {
  const errores: ErroresReporte = {};
  const sucursal = Number(texto(c.sucursal));
  const serie = texto(c.equipo).trim();
  if (c.equipo === null || typeof c.equipo !== "string" || (serie !== "" && !SERIE.test(serie))) errores.eq = MENSAJES.eq;

  const codigos = new Set<string>(TIPOS.map((t) => t.k));
  const tipos = [...new Set(c.tipos.filter((x): x is string => typeof x === "string" && codigos.has(x)))] as TipoFalla[];
  if (!tipos.length || tipos.length !== new Set(c.tipos).size) errores.tipo = MENSAJES.tipo;

  const prioridad = texto(c.urgencia);
  if (!Object.hasOwn(PRIOS, prioridad)) errores.urg = MENSAJES.urg;

  if (nArchivos < 1 || nArchivos > REGLAS.maxArchivos) {
    errores.ev = nArchivos < 1 ? MENSAJES.ev : `Máximo ${REGLAS.maxArchivos} archivos.`;
  }

  const descripcion = texto(c.descripcion).trim();
  const nombre = texto(c.nombre).trim();
  const telefono = texto(c.telefono).replace(/\D/g, "");
  const desde = texto(c.desde);
  if (descripcion.length < REGLAS.descMin || descripcion.length > REGLAS.descMax) errores.det = MENSAJES.det;
  else if (nombre.length < REGLAS.nombreMin || nombre.length > REGLAS.nombreMax) errores.det = MENSAJE_NOMBRE;
  else if (!/^\d{9}$/.test(telefono)) errores.det = MENSAJE_TELEFONO;
  else if (!CODIGOS_DESDE.includes(desde)) errores.det = "Elige desde cuándo pasa.";

  if (!Number.isSafeInteger(sucursal) || sucursal <= 0) errores.eq = errores.eq ?? "No se pudo identificar la tienda. Recarga la página.";
  if (Object.keys(errores).length) return { ok: false, errores };

  const ant = texto(c.anterior).trim();
  return {
    ok: true,
    datos: { sucursal, serie, tipos, prioridad: prioridad as Prioridad, desde, descripcion, nombre, telefono, anterior: FOLIO.test(ant) ? ant : null },
  };
}

// ── "Nueva solicitud" del portal del cliente (panel lateral #shNew) ─────────
// Sin equipo ni "desde cuándo", y las fotos son opcionales. Mismos textos del prototipo.

export type CampoSolicitud = "tienda" | "tipo" | "prio" | "desc" | "nom" | "tel" | "files";
export type ErroresSolicitud = Partial<Record<CampoSolicitud, string>>;

export const MENSAJES_SOLICITUD: Record<CampoSolicitud, string> = {
  tienda: "Elige la tienda.",
  tipo: "Elige al menos un tipo de falla.",
  prio: "Elige la prioridad.",
  desc: "Describe el problema (mínimo 10 caracteres).",
  nom: MENSAJE_NOMBRE,
  tel: MENSAJE_TELEFONO,
  files: `Máximo ${REGLAS.maxArchivos} archivos.`,
};

export type CamposSolicitud = Omit<CamposReporte, "equipo" | "desde">;

export function validarSolicitud(c: CamposSolicitud, nArchivos: number): { ok: true; datos: EntradaReporte } | { ok: false; errores: ErroresSolicitud } {
  const errores: ErroresSolicitud = {};
  const marcar = (k: CampoSolicitud) => { errores[k] = MENSAJES_SOLICITUD[k]; };
  const sucursal = Number(texto(c.sucursal));
  if (!Number.isSafeInteger(sucursal) || sucursal <= 0) marcar("tienda");
  const codigos = new Set<string>(TIPOS.map((t) => t.k));
  const tipos = [...new Set(c.tipos.filter((x): x is string => typeof x === "string" && codigos.has(x)))] as TipoFalla[];
  if (!tipos.length || tipos.length !== new Set(c.tipos).size) marcar("tipo");
  const prioridad = texto(c.urgencia);
  if (!Object.hasOwn(PRIOS, prioridad)) marcar("prio");
  const descripcion = texto(c.descripcion).trim();
  const nombre = texto(c.nombre).trim();
  const telefono = texto(c.telefono).replace(/\D/g, "");
  if (descripcion.length < REGLAS.descMin || descripcion.length > REGLAS.descMax) marcar("desc");
  if (nombre.length < REGLAS.nombreMin || nombre.length > REGLAS.nombreMax) marcar("nom");
  if (!/^\d{9}$/.test(telefono)) marcar("tel");
  if (nArchivos > REGLAS.maxArchivos) marcar("files");
  if (Object.keys(errores).length) return { ok: false, errores };

  const ant = texto(c.anterior).trim();
  return {
    ok: true,
    datos: { sucursal, serie: "", tipos, prioridad: prioridad as Prioridad, desde: "", descripcion, nombre, telefono, anterior: FOLIO.test(ant) ? ant : null },
  };
}
