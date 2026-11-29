import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { DOMINIOS_PENDIENTES } from "@/lib/data/pendientes";
import { describirDestinoSql } from "@/lib/db/config";
import { getPool } from "@/lib/db/pool";
import { esquema as esquemaVigente } from "@/lib/db/esquema";
import { enProduccion, env, fuenteDatos, problemasDeEntorno } from "@/lib/env";
import { log } from "@/lib/log";

// Diagnóstico del despliegue: dice si la app llega a SQL Server sin exigir un
// inicio de sesión (que es justo lo que falla cuando la base no responde).
//
// Requiere HEALTHCHECK_TOKEN. Sin esa variable la ruta no existe: nunca debe
// quedar abierta, porque revela host y nombre de la base de datos.
//
//   curl -H "Authorization: Bearer $HEALTHCHECK_TOKEN" https://<app>/api/salud
//
// Solo ejecuta SELECT: el portal no escribe en la base.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function autorizado(req: NextRequest, esperado: string): boolean {
  const cabecera = req.headers.get("authorization") ?? "";
  const recibido = cabecera.startsWith("Bearer ") ? cabecera.slice(7) : "";
  const a = Buffer.from(recibido);
  const b = Buffer.from(esperado);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function GET(req: NextRequest) {
  const esperado = env("HEALTHCHECK_TOKEN");
  if (!esperado) return new NextResponse(null, { status: 404 });
  if (!autorizado(req, esperado)) return new NextResponse(null, { status: 401 });

  const entorno = enProduccion ? "produccion" : "desarrollo";

  const problemas = problemasDeEntorno();
  if (problemas.length > 0) {
    log.error("/api/salud: entorno incompleto", { problemas });
    // Se dicen los NOMBRES de lo que falta (nunca valores) para poder corregirlo.
    return NextResponse.json({ ok: false, entorno, error: "Configuración incompleta.", problemas }, { status: 503 });
  }

  // Con datos de demostración no hay base que comprobar.
  if (fuenteDatos() === "mock") {
    return NextResponse.json({ ok: true, entorno, fuente: "mock", aviso: "Datos de demostración: no se consulta ninguna base." });
  }

  const inicio = Date.now();
  try {
    const pool = await getPool();
    const r = await pool.request().query<{ conexion: number }>("SELECT 1 AS conexion");
    return NextResponse.json({
      ok: r.recordset[0]?.conexion === 1,
      entorno,
      fuente: "db",
      modo: "solo-lectura",
      destino: describirDestinoSql(),
      latenciaMs: Date.now() - inicio,
      sesionFirmada: Boolean(env("SESSION_SECRET")),
      esquema: { tecnico: esquemaVigente("tecnico"), clientes: esquemaVigente("clientes"), seguridad: esquemaVigente("seguridad") },
      pendientes: DOMINIOS_PENDIENTES,
    });
  } catch (err) {
    log.error("/api/salud: no se pudo consultar SQL Server", { err });
    return NextResponse.json(
      { ok: false, entorno, fuente: "db", destino: describirDestinoSql(), latenciaMs: Date.now() - inicio, error: "No se pudo consultar SQL Server. Revisa el log del despliegue." },
      { status: 503 },
    );
  }
}
