import { NextResponse } from "next/server";
import { adjuntoVisible, type AdjuntoGuardado } from "@/lib/adjuntos/acceso";
import { almacen, claveValida, type Rango } from "@/lib/adjuntos/almacen";
import { MIMES_PERMITIDOS, disposicion } from "@/lib/adjuntos/tipos";
import { getSesion } from "@/lib/auth";
import { MENSAJE_BASE_NO_RESPONDE, esBaseNoDisponible } from "@/lib/db/errores";
import { log } from "@/lib/log";

// GET /api/adjuntos/{id}: una foto o video de un ticket, solo para quien puede verlo
// (lib/adjuntos/acceso.ts). Con R2 redirige a una URL firmada que vence en minutos;
// con la carpeta del servidor transmite el archivo (admite rangos, para los videos).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PRIVADO = "private, no-store";
const texto = (mensaje: string, status: number) =>
  new NextResponse(mensaje, { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": PRIVADO, "X-Content-Type-Options": "nosniff" } });
const noEncontrado = () => texto("No encontramos ese archivo.", 404);

/** Un solo rango «bytes=a-b», «bytes=a-» o «bytes=-n». null: sin rango; "fuera": no se puede cumplir. */
function leerRango(cabecera: string | null, total: number): Rango | null | "fuera" {
  const m = cabecera && /^bytes=(\d*)-(\d*)$/.exec(cabecera.trim());
  if (!m || (!m[1] && !m[2])) return null;
  if (!m[1]) {
    const n = Number(m[2]);
    return n > 0 && total > 0 ? { desde: Math.max(0, total - n), hasta: total - 1 } : "fuera";
  }
  const desde = Number(m[1]);
  const hasta = m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
  return desde < total && desde <= hasta ? { desde, hasta } : "fuera";
}

async function entregar(req: Request, a: AdjuntoGuardado): Promise<Response> {
  if (!claveValida(a.clave)) return noEncontrado();
  const donde = almacen();
  if (donde.directo) {
    return new NextResponse(null, {
      status: 302,
      headers: { Location: await donde.directo.firmarDescarga(a.clave), "Cache-Control": PRIVADO, "Referrer-Policy": "no-referrer" },
    });
  }
  const total = donde.archivo ? await donde.archivo.tamano(a.clave) : null;
  if (!donde.archivo || total === null) return noEncontrado();
  const rango = leerRango(req.headers.get("range"), total);
  if (rango === "fuera") return new NextResponse(null, { status: 416, headers: { "Content-Range": `bytes */${total}`, "Cache-Control": PRIVADO } });
  const mime = (MIMES_PERMITIDOS as readonly string[]).includes(a.mime) ? a.mime : "application/octet-stream";
  const headers: Record<string, string> = {
    "Content-Type": mime,
    "Content-Disposition": disposicion(mime, a.nombre),
    "Content-Length": String(rango ? rango.hasta - rango.desde + 1 : total),
    "Accept-Ranges": "bytes",
    "Cache-Control": PRIVADO,
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
    ...(rango ? { "Content-Range": `bytes ${rango.desde}-${rango.hasta}/${total}` } : {}),
  };
  const cuerpo = total === 0 ? null : donde.archivo.leer(a.clave, rango ?? undefined);
  return new NextResponse(cuerpo, { status: rango ? 206 : 200, headers });
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const sesion = await getSesion();
  if (!sesion) return texto("Tu sesión terminó. Vuelve a ingresar.", 401);
  const { id } = await params;
  if (!/^[1-9]\d{0,14}$/.test(id)) return noEncontrado();
  let adjunto: AdjuntoGuardado | null;
  try {
    adjunto = await adjuntoVisible(sesion, Number(id));
  } catch (err) {
    if (esBaseNoDisponible(err)) return texto(MENSAJE_BASE_NO_RESPONDE, 503);
    // La redirección de exigirAdmin se deja pasar.
    if ((err as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw err;
    log.error("adjuntos.ver", { err, usuarioId: sesion.usuario.idReal });
    return texto("No se pudo abrir el archivo. Intenta de nuevo.", 500);
  }
  if (!adjunto) return noEncontrado();
  try {
    return await entregar(req, adjunto);
  } catch (err) {
    log.error("adjuntos.entregar", { err, usuarioId: sesion.usuario.idReal });
    return texto("No se pudo abrir el archivo. Intenta de nuevo.", 500);
  }
}
