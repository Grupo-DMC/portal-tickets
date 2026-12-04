// El envío de un reporte desde el navegador (formulario de la tienda y «Nueva solicitud»).
//
//   * Subida directa (R2): pide las URLs firmadas, sube cada archivo mostrando el
//     avance y recién entonces crea el reporte. Lo que ya subió no se vuelve a subir
//     si hay que reintentar.
//   * Carpeta del servidor: envía todo junto en multipart.
//
// Sin dependencias de servidor ni de React.

import { MAX_ADJUNTOS, MAX_BYTES_ADJUNTO, detectarTipo, tipoDeclarado } from "./tipos";

export const SIN_CONEXION = "No hay conexión a internet. Lo que escribiste sigue aquí: vuelve a enviar cuando recuperes la señal.";
export const NO_CONECTA = "No pudimos conectar con el sistema. Revisa tu conexión e intenta de nuevo.";
export const CANCELADO = "Envío cancelado. Lo que escribiste sigue aquí.";
const FALLO = "No se pudo enviar. Intenta de nuevo en unos segundos.";
const PESADO = "Los archivos pesan demasiado para enviarlos. Quita alguno e intenta de nuevo.";

export interface Revision {
  aceptados: File[];
  /** Cuántos pasan de 50 MB. */
  grandes: number;
  /** Cuántos no son una foto o video permitido (o están vacíos). */
  noValidos: number;
  /** Cuántos no caben en el máximo de archivos. */
  sobran: number;
}

/** Lo que se puede revisar antes de subir. El servidor vuelve a comprobar todo. */
export async function revisarArchivos(lista: File[], yaHay: number): Promise<Revision> {
  const r: Revision = { aceptados: [], grandes: 0, noValidos: 0, sobran: 0 };
  for (const f of lista) {
    if (f.size > MAX_BYTES_ADJUNTO) { r.grandes++; continue; }
    if (!f.size || !tipoDeclarado(f.name, f.type)) { r.noValidos++; continue; }
    try {
      if (!detectarTipo(new Uint8Array(await f.slice(0, 64).arrayBuffer()))) { r.noValidos++; continue; }
    } catch {
      // Algunos teléfonos no dejan leer el archivo antes de enviarlo: lo decide el servidor.
    }
    if (yaHay + r.aceptados.length >= MAX_ADJUNTOS) { r.sobran++; continue; }
    r.aceptados.push(f);
  }
  return r;
}

export const esVideo = (f: File) => !!tipoDeclarado(f.name, f.type)?.startsWith("video/");

export interface PedidoEnvio {
  /** true: el almacenamiento admite subida directa (R2). */
  directa: boolean;
  ruta: "/api/local/reportes" | "/api/local/reportes/solicitud";
  sucursal: number;
  /** Los demás campos del formulario. */
  campos: Record<string, string | string[]>;
  archivos: File[];
  /** De 0 a 1 mientras suben los archivos; null cuando ya se está creando el reporte. */
  alAvanzar(avance: number | null): void;
  senal: AbortSignal;
}

export type ResultadoEnvio =
  | { ok: true; folio: string }
  | { ok: false; aviso: string; errores?: Record<string, string> };

interface Respuesta { ok?: boolean; folio?: string; aviso?: string; errores?: Record<string, string>; resubir?: boolean; motivo?: string; subidas?: { clave: string; tipo: string; url: string }[] }

/** Lo ya subido, por archivo: sirve para reintentar sin volver a subir. */
const subidos = new WeakMap<File, { sucursal: number; clave: string }>();

class Cortado extends Error {}
const enLinea = () => typeof navigator === "undefined" || navigator.onLine !== false;

interface Xhr { estado: number; texto: string }

/** XMLHttpRequest y no fetch: es el único que informa el avance de una subida. */
function transferir(metodo: "PUT" | "POST", url: string, cuerpo: Blob | FormData, tipo: string | null, avance: (bytes: number, total: number) => void, senal: AbortSignal): Promise<Xhr> {
  return new Promise((resolver, rechazar) => {
    if (senal.aborted) return rechazar(new Cortado());
    const x = new XMLHttpRequest();
    const cancelar = () => x.abort();
    const listo = () => senal.removeEventListener("abort", cancelar);
    x.open(metodo, url);
    if (tipo) x.setRequestHeader("Content-Type", tipo);
    x.upload.onprogress = (e) => { if (e.lengthComputable) avance(e.loaded, e.total); };
    x.onload = () => { listo(); resolver({ estado: x.status, texto: x.responseText }); };
    x.onerror = () => { listo(); resolver({ estado: 0, texto: "" }); };
    x.onabort = () => { listo(); rechazar(new Cortado()); };
    senal.addEventListener("abort", cancelar);
    x.send(cuerpo);
  });
}

const leer = (texto: string): Respuesta => {
  try { return (JSON.parse(texto) ?? {}) as Respuesta; } catch { return {}; }
};
const sinRed = (): ResultadoEnvio => ({ ok: false, aviso: enLinea() ? NO_CONECTA : SIN_CONEXION });
const rechazada = (estado: number, j: Respuesta): ResultadoEnvio => ({ ok: false, aviso: j.aviso ?? (estado === 413 ? PESADO : FALLO), errores: j.errores });

async function pedirJson(url: string, cuerpo: object, senal: AbortSignal): Promise<{ estado: number; j: Respuesta }> {
  const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo), signal: senal });
  return { estado: r.status, j: leer(await r.text()) };
}

async function directo(p: PedidoEnvio, repetir: boolean): Promise<ResultadoEnvio> {
  const faltan = p.archivos.filter((f) => subidos.get(f)?.sucursal !== p.sucursal);
  if (faltan.length) {
    p.alAvanzar(0);
    const firma = await pedirJson("/api/local/reportes/subidas", { sucursal: p.sucursal, archivos: faltan.map((f) => ({ nombre: f.name, tipo: f.type, bytes: f.size })) }, p.senal);
    const urls = firma.j.subidas;
    if (!firma.j.ok || !urls || urls.length !== faltan.length) return rechazada(firma.estado, firma.j);

    const total = p.archivos.reduce((n, f) => n + f.size, 0) || 1;
    let hechos = total - faltan.reduce((n, f) => n + f.size, 0);
    // De a uno: en un celular, varias subidas a la vez se estorban y fallan más.
    for (const [i, f] of faltan.entries()) {
      p.alAvanzar(hechos / total);
      const r = await transferir("PUT", urls[i].url, f, urls[i].tipo, (n) => p.alAvanzar(Math.min(1, (hechos + n) / total)), p.senal);
      if (r.estado === 0 && !enLinea()) return { ok: false, aviso: SIN_CONEXION };
      if (r.estado < 200 || r.estado >= 300) return { ok: false, aviso: `Se cortó la subida de «${f.name}». Revisa tu conexión e intenta de nuevo.` };
      subidos.set(f, { sucursal: p.sucursal, clave: urls[i].clave });
      hechos += f.size;
    }
  }
  p.alAvanzar(null);
  const { estado, j } = await pedirJson(p.ruta, { ...p.campos, sucursal: p.sucursal, archivos: p.archivos.map((f) => ({ clave: subidos.get(f)!.clave, nombre: f.name })) }, p.senal);
  if (j.ok && j.folio) return { ok: true, folio: j.folio };
  if (j.resubir) {
    for (const f of p.archivos) subidos.delete(f);
    // La subida guardada ya no existe (pasó mucho tiempo): se sube otra vez sin molestar.
    if (j.motivo === "falta" && repetir) return directo(p, false);
  }
  return rechazada(estado, j);
}

async function enFormulario(p: PedidoEnvio): Promise<ResultadoEnvio> {
  const fd = new FormData();
  fd.set("sucursal", String(p.sucursal));
  for (const [k, v] of Object.entries(p.campos)) {
    if (Array.isArray(v)) for (const x of v) fd.append(k, x);
    else fd.set(k, v);
  }
  for (const f of p.archivos) fd.append("archivos", f, f.name);
  p.alAvanzar(p.archivos.length ? 0 : null);
  const r = await transferir("POST", p.ruta, fd, null, (n, total) => p.alAvanzar(n >= total ? null : n / total), p.senal);
  if (r.estado === 0) return sinRed();
  const j = leer(r.texto);
  return j.ok && j.folio ? { ok: true, folio: j.folio } : rechazada(r.estado, j);
}

export async function enviarReporte(p: PedidoEnvio): Promise<ResultadoEnvio> {
  if (!enLinea()) return { ok: false, aviso: SIN_CONEXION };
  try {
    return p.directa ? await directo(p, true) : await enFormulario(p);
  } catch (err) {
    if (p.senal.aborted || err instanceof Cortado) return { ok: false, aviso: CANCELADO };
    return sinRed();
  }
}
