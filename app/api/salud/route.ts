import { NextResponse } from "next/server";
import { consulta } from "@/lib/data/sql";
import { problemasDeEntorno } from "@/lib/env";
import { log } from "@/lib/log";

// Estado del servicio: dice si la aplicación llega a la base. Pública a
// propósito (sirve a un monitor externo), así que NO expone nada: ni nombre de
// servidor, ni base, ni versión, ni variables. Solo `{ ok: true | false }`.
// El detalle de un fallo va al log del servidor.
//
//   curl http://localhost:3000/api/salud   →   200 {"ok":true}   |   503 {"ok":false}
//
// Ejecuta un único `SELECT 1`. El resultado se recuerda unos segundos para que un
// monitor muy frecuente (o alguien insistiendo) no cargue la base.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VIGENCIA_MS = 5_000;
let ultimo: { ok: boolean; hasta: number } | null = null;

async function responde(): Promise<boolean> {
  const problemas = problemasDeEntorno();
  if (problemas.length > 0) {
    // Solo los NOMBRES de lo que falta (nunca valores) y solo al log.
    log.error("/api/salud: entorno incompleto", { problemas });
    return false;
  }
  try {
    const filas = await consulta<{ conexion: number }>("SELECT 1 AS conexion");
    return Number(filas[0]?.conexion) === 1;
  } catch (err) {
    log.error("/api/salud: la base no respondió", { err });
    return false;
  }
}

export async function GET() {
  const ahora = Date.now();
  if (!ultimo || ultimo.hasta <= ahora) ultimo = { ok: await responde(), hasta: ahora + VIGENCIA_MS };
  return NextResponse.json({ ok: ultimo.ok }, { status: ultimo.ok ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
