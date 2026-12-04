import "server-only";
import { NextResponse } from "next/server";
import { getSesion } from "@/lib/auth";
import { MENSAJE_BASE_NO_RESPONDE, esBaseNoDisponible } from "@/lib/db/errores";
import { MENSAJES, MENSAJES_SOLICITUD, validarReporte, validarSolicitud, type CamposReporte, type EntradaReporte } from "@/lib/dmc/reporte";
import { AdjuntosYaUsados, ReporteInvalido, crearReporteEnBd, subidasUsadas, type Origen, type SubidaUsada } from "@/lib/dmc/servidor/tienda-escritura";
import type { Alcance } from "@/lib/dmc/portal";
import { log } from "@/lib/log";
import { alcanceParaReportar, puedeReportar, reportante, type Reportante } from "./acceso";
import { almacen, nuevaClaveTemporal } from "./almacen";
import {
  ArchivoRechazado, MENSAJE_ARCHIVO, SIN_ARCHIVOS, descartarTemporales, guardarLeidos, identificarSubidas, leerFormulario,
  recibirSubidas, type Leido, type Recepcion, type Subida,
} from "./recepcion";
import { EXTENSION_DE, MAX_ADJUNTOS, MAX_BYTES_ADJUNTO, tipoDeclarado } from "./tipos";

// Ingreso de un reporte (portal de tienda y «Nueva solicitud» del portal del cliente) y
// firma de las subidas directas. Estas rutas viven bajo /api/local/reportes, que
// proxy.ts no intercepta (su copia del cuerpo se cortaría a los 10 MB): aquí se
// comprueban la sesión, el origen, el tamaño y los permisos.
//
// El cuerpo es:
//   * multipart/form-data con los archivos (carpeta del servidor), o
//   * JSON con las claves ya subidas a R2: { …campos, archivos: [{ clave, nombre }] }.
//
// En la respuesta, `resubir: true` significa que las subidas ya no sirven (se borraron):
// la pantalla debe volver a subirlas (con motivo "falta" lo hace sola una vez). Sin esa
// marca, puede reintentar con las mismas.

const LIMITE_CUERPO = MAX_ADJUNTOS * MAX_BYTES_ADJUNTO + 2 * 1024 * 1024;
const LIMITE_JSON = 64 * 1024;

const json = (cuerpo: object, status: number) => NextResponse.json(cuerpo, { status, headers: { "Cache-Control": "no-store" } });

const SIN_SESION = "Tu sesión terminó. Vuelve a ingresar.";
const SIN_PERMISO = "Tu cuenta no puede ingresar solicitudes.";
const TIENDA_AJENA = "Esa tienda no está en tu cuenta. Recarga la página.";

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

const esJson = (req: Request) => (req.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json");
const largo = (req: Request) => Number(req.headers.get("content-length") ?? 0);

/** Un objeto JSON de un cuerpo acotado, o null. */
async function leerJson(req: Request): Promise<Record<string, unknown> | null> {
  if (largo(req) > LIMITE_JSON) return null;
  const texto = await req.text();
  if (texto.length > LIMITE_JSON) return null;
  try {
    const x: unknown = JSON.parse(texto);
    return typeof x === "object" && x !== null && !Array.isArray(x) ? (x as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const cadena = (v: unknown): string | null => (typeof v === "string" ? v : typeof v === "number" ? String(v) : null);

interface Cuerpo { campos: CamposReporte; files: File[]; subidas: Subida[] }

async function leerCuerpo(req: Request): Promise<Cuerpo | Response> {
  if (!esJson(req)) {
    if (largo(req) > LIMITE_CUERPO) return json({ ok: false, aviso: "Los archivos pesan demasiado. Máximo 6 archivos de 50 MB." }, 413);
    const f = await req.formData().catch(() => null);
    if (!f) return json({ ok: false, aviso: "No se pudo leer el envío. Intenta de nuevo." }, 400);
    return {
      campos: {
        sucursal: f.get("sucursal"), equipo: f.get("equipo"), tipos: f.getAll("tipos"), urgencia: f.get("urgencia"), desde: f.get("desde"),
        descripcion: f.get("descripcion"), nombre: f.get("nombre"), telefono: f.get("telefono"), anterior: f.get("anterior"),
      },
      files: f.getAll("archivos").filter((x): x is File => typeof x !== "string" && x.size > 0),
      subidas: [],
    };
  }
  const c = await leerJson(req);
  const lista = c && (c.archivos === undefined ? [] : c.archivos);
  if (!c || !Array.isArray(lista) || lista.length > MAX_ADJUNTOS) return json({ ok: false, aviso: "No se pudo leer el envío. Intenta de nuevo." }, 400);
  const subidas: Subida[] = [];
  for (const x of lista as { clave?: unknown; nombre?: unknown }[]) {
    if (typeof x?.clave !== "string" || typeof x.nombre !== "string") return json({ ok: false, aviso: "No se pudo leer el envío. Intenta de nuevo." }, 400);
    subidas.push({ clave: x.clave, nombre: x.nombre.slice(0, 300) });
  }
  return {
    campos: {
      sucursal: cadena(c.sucursal), equipo: cadena(c.equipo), tipos: Array.isArray(c.tipos) ? c.tipos.map((t) => cadena(t) ?? "") : [],
      urgencia: cadena(c.urgencia), desde: cadena(c.desde), descripcion: cadena(c.descripcion), nombre: cadena(c.nombre),
      telefono: cadena(c.telefono), anterior: cadena(c.anterior),
    },
    files: [],
    subidas,
  };
}

/** Los errores de los archivos y de la tienda van en la sección que cada formulario tiene. */
const SECCION = {
  tienda: { archivos: "ev", tienda: "eq", equipo: MENSAJES.eq, aviso: "Revisa los datos del reporte.", fallo: "No se pudo enviar el reporte. Intenta de nuevo en unos segundos." },
  portal: { archivos: "files", tienda: "tienda", equipo: MENSAJES_SOLICITUD.tienda, aviso: "Revisa los datos de la solicitud.", fallo: "No se pudo enviar la solicitud. Intenta de nuevo en unos segundos." },
} as const;

/** El mismo envío repetido (la respuesta se perdió): todas las subidas están en un solo ticket de esta cuenta. */
function repetido(usadas: SubidaUsada[], prefijos: string[], cuentaId: number): string | null {
  const folios = new Set(usadas.map((u) => u.folio));
  const todas = prefijos.every((p) => usadas.some((u) => u.prefijo === p));
  return todas && folios.size === 1 && usadas.every((u) => u.cuentaId === cuentaId) ? usadas[0].folio : null;
}

export async function ingresarReporte(req: Request, origen: Origen): Promise<Response> {
  if (!mismoOrigen(req)) return json({ ok: false, aviso: "Petición no permitida." }, 403);
  const quien = reportante(await getSesion());
  if (!quien || quien.origen !== origen) return json({ ok: false, aviso: SIN_SESION }, 401);
  if (!puedeReportar(quien)) return json({ ok: false, aviso: SIN_PERMISO }, 403);
  try {
    return await procesar(req, quien);
  } catch (err) {
    if (esBaseNoDisponible(err)) return json({ ok: false, aviso: MENSAJE_BASE_NO_RESPONDE }, 503);
    log.error("reportes.ingresar", { err, usuarioId: quien.sesion.usuario.idReal });
    return json({ ok: false, aviso: SECCION[origen].fallo }, 500);
  }
}

async function procesar(req: Request, quien: Reportante): Promise<Response> {
  const s = SECCION[quien.origen];
  const cuerpo = await leerCuerpo(req);
  if (cuerpo instanceof Response) return cuerpo;
  const { campos, files, subidas } = cuerpo;
  const n = files.length + subidas.length;

  const v: { ok: true; datos: EntradaReporte } | { ok: false; errores: Record<string, string> } =
    quien.origen === "tienda" ? validarReporte(campos, n) : validarSolicitud(campos, n);
  const errores: Record<string, string> = v.ok ? {} : { ...v.errores };
  let leidos: Leido[] = [];
  if (files.length && files.length <= MAX_ADJUNTOS) {
    try {
      leidos = await leerFormulario(files);
    } catch (err) {
      if (!(err instanceof ArchivoRechazado)) throw err;
      errores[s.archivos] = err.message;
    }
  }
  if (!v.ok || Object.keys(errores).length) return json({ ok: false, errores, aviso: s.aviso }, 422);

  // La tienda: una de las de la cuenta (leídas de la base ahora mismo).
  const alcance = await alcanceParaReportar(quien, v.datos.sucursal);
  if (!alcance) return json({ ok: false, errores: { [s.tienda]: TIENDA_AJENA }, aviso: "Tienda no válida." }, 403);

  const rechazo = (err: ArchivoRechazado) =>
    json({ ok: false, errores: { [s.archivos]: err.message }, aviso: err.message, motivo: err.motivo, ...(subidas.length ? { resubir: true } : {}) }, 422);

  let recepcion: Recepcion = SIN_ARCHIVOS;
  let unicos: string[] = [];
  const dueno = { clienteId: alcance.clienteId, sucursalId: v.datos.sucursal, cuentaId: alcance.cuentaId };
  try {
    if (subidas.length) {
      const directo = almacen().directo;
      if (!directo) return json({ ok: false, aviso: "La subida directa no está disponible. Recarga la página." }, 400);
      unicos = identificarSubidas(subidas, dueno).map((x) => x.prefijo);
      const usadas = await subidasUsadas(alcance, unicos);
      if (usadas.length) {
        await descartarTemporales(subidas, dueno);
        const folio = repetido(usadas, unicos, alcance.cuentaId);
        return folio ? json({ ok: true, folio, repetido: true }, 200) : rechazo(new ArchivoRechazado("ajeno"));
      }
      recepcion = await recibirSubidas(directo, subidas, dueno);
    } else if (leidos.length) {
      recepcion = await guardarLeidos(leidos, alcance.clienteId, v.datos.sucursal);
    }
  } catch (err) {
    if (!(err instanceof ArchivoRechazado)) {
      if (!subidas.length || esBaseNoDisponible(err)) throw err;
      // recibirSubidas ya borró todo: la pantalla tiene que volver a subir.
      log.error("reportes.archivos", { err, usuarioId: quien.sesion.usuario.idReal });
      return json({ ok: false, aviso: "No pudimos revisar los archivos subidos. Vuelve a enviar.", resubir: true }, 502);
    }
    if (err.motivo === "ajeno") await descartarTemporales(subidas, dueno);
    return rechazo(err);
  }

  return guardar(alcance, v.datos, recepcion, unicos, quien.origen, rechazo);
}

async function guardar(
  alcance: Alcance, datos: EntradaReporte, recepcion: Recepcion, unicos: string[], origen: Origen,
  rechazo: (err: ArchivoRechazado) => Response,
): Promise<Response> {
  let folio: string;
  try {
    folio = await crearReporteEnBd(alcance, datos, recepcion.archivos, { origen, unicos });
  } catch (err) {
    if (unicos.length) {
      // ¿Quedó guardado? Puede haberse perdido solo la respuesta de la base, o haber ganado otro envío igual.
      let usadas: SubidaUsada[] | null = null;
      try { usadas = await subidasUsadas(alcance, unicos); } catch (e) { log.warn("reportes.verificar", { err: e }); }
      // Sin poder comprobarlo, no se borra nada: peor que un archivo huérfano es un ticket sin su evidencia.
      if (usadas === null && esBaseNoDisponible(err)) throw err;
      const ya = usadas?.length ? repetido(usadas, unicos, alcance.cuentaId) : null;
      if (ya) {
        const esElMio = usadas!.some((u) => recepcion.archivos.some((a) => a.clave === u.clave));
        await (esElMio ? recepcion.confirmar() : recepcion.descartar());
        return json({ ok: true, folio: ya, repetido: true }, 200);
      }
    }
    // El reporte no se creó: no deben quedar archivos.
    await recepcion.descartar();
    const resubir = unicos.length ? { resubir: true } : {};
    if (err instanceof AdjuntosYaUsados) return rechazo(new ArchivoRechazado("ajeno"));
    if (err instanceof ReporteInvalido) {
      const s = SECCION[origen];
      return json({ ok: false, errores: { [s.tienda]: s.equipo }, aviso: origen === "tienda" ? "El equipo no es de esta tienda." : s.equipo, ...resubir }, 422);
    }
    if (esBaseNoDisponible(err)) return json({ ok: false, aviso: MENSAJE_BASE_NO_RESPONDE, ...resubir }, 503);
    log.error("reportes.guardar", { err, usuarioId: alcance.cuentaId });
    return json({ ok: false, aviso: SECCION[origen].fallo, ...resubir }, 500);
  }
  await recepcion.confirmar();
  return json({ ok: true, folio }, 201);
}

/**
 * Firma las subidas directas de un reporte: { sucursal, archivos: [{ nombre, tipo, bytes }] }.
 * La clave la arma el servidor con el cliente y la cuenta de la sesión y una tienda suya.
 */
export async function firmarSubidas(req: Request): Promise<Response> {
  if (!mismoOrigen(req)) return json({ ok: false, aviso: "Petición no permitida." }, 403);
  const quien = reportante(await getSesion());
  if (!quien) return json({ ok: false, aviso: SIN_SESION }, 401);
  if (!puedeReportar(quien)) return json({ ok: false, aviso: SIN_PERMISO }, 403);
  const s = SECCION[quien.origen];
  try {
    const directo = almacen().directo;
    if (!directo) return json({ ok: false, aviso: "La subida directa no está disponible. Recarga la página." }, 409);
    const c = esJson(req) ? await leerJson(req) : null;
    const lista = c?.archivos;
    if (!c || !Array.isArray(lista) || lista.length < 1 || lista.length > MAX_ADJUNTOS) {
      return json({ ok: false, aviso: `Se pueden subir de 1 a ${MAX_ADJUNTOS} archivos.` }, 400);
    }
    const pedidos: { mime: keyof typeof EXTENSION_DE; bytes: number }[] = [];
    for (const x of lista as { nombre?: unknown; tipo?: unknown; bytes?: unknown }[]) {
      const bytes = x?.bytes;
      const mime = tipoDeclarado(cadena(x?.nombre) ?? "", cadena(x?.tipo) ?? "");
      const motivo = typeof bytes !== "number" || !Number.isSafeInteger(bytes) || bytes < 1 || !mime ? "tipo" : bytes > MAX_BYTES_ADJUNTO ? "grande" : null;
      if (motivo) return json({ ok: false, errores: { [s.archivos]: MENSAJE_ARCHIVO[motivo] }, aviso: MENSAJE_ARCHIVO[motivo] }, 422);
      pedidos.push({ mime: mime!, bytes: bytes as number });
    }
    const alcance = await alcanceParaReportar(quien, Number(cadena(c.sucursal)));
    if (!alcance) return json({ ok: false, errores: { [s.tienda]: TIENDA_AJENA }, aviso: "Tienda no válida." }, 403);
    const dueno = { clienteId: alcance.clienteId, sucursalId: alcance.sucursalId!, cuentaId: alcance.cuentaId };
    const subidas = await Promise.all(pedidos.map(async (p) => {
      const clave = nuevaClaveTemporal(dueno, EXTENSION_DE[p.mime]);
      return { clave, tipo: p.mime, url: await directo.firmarSubida(clave, p.mime, p.bytes) };
    }));
    return json({ ok: true, subidas }, 200);
  } catch (err) {
    if (esBaseNoDisponible(err)) return json({ ok: false, aviso: MENSAJE_BASE_NO_RESPONDE }, 503);
    log.error("reportes.firmar", { err, usuarioId: quien.sesion.usuario.idReal });
    return json({ ok: false, aviso: "No se pudo preparar la subida de los archivos. Intenta de nuevo." }, 500);
  }
}
