import "server-only";
import { log } from "@/lib/log";
import type { ArchivoGuardado } from "@/lib/dmc/servidor/tienda-escritura";
import {
  almacen, claveDefinitiva, leerClaveTemporal, nuevaClave, prefijoDefinitivo, type AlmacenDirecto, type DuenoClave,
} from "./almacen";
import { MAX_BYTES_ADJUNTO, detectarTipo, nombreSeguro, type TipoAdjunto } from "./tipos";

// Los archivos de un reporte, antes de la transacción. Por los dos caminos:
//
//   * multipart (disco): llegan en la petición, se comprueban y se guardan;
//   * subida directa (R2): el navegador ya los subió a claves temporales; aquí se
//     comprueba que sean de ESTA sesión, que existan, su tamaño y su tipo reales, y
//     se copian a la clave definitiva, que se vuelve a comprobar.
//
// En ambos el tipo lo deciden los primeros bytes. `descartar()` borra todo lo que quedó
// guardado cuando el reporte no se crea.

export type Motivo = "grande" | "tipo" | "falta" | "ajeno";

export const MENSAJE_ARCHIVO: Record<Motivo, string> = {
  grande: "Un archivo pesa más de 50 MB y no se pudo agregar.",
  tipo: "Solo fotos o videos (JPG, PNG, WebP, HEIC, MP4, MOV…). Revisa los archivos.",
  falta: "La subida de los archivos venció. Vuelve a enviar para subirlos de nuevo.",
  ajeno: "No pudimos reconocer los archivos subidos. Vuelve a enviar.",
};

export class ArchivoRechazado extends Error {
  constructor(readonly motivo: Motivo) {
    super(MENSAJE_ARCHIVO[motivo]);
    this.name = "ArchivoRechazado";
  }
}

export interface Recepcion {
  archivos: ArchivoGuardado[];
  /** El reporte no se creó: borra todo lo recibido. */
  descartar(): Promise<void>;
  /** El reporte se creó: borra lo que ya no se necesita. */
  confirmar(): Promise<void>;
}

const BYTES_DE_FIRMA = 64;

async function borrar(claves: string[]): Promise<void> {
  await Promise.all(claves.map((c) => almacen().eliminar(c).catch((err) => {
    // No rompe nada: lo temporal lo limpia la regla de ciclo de vida; lo demás queda anotado.
    log.warn("adjuntos.borrar", { err, clave: c });
  })));
}

export interface Leido { nombre: string; tipo: TipoAdjunto; datos: Uint8Array }

/** Archivos que llegaron en el formulario: comprueba tamaño y tipo real de todos, sin guardar nada. */
export async function leerFormulario(files: File[]): Promise<Leido[]> {
  const leidos: Leido[] = [];
  for (const f of files) {
    if (f.size > MAX_BYTES_ADJUNTO) throw new ArchivoRechazado("grande");
    const datos = new Uint8Array(await f.arrayBuffer());
    const tipo = detectarTipo(datos);
    if (!tipo) throw new ArchivoRechazado("tipo");
    leidos.push({ nombre: nombreSeguro(f.name, tipo.ext), tipo, datos });
  }
  return leidos;
}

export const SIN_ARCHIVOS: Recepcion = { archivos: [], descartar: async () => {}, confirmar: async () => {} };

export async function guardarLeidos(leidos: Leido[], clienteId: number, sucursalId: number): Promise<Recepcion> {
  if (!leidos.length) return SIN_ARCHIVOS;
  const archivos: ArchivoGuardado[] = [];
  const descartar = () => borrar(archivos.map((a) => a.clave));
  try {
    for (const x of leidos) {
      const clave = nuevaClave(clienteId, sucursalId, x.tipo.ext);
      await almacen().guardar(clave, x.datos, { mime: x.tipo.mime, nombre: x.nombre });
      archivos.push({ clave, nombre: x.nombre, mime: x.tipo.mime, bytes: x.datos.byteLength });
    }
  } catch (err) {
    await descartar();
    throw err;
  }
  return { archivos, descartar, confirmar: async () => {} };
}

export interface Subida { clave: string; nombre: string }

/** Las subidas de la petición, solo si TODAS son claves temporales de este dueño y no se repiten. */
export function identificarSubidas(subidas: Subida[], dueno: DuenoClave): (Subida & { uuid: string; prefijo: string })[] {
  const vistas = new Set<string>();
  return subidas.map((s) => {
    const id = leerClaveTemporal(s.clave, dueno);
    if (!id || vistas.has(id.uuid)) throw new ArchivoRechazado("ajeno");
    vistas.add(id.uuid);
    return { ...s, uuid: id.uuid, prefijo: prefijoDefinitivo(dueno, id.uuid) };
  });
}

/** Borra los objetos temporales de la petición que sí son de este dueño (nunca los ajenos). */
export async function descartarTemporales(subidas: Subida[], dueno: DuenoClave): Promise<void> {
  await borrar(subidas.map((s) => s.clave).filter((c) => leerClaveTemporal(c, dueno)));
}

async function comprobar(directo: AlmacenDirecto, clave: string): Promise<{ bytes: number; tipo: TipoAdjunto }> {
  const bytes = await directo.tamano(clave);
  if (bytes === null) throw new ArchivoRechazado("falta");
  if (bytes > MAX_BYTES_ADJUNTO) throw new ArchivoRechazado("grande");
  if (bytes === 0) throw new ArchivoRechazado("tipo");
  const inicio = await directo.inicio(clave, BYTES_DE_FIRMA);
  if (inicio === null) throw new ArchivoRechazado("falta");
  const tipo = detectarTipo(inicio);
  if (!tipo) throw new ArchivoRechazado("tipo");
  return { bytes, tipo };
}

/** Archivos que el navegador ya subió a R2. Ante cualquier fallo no queda nada de esta petición. */
export async function recibirSubidas(directo: AlmacenDirecto, subidas: Subida[], dueno: DuenoClave): Promise<Recepcion> {
  const definitivas: string[] = [];
  const temporales = () => descartarTemporales(subidas, dueno);
  const descartar = async () => { await borrar(definitivas); await temporales(); };
  try {
    const propias = identificarSubidas(subidas, dueno);
    // allSettled: no se limpia mientras quede una copia en curso que podría aparecer después.
    const resultados = await Promise.allSettled(propias.map(async (s): Promise<ArchivoGuardado> => {
      const previo = await comprobar(directo, s.clave);
      const nombre = nombreSeguro(s.nombre, previo.tipo.ext);
      const clave = claveDefinitiva(dueno, s.uuid, previo.tipo.ext);
      definitivas.push(clave);
      if (!(await directo.copiar(s.clave, clave, { mime: previo.tipo.mime, nombre }))) throw new ArchivoRechazado("falta");
      // La URL de subida sigue viva unos minutos: lo que vale es lo que quedó en la clave definitiva.
      const final = await comprobar(directo, clave);
      if (final.tipo.mime !== previo.tipo.mime) throw new ArchivoRechazado("tipo");
      return { clave, nombre, mime: final.tipo.mime, bytes: final.bytes };
    }));
    const fallo = resultados.find((r) => r.status === "rejected");
    if (fallo) throw fallo.reason;
    const archivos = resultados.map((r) => (r as PromiseFulfilledResult<ArchivoGuardado>).value);
    return { archivos, descartar, confirmar: temporales };
  } catch (err) {
    await descartar();
    throw err;
  }
}
