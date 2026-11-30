import { NextResponse, type NextRequest } from "next/server";
import { COOKIE_SESION, firmarToken, opcionesCookie, tocaRenovar, verificarToken } from "@/lib/session";

// Puerta de entrada única. Verifica la FIRMA del token: una cookie inventada o
// caducada no llega siquiera a renderizar una pantalla.
//
// Es el primer filtro, no el único: lib/auth.getSesion vuelve a leer al usuario en
// cada petición (que exista, siga activo y la versión de sesión coincida) y el
// layout de (app) lo comprueba otra vez.
//
// La sesión se renueva por inactividad: una petición vuelve a firmar el token con
// el plazo completo si pasó RENOVAR_CADA desde la última firma.

const PUBLICAS = new Set(["/login"]);

export async function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLICAS.has(pathname)) return NextResponse.next();

  const token = await verificarToken(req.cookies.get(COOKIE_SESION)?.value);
  if (token) {
    const respuesta = NextResponse.next();
    if (tocaRenovar(token)) {
      try {
        respuesta.cookies.set(COOKIE_SESION, await firmarToken(token.uid, token.sv, token.rec), opcionesCookie(token.rec));
      } catch {
        // Sin poder firmar se sigue con el token vigente: vencerá a su hora.
      }
    }
    return respuesta;
  }

  // Las llamadas a /api no se redirigen: un 401 basta para que el cliente sepa que ya no hay sesión.
  if (pathname.startsWith("/api/")) {
    const r = NextResponse.json({ ok: false }, { status: 401 });
    r.cookies.delete(COOKIE_SESION);
    return r;
  }

  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  const r = NextResponse.redirect(url);
  // Cookie inválida o vencida: se limpia para no reintentarla en cada navegación.
  r.cookies.delete(COOKIE_SESION);
  return r;
}

export const config = {
  // Todo salvo estáticos de Next, imágenes públicas y /api/salud (pública y sin datos) y /api/local/reportes (sube hasta 300 MB: la ruta comprueba la sesión por su cuenta).
  matcher: ["/((?!_next/static|_next/image|api/salud|api/local/reportes|favicon.ico|dmc-logo.png|clientes/).*)"],
};
