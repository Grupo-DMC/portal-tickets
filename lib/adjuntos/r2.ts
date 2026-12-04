import "server-only";
import { AwsClient } from "aws4fetch";
import type { AlmacenAdjuntos, MetaObjeto } from "./almacen";
import type { ConfigR2 } from "./r2-config";
import { disposicion } from "./tipos";

// Cloudflare R2 por su API compatible con S3, firmada con aws4fetch (AWS SigV4).
//
//   * El navegador sube DIRECTO a R2 con una URL firmada para un solo objeto, que
//     vence en minutos y que además firma Content-Type y Content-Length: con ella no
//     se puede subir otro tipo ni otro tamaño del declarado.
//   * La función nunca recibe el archivo: solo firma y después comprueba (tamaño,
//     primeros bytes) y copia el objeto a su clave definitiva, para la que jamás
//     se entrega una URL de escritura.
//   * El bucket es privado: se lee solo con URLs firmadas cortas.

/** Segundos que vive la URL de subida: alcanza para 50 MB con una conexión de celular. */
export const VENCE_SUBIDA = 900;
/** Segundos que vive la URL de descarga (la que recibe quien ya pasó la autorización). */
export const VENCE_DESCARGA = 300;

export class ErrorAlmacen extends Error {
  constructor(operacion: string, readonly estado: number) {
    super(`R2 respondió ${estado} al ${operacion}.`);
    this.name = "ErrorAlmacen";
  }
}

export function almacenEnR2(c: ConfigR2): AlmacenAdjuntos {
  const cliente = new AwsClient({ accessKeyId: c.accessKeyId, secretAccessKey: c.secretAccessKey, service: "s3", region: "auto" });
  const urlDe = (clave: string) => `${c.origen}/${c.bucket}/${clave.split("/").map(encodeURIComponent).join("/")}`;

  /** Petición firmada en cabeceras. Un reintento ante 5xx o un corte de red; nunca los 10 de aws4fetch. */
  async function pedir(clave: string, init: RequestInit & { headers?: Record<string, string> }): Promise<Response> {
    for (let intento = 0; ; intento++) {
      try {
        const r = await fetch(await cliente.sign(urlDe(clave), { ...init, aws: { service: "s3", region: "auto" } }));
        if (r.status < 500 || intento >= 1) return r;
      } catch (err) {
        if (intento >= 1) throw err;
      }
    }
  }

  async function presignar(clave: string, segundos: number, init: { method: string; headers?: Record<string, string> }): Promise<string> {
    const u = new URL(urlDe(clave));
    // Debe ir en la URL antes de firmar: si no, aws4fetch pone 24 horas.
    u.searchParams.set("X-Amz-Expires", String(segundos));
    // allHeaders: sin esto aws4fetch deja Content-Type y Content-Length fuera de la firma.
    const r = await cliente.sign(u.toString(), { ...init, aws: { service: "s3", region: "auto", signQuery: true, allHeaders: true } });
    return r.url;
  }

  const cabecerasDe = (meta: MetaObjeto) => ({ "content-type": meta.mime, "content-disposition": disposicion(meta.mime, meta.nombre) });

  return {
    async guardar(clave, datos, meta) {
      const r = await pedir(clave, { method: "PUT", headers: meta ? cabecerasDe(meta) : {}, body: datos as BodyInit });
      if (!r.ok) throw new ErrorAlmacen("guardar", r.status);
    },
    async eliminar(clave) {
      const r = await pedir(clave, { method: "DELETE" });
      if (!r.ok && r.status !== 404) throw new ErrorAlmacen("borrar", r.status);
    },
    directo: {
      firmarSubida: (clave, mime, bytes) => presignar(clave, VENCE_SUBIDA, { method: "PUT", headers: { "content-type": mime, "content-length": String(bytes) } }),
      firmarDescarga: (clave) => presignar(clave, VENCE_DESCARGA, { method: "GET" }),
      async tamano(clave) {
        const r = await pedir(clave, { method: "HEAD" });
        if (r.status === 404) return null;
        if (!r.ok) throw new ErrorAlmacen("consultar", r.status);
        const n = Number(r.headers.get("content-length"));
        if (!Number.isSafeInteger(n) || n < 0) throw new ErrorAlmacen("consultar el tamaño", r.status);
        return n;
      },
      async inicio(clave, n) {
        const r = await pedir(clave, { method: "GET", headers: { range: `bytes=0-${n - 1}` } });
        if (r.status === 404) return null;
        // 416: el objeto está vacío.
        if (r.status === 416) return new Uint8Array();
        if (r.status !== 206 && r.status !== 200) throw new ErrorAlmacen("leer", r.status);
        return new Uint8Array(await r.arrayBuffer()).subarray(0, n);
      },
      async copiar(origen, destino, meta) {
        const r = await pedir(destino, {
          method: "PUT",
          headers: { "x-amz-copy-source": `/${c.bucket}/${origen}`, "x-amz-metadata-directive": "REPLACE", ...cabecerasDe(meta) },
        });
        if (r.status === 404) return false;
        // S3 puede responder 200 con un error en el cuerpo de la copia.
        const cuerpo = await r.text();
        if (!r.ok || /<Error>/.test(cuerpo)) throw new ErrorAlmacen("copiar", r.status);
        return true;
      },
    },
  };
}
