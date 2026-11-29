import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy, config } from "@/proxy";
import { COOKIE_SESION, VIGENCIA_SESION, firmarToken } from "@/lib/session";

const BASE = "http://localhost:3000";

function peticion(ruta: string, cookie?: string) {
  return new NextRequest(`${BASE}${ruta}`, cookie === undefined ? {} : { headers: { cookie: `${COOKIE_SESION}=${cookie}` } });
}

/** ¿La respuesta lleva una cabecera Set-Cookie que borra la cookie de sesión? */
function borraCookie(r: Response): boolean {
  const set = r.headers.get("set-cookie") ?? "";
  return set.includes(`${COOKIE_SESION}=;`) && /expires=Thu, 01 Jan 1970|max-age=0/i.test(set);
}

const dejaPasar = (r: Response) => r.headers.get("x-middleware-next") === "1";

describe("proxy: rutas privadas", () => {
  it("sin cookie redirige a /login", async () => {
    const r = await proxy(peticion("/dashboard"));
    expect(r.status).toBe(307);
    expect(new URL(r.headers.get("location")!).pathname).toBe("/login");
    expect(dejaPasar(r)).toBe(false);
  });

  it("al redirigir descarta la query string de la ruta original", async () => {
    const r = await proxy(peticion("/tickets?q=secreto&x=1"));
    const destino = new URL(r.headers.get("location")!);
    expect(destino.pathname).toBe("/login");
    expect(destino.search).toBe("");
  });

  it("con una cookie firmada válida deja pasar", async () => {
    const token = await firmarToken(5, 0, false);
    const r = await proxy(peticion("/dashboard", token));
    expect(dejaPasar(r)).toBe(true);
    expect(r.status).toBe(200);
  });

  it("con una cookie recién firmada no la vuelve a emitir", async () => {
    const token = await firmarToken(5, 0, false);
    const r = await proxy(peticion("/tickets", token));
    expect(r.headers.get("set-cookie")).toBeNull();
  });

  it("renueva la cookie cuando pasó el intervalo de renovación", async () => {
    const hace2min = Date.now() - 120_000;
    const token = await firmarToken(5, 2, true, hace2min);
    const r = await proxy(peticion("/tickets", token));
    expect(dejaPasar(r)).toBe(true);
    const nueva = r.cookies.get(COOKIE_SESION)?.value;
    expect(nueva).toBeTruthy();
    expect(nueva).not.toBe(token);
  });

  it("con una cookie alterada redirige a /login y borra la cookie", async () => {
    const token = await firmarToken(5, 0, false);
    const alterado = token.slice(0, 5) + (token[5] === "A" ? "B" : "A") + token.slice(6);
    const r = await proxy(peticion("/dashboard", alterado));
    expect(r.status).toBe(307);
    expect(new URL(r.headers.get("location")!).pathname).toBe("/login");
    expect(borraCookie(r)).toBe(true);
  });

  it("con una cookie vencida redirige y borra la cookie", async () => {
    const hace = Date.now() - (VIGENCIA_SESION + 600) * 1000;
    const token = await firmarToken(5, 0, false, hace);
    const r = await proxy(peticion("/dashboard", token));
    expect(r.status).toBe(307);
    expect(borraCookie(r)).toBe(true);
  });

  it("con una cookie basura redirige y borra la cookie", async () => {
    const r = await proxy(peticion("/equipos", "esto-no-es-un-token"));
    expect(r.status).toBe(307);
    expect(borraCookie(r)).toBe(true);
  });
});

describe("proxy: rutas públicas y API", () => {
  it("/login es pública incluso sin cookie", async () => {
    const r = await proxy(peticion("/login"));
    expect(dejaPasar(r)).toBe(true);
    expect(r.status).toBe(200);
  });

  it("/api/x sin sesión responde 401 JSON, sin redirigir", async () => {
    const r = await proxy(peticion("/api/x"));
    expect(r.status).toBe(401);
    expect(r.headers.get("location")).toBeNull();
    expect(await r.json()).toEqual({ ok: false });
  });

  it("/api/x con cookie inválida responde 401 y borra la cookie", async () => {
    const r = await proxy(peticion("/api/x", "basura"));
    expect(r.status).toBe(401);
    expect(borraCookie(r)).toBe(true);
  });

  it("/api/x con sesión válida pasa", async () => {
    const r = await proxy(peticion("/api/x", await firmarToken(5, 0, false)));
    expect(dejaPasar(r)).toBe(true);
  });
});

describe("proxy: matcher", () => {
  it("excluye /api/salud, estáticos y favicon, pero no el resto", () => {
    const patron = new RegExp(`^${config.matcher[0]}$`);
    for (const libre of ["/api/salud", "/_next/static/a.js", "/_next/image", "/favicon.ico", "/dmc-logo.png", "/clientes/logo.svg"]) {
      expect(patron.test(libre), libre).toBe(false);
    }
    for (const protegida of ["/", "/dashboard", "/tickets/TKT-2026-0001", "/api/otra", "/login"]) {
      expect(patron.test(protegida), protegida).toBe(true);
    }
  });
});
