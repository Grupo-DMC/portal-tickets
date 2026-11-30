import { NextResponse } from "next/server";
import { almacen, nuevaClave } from "@/lib/adjuntos/almacen";
import { MAX_ADJUNTOS, MAX_BYTES_ADJUNTO, detectarTipo, nombreSeguro } from "@/lib/adjuntos/tipos";
import { getSesion } from "@/lib/auth";
import { MENSAJE_BASE_NO_RESPONDE, esBaseNoDisponible } from "@/lib/db/errores";
import { log } from "@/lib/log";
import { MENSAJES, validarReporte, type ErroresReporte } from "@/lib/dmc/reporte";
import { sucursalesDe, alcanceTienda, type SesionTienda } from "@/lib/dmc/servidor/tienda";
import { ReporteInvalido, crearReporteEnBd, type ArchivoGuardado } from "@/lib/dmc/servidor/tienda-escritura";

// POST /api/local/reportes (multipart): crea el reporte de una falla desde el portal de
// tienda, con sus fotos y videos. Es una ruta y no una Server Action porque el cuerpo
// puede pesar hasta 6 × 50 MB: proxy.ts no la intercepta (su copia del cuerpo se
// cortaría a los 10 MB), así que aquí se comprueba la sesión, el origen y el tamaño.
//
//   * Solo cuentas CLIENTE_TIENDA. La tienda del formulario se valida contra las
//     asignadas a la cuenta en la base; el cliente sale SIEMPRE de la sesión.
//   * El tipo de cada archivo se decide por sus primeros bytes, no por la extensión.
//   * Los archivos se guardan antes de la transacción; si ésta falla, se borran.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LIMITE_CUERPO = MAX_ADJUNTOS * MAX_BYTES_ADJUNTO + 2 * 1024 * 1024;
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
  if (!mismoOrigen(req)) return json({ ok: false, aviso: "Petición no permitida." }, 403);
  const sesion = await getSesion();
  const u = sesion?.usuario;
  if (!sesion || !u || u.tipo !== "cliente" || u.clienteId === null || !u.roles.includes("CLIENTE_TIENDA")) {
    return json({ ok: false, aviso: "Tu sesión terminó. Vuelve a ingresar." }, 401);
  }
  const largo = Number(req.headers.get("content-length") ?? 0);
  if (largo > LIMITE_CUERPO) return json({ ok: false, aviso: "Los archivos pesan demasiado. Máximo 6 archivos de 50 MB." }, 413);

  const guardados: ArchivoGuardado[] = [];
  try {
    const f = await req.formData();
    const archivos = f.getAll("archivos").filter((x): x is File => typeof x !== "string" && x.size > 0);
    const v = validarReporte(
      {
        sucursal: f.get("sucursal"), equipo: f.get("equipo"), tipos: f.getAll("tipos"), urgencia: f.get("urgencia"), desde: f.get("desde"),
        descripcion: f.get("descripcion"), nombre: f.get("nombre"), telefono: f.get("telefono"), anterior: f.get("anterior"),
      },
      archivos.length,
    );
    const errores: ErroresReporte = v.ok ? {} : { ...v.errores };

    // Cada archivo: tamaño y tipo REAL (por sus primeros bytes).
    const leidos: { nombre: string; tipo: NonNullable<ReturnType<typeof detectarTipo>>; datos: Uint8Array }[] = [];
    for (const a of archivos.slice(0, MAX_ADJUNTOS)) {
      if (a.size > MAX_BYTES_ADJUNTO) { errores.ev = "Un archivo pesa más de 50 MB y no se pudo agregar."; break; }
      const datos = new Uint8Array(await a.arrayBuffer());
      const tipo = detectarTipo(datos);
      if (!tipo) { errores.ev = "Solo fotos o videos (JPG, PNG, WebP, HEIC, MP4, MOV…). Revisa los archivos."; break; }
      leidos.push({ nombre: nombreSeguro(a.name, tipo.ext), tipo, datos });
    }
    if (!v.ok || Object.keys(errores).length) return json({ ok: false, errores, aviso: "Revisa los datos del reporte." }, 422);

    // La tienda: una de las asignadas a la cuenta (leídas de la base ahora mismo).
    const asignadas = await sucursalesDe({ clienteId: u.clienteId, usuario: u });
    const tienda = asignadas.find((s) => s.id === v.datos.sucursal);
    if (!tienda) return json({ ok: false, errores: { eq: "Esa tienda no está en tu cuenta. Recarga la página." } satisfies ErroresReporte, aviso: "Tienda no válida." }, 403);
    const alcance = alcanceTienda({ ...sesion, clienteId: u.clienteId, asignadas: u.sucursales } satisfies SesionTienda, tienda.id);

    for (const x of leidos) {
      const clave = nuevaClave(u.clienteId, tienda.id, x.tipo.ext);
      await almacen().guardar(clave, x.datos);
      guardados.push({ clave, nombre: x.nombre, mime: x.tipo.mime, bytes: x.datos.byteLength });
    }
    const folio = await crearReporteEnBd(alcance, v.datos, guardados);
    return json({ ok: true, folio }, 201);
  } catch (err) {
    // El reporte no se creó: no deben quedar archivos huérfanos.
    await Promise.all(guardados.map((g) => almacen().eliminar(g.clave).catch(() => {})));
    if (err instanceof ReporteInvalido) return json({ ok: false, errores: { eq: MENSAJES.eq }, aviso: "El equipo no es de esta tienda." }, 422);
    if (esBaseNoDisponible(err)) return json({ ok: false, aviso: MENSAJE_BASE_NO_RESPONDE }, 503);
    log.error("local.reportes", { err, usuarioId: u.idReal });
    return json({ ok: false, aviso: "No se pudo enviar el reporte. Intenta de nuevo en unos segundos." }, 500);
  }
}
