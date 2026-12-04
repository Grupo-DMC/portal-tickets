import { NextResponse } from "next/server";
import { esBaseNoDisponible } from "@/lib/db/errores";
import { alcanceDelPortal, ponerAlDia } from "@/lib/dmc/servidor/avisos";
import { log } from "@/lib/log";

// POST /api/avisos: pone al día los avisos de plazo y devuelve la campanita de la
// cuenta de la SESIÓN (sin parámetros: no hay forma de pedir la de otra).
//
// Es una ruta y no una Server Action porque la pantalla la consulta cada cierto rato:
// una Server Action que coincide con la renovación de la cookie (proxy.ts) vuelve a
// dibujar la página entera, con todas sus consultas.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (cuerpo: object, status: number) => NextResponse.json(cuerpo, { status, headers: { "Cache-Control": "no-store" } });

/** Rechaza una petición que no viene de esta misma página (defensa extra a SameSite=Lax). */
function mismoOrigen(req: Request): boolean {
  const origen = req.headers.get("origin");
  if (!origen) return true; // no es un navegador entre sitios
  try {
    return new URL(origen).host === (req.headers.get("x-forwarded-host") ?? req.headers.get("host"));
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  if (!mismoOrigen(req)) return json({ ok: false }, 403);
  try {
    const alcance = await alcanceDelPortal();
    if (!alcance) return json({ ok: false }, 401);
    return json({ ok: true, vista: await ponerAlDia(alcance) }, 200);
  } catch (err) {
    if (!esBaseNoDisponible(err)) log.error("avisos", { err });
    return json({ ok: false }, 503);
  }
}
