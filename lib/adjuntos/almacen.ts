import "server-only";
import { randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { carpetaAdjuntos } from "@/lib/env";
import { almacenEnR2 } from "./r2";
import { leerR2 } from "./r2-config";

// Almacenamiento de los archivos de los reportes, detrás de una interfaz: las rutas
// hablan solo con `AlmacenAdjuntos`. Hay dos implementaciones:
//
//   * Cloudflare R2 (variables R2_*): producción. El navegador sube directo con URLs
//     firmadas (en Vercel el cuerpo de una función no pasa de 4,5 MB).
//   * Una carpeta del servidor (ADJUNTOS_DIR): servidor propio. Los archivos viajan
//     en el formulario (multipart).
//
// La base guarda solo el registro (tickets.ticket_adjunto.almacen_clave).

export interface MetaObjeto { mime: string; nombre: string }

/** Lo que solo sabe hacer un almacenamiento de objetos con subida directa (R2). */
export interface AlmacenDirecto {
  /** URL para que el navegador haga PUT de ese objeto, con ese tipo y ese tamaño exactos. */
  firmarSubida(clave: string, mime: string, bytes: number): Promise<string>;
  /** URL corta para leer el objeto. */
  firmarDescarga(clave: string): Promise<string>;
  /** Tamaño real del objeto, o null si no existe. */
  tamano(clave: string): Promise<number | null>;
  /** Los primeros `n` bytes, o null si no existe. */
  inicio(clave: string, n: number): Promise<Uint8Array | null>;
  /** Copia dentro del almacenamiento, fijando tipo y nombre. false si el origen no existe. */
  copiar(origen: string, destino: string, meta: MetaObjeto): Promise<boolean>;
}

export interface Rango { desde: number; hasta: number }

export interface AlmacenAdjuntos {
  /** Guarda los bytes bajo `clave`. En disco no sobrescribe: si la clave existe, falla. */
  guardar(clave: string, datos: Uint8Array, meta?: MetaObjeto): Promise<void>;
  /** Borra lo guardado bajo `clave` (no falla si no existe). */
  eliminar(clave: string): Promise<void>;
  /** Solo disco: tamaño del archivo (null si no está) y su lectura por partes. */
  archivo?: {
    tamano(clave: string): Promise<number | null>;
    leer(clave: string, rango?: Rango): ReadableStream<Uint8Array>;
  };
  /** Solo almacenamiento de objetos. */
  directo?: AlmacenDirecto;
}

/** Claves permitidas: segmentos simples con letras, números, guion, guion bajo y punto. */
const CLAVE_VALIDA = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*\.[a-z0-9]{1,5}$/;

export const claveValida = (clave: string) => CLAVE_VALIDA.test(clave);

/** `c<cliente>/s<tienda>/<uuid>.<ext>`: el cliente y la tienda salen siempre de la sesión. */
export function nuevaClave(clienteId: number, sucursalId: number, ext: string): string {
  return `c${clienteId}/s${sucursalId}/${randomUUID()}.${ext}`;
}

// ── Subida directa: clave temporal y clave definitiva ───────────────────────
// Lo que sube el navegador queda bajo `tmp/` (una regla de ciclo de vida de R2 borra lo
// que nunca llegó a ser un reporte). Al crear el reporte se copia a su clave definitiva.

export interface DuenoClave { clienteId: number; sucursalId: number; cuentaId: number }

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const TEMPORAL = new RegExp(`^tmp/c([0-9]+)/s([0-9]+)/u([0-9]+)/(${UUID})\\.([a-z0-9]{1,5})$`);

export const nuevaClaveTemporal = (d: DuenoClave, ext: string) => `tmp/c${d.clienteId}/s${d.sucursalId}/u${d.cuentaId}/${randomUUID()}.${ext}`;

/** La identificación de una clave temporal, SOLO si es de ese cliente, esa tienda y esa cuenta. */
export function leerClaveTemporal(clave: string, d: DuenoClave): { uuid: string } | null {
  const m = TEMPORAL.exec(clave);
  if (!m || Number(m[1]) !== d.clienteId || Number(m[2]) !== d.sucursalId || Number(m[3]) !== d.cuentaId) return null;
  return { uuid: m[4] };
}

/** Con qué empiezan todas las claves definitivas nacidas de una misma subida. */
export const prefijoDefinitivo = (d: DuenoClave, uuid: string) => `c${d.clienteId}/s${d.sucursalId}/${uuid}-`;

/**
 * Clave definitiva de una subida. La cola al azar hace que dos envíos simultáneos de la
 * misma subida no compartan objeto: cada uno puede borrar el suyo sin tocar el del otro.
 */
export const claveDefinitiva = (d: DuenoClave, uuid: string, ext: string) => `${prefijoDefinitivo(d, uuid)}${randomUUID().slice(0, 8)}.${ext}`;

export function almacenEnDisco(raiz: string): AlmacenAdjuntos {
  const base = path.resolve(raiz);
  const ruta = (clave: string) => {
    if (!CLAVE_VALIDA.test(clave) || clave.includes("..")) throw new Error("Clave de adjunto no válida.");
    const destino = path.resolve(base, ...clave.split("/"));
    // Nunca fuera de la carpeta configurada.
    if (destino !== base && !destino.startsWith(base + path.sep)) throw new Error("Clave de adjunto fuera de la carpeta.");
    return destino;
  };
  return {
    async guardar(clave, datos) {
      const destino = ruta(clave);
      await mkdir(path.dirname(destino), { recursive: true });
      await writeFile(destino, datos, { flag: "wx" });
    },
    async eliminar(clave) {
      await rm(ruta(clave), { force: true });
    },
    archivo: {
      async tamano(clave) {
        try {
          const s = await stat(ruta(clave));
          return s.isFile() ? s.size : null;
        } catch (err) {
          if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
          throw err;
        }
      },
      leer(clave, rango) {
        const flujo = createReadStream(ruta(clave), rango ? { start: rango.desde, end: rango.hasta } : undefined);
        return Readable.toWeb(flujo) as ReadableStream<Uint8Array>;
      },
    },
  };
}

let doble: AlmacenAdjuntos | null = null;
/** Solo para pruebas. */
export function fijarAlmacen(a: AlmacenAdjuntos | null): void {
  if (process.env.NODE_ENV !== "test") throw new Error("fijarAlmacen es solo para pruebas.");
  doble = a;
}

/** ¿El navegador sube directo al almacenamiento? Lo preguntan las páginas con formulario. */
export const subidaDirecta = (): boolean => (doble ? !!doble.directo : leerR2(process.env).estado === "ok");

/** El almacenamiento vigente: R2 si está configurado; si no, la carpeta del servidor. */
export function almacen(): AlmacenAdjuntos {
  if (doble) return doble;
  const r2 = leerR2(process.env);
  // A medias no se cae al disco en silencio: los archivos terminarían donde nadie los busca.
  if (r2.estado === "mal") throw new Error(r2.problemas.join(" "));
  return r2.estado === "ok" ? almacenEnR2(r2.config) : almacenEnDisco(carpetaAdjuntos());
}
