// Dobles del subagente «formulario»: las consultas de adjuntos que agrega a la base
// falsa y un Cloudflare R2 en memoria que responde por `fetch` (sin red).

import type { BaseFalsa, Mundo } from "./base-falsa";

/** Las tiendas que deja ver el texto de la consulta (@cliente, @sucursales, @sucursal). */
function visibles(m: Mundo, p: Record<string, unknown>, texto: string): Set<number> {
  let s = m.sucursales.filter((x) => x.cliente_id === Number(p.cliente));
  if (texto.includes("@sucursales")) {
    const asignadas = new Set<number>(JSON.parse(String(p.sucursales)));
    s = s.filter((x) => asignadas.has(x.id));
  }
  if (/s\.id\s*=\s*@sucursal\b/.test(texto)) s = s.filter((x) => x.id === Number(p.sucursal));
  return new Set(s.map((x) => x.id));
}

const ticketDe = (m: Mundo, id: number) => m.tickets.find((t) => t.id === id);

export function registrarFormulario(base: BaseFalsa): BaseFalsa {
  return base.registrar({
    "adjunto.usado": {
      ambito: "cliente",
      fn(p, m, texto) {
        const vis = visibles(m, p, texto);
        const prefijos = Object.entries(p).filter(([k]) => /^subida\d+$/.test(k)).map(([, v]) => String(v).replace(/%$/, ""));
        return m.adjuntos.flatMap((a) => {
          const t = ticketDe(m, a.ticket_id);
          if (!t || !vis.has(t.sucursal_id) || !a.almacen_clave || !prefijos.some((x) => a.almacen_clave!.startsWith(x))) return [];
          return [{ clave: a.almacen_clave, folio: t.folio, cuenta: t.creado_por_cliente }];
        });
      },
    },
    // v_ticket_adjunto_cliente: sin los adjuntos de una nota interna.
    "descarga.cliente": {
      ambito: "cliente",
      fn(p, m, texto) {
        const vis = visibles(m, p, texto);
        const a = m.adjuntos.find((x) => x.id === Number(p.adjunto));
        const t = a && ticketDe(m, a.ticket_id);
        if (!a || !t || !vis.has(t.sucursal_id)) return [];
        if (a.comentario_id !== null && m.comentarios.find((c) => c.id === a.comentario_id)?.interno !== false) return [];
        return [{ nombre: a.nombre, mime: a.mime, clave: a.almacen_clave }];
      },
    },
    "descarga.mesa": {
      ambito: "admin",
      fn(p, m) {
        const a = m.adjuntos.find((x) => x.id === Number(p.adjunto));
        return a && ticketDe(m, a.ticket_id) ? [{ nombre: a.nombre, mime: a.mime, clave: a.almacen_clave }] : [];
      },
    },
  });
}

export const R2_PRUEBA = {
  R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
  R2_ACCESS_KEY_ID: "clave-de-acceso-de-prueba",
  R2_SECRET_ACCESS_KEY: "secreto-de-prueba-solo-para-tests",
  R2_BUCKET: "adjuntos-prueba",
};
export const ORIGEN_R2 = `https://${R2_PRUEBA.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`;

export interface Objeto { datos: Uint8Array; tipo: string | null; disposicion: string | null }

/**
 * R2 en memoria. Solo acepta peticiones firmadas (cabecera Authorization SigV4) al bucket
 * de prueba; anota cada una. `fallarCopia` hace fallar la próxima copia.
 */
export class R2Falso {
  objetos = new Map<string, Objeto>();
  peticiones: { metodo: string; clave: string }[] = [];
  fallarCopia = false;

  /** Lo que haría el navegador con la URL firmada. */
  subir(clave: string, datos: Uint8Array, tipo = "image/png") {
    this.objetos.set(clave, { datos, tipo, disposicion: null });
  }

  fetch = async (entrada: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const req = entrada instanceof Request ? entrada : new Request(entrada, init);
    const u = new URL(req.url);
    if (u.origin !== ORIGEN_R2) throw new Error(`Petición inesperada a ${u.origin}`);
    if (!/^AWS4-HMAC-SHA256 Credential=clave-de-acceso-de-prueba\/\d{8}\/auto\/s3\/aws4_request/.test(req.headers.get("authorization") ?? "")) {
      return new Response("<Error><Code>AccessDenied</Code></Error>", { status: 403 });
    }
    const prefijo = `/${R2_PRUEBA.R2_BUCKET}/`;
    if (!u.pathname.startsWith(prefijo)) return new Response("", { status: 404 });
    const clave = decodeURIComponent(u.pathname.slice(prefijo.length));
    this.peticiones.push({ metodo: req.method, clave });
    const o = this.objetos.get(clave);
    switch (req.method) {
      case "HEAD":
        return o ? new Response(null, { status: 200, headers: { "content-length": String(o.datos.byteLength) } }) : new Response(null, { status: 404 });
      case "GET": {
        if (!o) return new Response("", { status: 404 });
        const m = /^bytes=(\d+)-(\d+)$/.exec(req.headers.get("range") ?? "");
        if (!m) return new Response(o.datos as BodyInit, { status: 200 });
        if (!o.datos.byteLength) return new Response("", { status: 416 });
        return new Response(o.datos.slice(Number(m[1]), Number(m[2]) + 1) as BodyInit, { status: 206 });
      }
      case "DELETE":
        this.objetos.delete(clave);
        return new Response(null, { status: 204 });
      case "PUT": {
        const origen = req.headers.get("x-amz-copy-source");
        if (origen) {
          if (this.fallarCopia) { this.fallarCopia = false; return new Response("<Error><Code>InternalError</Code></Error>", { status: 200 }); }
          const src = this.objetos.get(origen.slice(prefijo.length));
          if (!src) return new Response("<Error><Code>NoSuchKey</Code></Error>", { status: 404 });
          this.objetos.set(clave, { datos: src.datos, tipo: req.headers.get("content-type"), disposicion: req.headers.get("content-disposition") });
          return new Response("<CopyObjectResult></CopyObjectResult>", { status: 200 });
        }
        this.objetos.set(clave, { datos: new Uint8Array(await req.arrayBuffer()), tipo: req.headers.get("content-type"), disposicion: req.headers.get("content-disposition") });
        return new Response(null, { status: 200 });
      }
      default:
        return new Response("", { status: 405 });
    }
  };
}
