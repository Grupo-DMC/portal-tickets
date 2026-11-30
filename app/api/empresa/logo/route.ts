import { NextResponse } from "next/server";
import { getSesion } from "@/lib/auth";
import { esBaseNoDisponible } from "@/lib/db/errores";
import { leerLogo } from "@/lib/dmc/servidor/logo";
import { log } from "@/lib/log";

// GET /api/empresa/logo: el logo de la empresa de la SESIÓN (sin parámetros: no hay
// forma de pedir el de otra). 404 si la empresa no tiene logo cargado.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MIMES = new Set(["image/png", "image/jpeg", "image/webp"]);

export async function GET() {
  const sesion = await getSesion();
  if (!sesion || sesion.usuario.tipo !== "cliente" || sesion.usuario.clienteId === null) {
    return new NextResponse(null, { status: 404 });
  }
  try {
    const logo = await leerLogo(sesion.usuario.clienteId);
    if (!logo || !MIMES.has(logo.mime)) return new NextResponse(null, { status: 404 });
    return new NextResponse(new Uint8Array(logo.contenido), {
      headers: { "Content-Type": logo.mime, "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline" },
    });
  } catch (err) {
    if (!esBaseNoDisponible(err)) log.error("logo", { err });
    return new NextResponse(null, { status: 503 });
  }
}
