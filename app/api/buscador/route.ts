import { NextResponse } from "next/server";
import { esBaseNoDisponible } from "@/lib/db/errores";
import { armarIndice } from "@/lib/dmc/buscador";
import { alcanceDelPortal } from "@/lib/dmc/servidor/avisos";
import { datosDe } from "@/lib/dmc/servidor/datos";
import { alcanceVista, vistaParaLeer } from "@/lib/dmc/servidor/vista";
import { log } from "@/lib/log";

// GET /api/buscador: el índice del buscador de la barra para la cuenta de la SESIÓN
// (sin parámetros). Sale de la misma lectura acotada del portal (solo sus tiendas,
// sin notas internas) y lleva únicamente lo que se busca y se muestra. Un admin con
// «Ver como cliente» (lib/dmc/servidor/vista.ts) recibe el índice de ESE cliente: es
// solo lectura y la vista se vuelve a validar contra la sesión.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const json = (cuerpo: object, status: number) => NextResponse.json(cuerpo, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  try {
    let alcance = await alcanceDelPortal();
    if (!alcance) {
      const v = await vistaParaLeer("cliente");
      if (v) alcance = alcanceVista(v);
    }
    if (!alcance) return json({ ok: false }, 401);
    return json({ ok: true, indice: armarIndice(await datosDe(alcance)) }, 200);
  } catch (err) {
    if (!esBaseNoDisponible(err)) log.error("buscador", { err });
    return json({ ok: false }, 503);
  }
}
