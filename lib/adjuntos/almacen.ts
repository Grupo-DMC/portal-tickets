import "server-only";
import { randomUUID } from "node:crypto";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { carpetaAdjuntos } from "@/lib/env";

// Almacenamiento de los archivos de los reportes, detrás de una interfaz: las
// pantallas y las rutas hablan solo con `AlmacenAdjuntos`. Hoy se guardan en una
// carpeta del servidor (ADJUNTOS_DIR). Para pasar a un servicio en la nube se
// escribe otra implementación y se cambia `almacen()`; nada más se toca.
//
// La base guarda solo el registro (tickets.ticket_adjunto.almacen_clave).

export interface AlmacenAdjuntos {
  /** Guarda los bytes bajo `clave`. No sobrescribe: si la clave existe, falla. */
  guardar(clave: string, datos: Uint8Array): Promise<void>;
  /** Borra lo guardado bajo `clave` (no falla si no existe). */
  eliminar(clave: string): Promise<void>;
}

/** Claves permitidas: segmentos simples con letras, números, guion, guion bajo y punto. */
const CLAVE_VALIDA = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+)*\.[a-z0-9]{1,5}$/;

/** `c<cliente>/s<tienda>/<uuid>.<ext>`: el cliente y la tienda salen siempre de la sesión. */
export function nuevaClave(clienteId: number, sucursalId: number, ext: string): string {
  return `c${clienteId}/s${sucursalId}/${randomUUID()}.${ext}`;
}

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
  };
}

let doble: AlmacenAdjuntos | null = null;
/** Solo para pruebas. */
export function fijarAlmacen(a: AlmacenAdjuntos | null): void {
  if (process.env.NODE_ENV !== "test") throw new Error("fijarAlmacen es solo para pruebas.");
  doble = a;
}

/** El almacenamiento vigente. */
export const almacen = (): AlmacenAdjuntos => doble ?? almacenEnDisco(carpetaAdjuntos());
