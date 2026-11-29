import { afterEach, describe, expect, it, vi } from "vitest";

// lib/session guarda la clave HMAC en una variable de módulo: cada test que
// cambia el entorno recarga el módulo para no heredar la clave anterior.
async function cargar() {
  vi.resetModules();
  return import("@/lib/session");
}

afterEach(() => {
  vi.unstubAllEnvs();
});

/** Cambia un carácter del string en la posición dada, garantizando que sea distinto. */
function alterar(texto: string, pos: number): string {
  const c = texto[pos] === "A" ? "B" : "A";
  return texto.slice(0, pos) + c + texto.slice(pos + 1);
}

describe("firmarToken / verificarToken", () => {
  it("ida y vuelta: conserva uid, sv y rec", async () => {
    const { firmarToken, verificarToken } = await cargar();
    const ahora = Date.now();
    const token = await firmarToken(42, 3, true, ahora);
    const carga = await verificarToken(token, ahora);
    expect(carga).toMatchObject({ uid: 42, sv: 3, rec: true });
  });

  it("sin «recordar» rec es false y exp usa la vigencia normal", async () => {
    const { firmarToken, verificarToken, VIGENCIA_SESION } = await cargar();
    const ahora = 1_800_000_000_000;
    const carga = await verificarToken(await firmarToken(7, 0, false, ahora), ahora);
    expect(carga?.rec).toBe(false);
    expect(carga?.exp).toBe(Math.floor(ahora / 1000) + VIGENCIA_SESION);
  });

  it("el token tiene el formato cuerpo.firma", async () => {
    const { firmarToken } = await cargar();
    const token = await firmarToken(1, 0, false);
    expect(token.split(".")).toHaveLength(2);
  });

  it("un cuerpo alterado devuelve null", async () => {
    const { firmarToken, verificarToken } = await cargar();
    const token = await firmarToken(1, 0, false);
    expect(await verificarToken(alterar(token, 3))).toBeNull();
  });

  it("una firma alterada devuelve null", async () => {
    const { firmarToken, verificarToken } = await cargar();
    const token = await firmarToken(1, 0, false);
    expect(await verificarToken(alterar(token, token.length - 4))).toBeNull();
  });

  it("no se puede suplantar a otro usuario reutilizando la firma con otro cuerpo", async () => {
    const { firmarToken, verificarToken } = await cargar();
    const [, firma] = (await firmarToken(1, 0, false)).split(".");
    const [cuerpoAdmin] = (await firmarToken(2, 0, false)).split(".");
    expect(await verificarToken(`${cuerpoAdmin}.${firma}`)).toBeNull();
  });

  it("un token firmado con otro secreto devuelve null", async () => {
    const a = await cargar();
    const token = await a.firmarToken(1, 0, false);
    vi.stubEnv("SESSION_SECRET", "otro-secreto-distinto-".repeat(3));
    const b = await cargar();
    expect(await b.verificarToken(token)).toBeNull();
  });

  it("un token vencido (ahora en el futuro) devuelve null", async () => {
    const { firmarToken, verificarToken, VIGENCIA_SESION } = await cargar();
    const ahora = Date.now();
    const token = await firmarToken(1, 0, false, ahora);
    expect(await verificarToken(token, ahora + (VIGENCIA_SESION - 5) * 1000)).not.toBeNull();
    expect(await verificarToken(token, ahora + (VIGENCIA_SESION + 5) * 1000)).toBeNull();
  });

  it("«recordar» extiende la vigencia a 14 días", async () => {
    const { firmarToken, verificarToken, VIGENCIA_SESION } = await cargar();
    const ahora = Date.now();
    const token = await firmarToken(1, 0, true, ahora);
    expect(await verificarToken(token, ahora + (VIGENCIA_SESION + 60) * 1000)).not.toBeNull();
  });

  it.each([undefined, "", "sinpunto", ".soloFirma", "basura.más.basura", "%%%.%%%", "a.b"])(
    "un token inválido (%j) devuelve null sin lanzar",
    async (basura) => {
      const { verificarToken } = await cargar();
      await expect(verificarToken(basura)).resolves.toBeNull();
    }
  );

  it("un cuerpo firmado correctamente pero con uid inválido devuelve null", async () => {
    // Se firma a mano un cuerpo con uid negativo para comprobar la validación de la carga.
    const { verificarToken, secreto } = await cargar();
    const enc = new TextEncoder();
    const b64 = (bytes: Uint8Array) =>
      btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    const cuerpo = b64(enc.encode(JSON.stringify({ uid: -1, exp: Math.floor(Date.now() / 1000) + 1000, sv: 0, rec: false })));
    const clave = await crypto.subtle.importKey("raw", enc.encode(secreto()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const firma = b64(new Uint8Array(await crypto.subtle.sign("HMAC", clave, enc.encode(cuerpo))));
    expect(await verificarToken(`${cuerpo}.${firma}`)).toBeNull();
  });
});

describe("vigenciaDe / tocaRenovar", () => {
  it("vigenciaDe devuelve 8 h o 14 días según «recordar»", async () => {
    const { vigenciaDe, VIGENCIA_SESION, VIGENCIA_RECORDAR } = await cargar();
    expect(vigenciaDe(false)).toBe(VIGENCIA_SESION);
    expect(vigenciaDe(true)).toBe(VIGENCIA_RECORDAR);
    expect(VIGENCIA_SESION).toBe(8 * 3600);
    expect(VIGENCIA_RECORDAR).toBe(14 * 86400);
  });

  it("tocaRenovar solo es true cuando pasó RENOVAR_CADA desde la firma", async () => {
    const { firmarToken, verificarToken, tocaRenovar, RENOVAR_CADA } = await cargar();
    const firmado = 1_800_000_000_000;
    const token = (await verificarToken(await firmarToken(1, 0, false, firmado), firmado))!;
    expect(tocaRenovar(token, firmado)).toBe(false);
    expect(tocaRenovar(token, firmado + (RENOVAR_CADA - 1) * 1000)).toBe(false);
    expect(tocaRenovar(token, firmado + RENOVAR_CADA * 1000)).toBe(true);
    expect(tocaRenovar(token, firmado + 3600 * 1000)).toBe(true);
  });

  it("tocaRenovar usa la vigencia propia de un token «recordar»", async () => {
    const { firmarToken, verificarToken, tocaRenovar, RENOVAR_CADA } = await cargar();
    const firmado = 1_800_000_000_000;
    const token = (await verificarToken(await firmarToken(1, 0, true, firmado), firmado))!;
    expect(tocaRenovar(token, firmado + (RENOVAR_CADA - 1) * 1000)).toBe(false);
    expect(tocaRenovar(token, firmado + RENOVAR_CADA * 1000)).toBe(true);
  });
});

describe("opcionesCookie", () => {
  it("con «recordar» fija maxAge; sin él la cookie es de sesión del navegador", async () => {
    const { opcionesCookie, VIGENCIA_RECORDAR } = await cargar();
    expect(opcionesCookie(true).maxAge).toBe(VIGENCIA_RECORDAR);
    expect("maxAge" in opcionesCookie(false)).toBe(false);
    expect(opcionesCookie(false)).toMatchObject({ httpOnly: true, sameSite: "lax", path: "/" });
  });

  it("secure solo en producción", async () => {
    const { opcionesCookie } = await cargar();
    expect(opcionesCookie(false).secure).toBe(false);
    vi.stubEnv("NODE_ENV", "production");
    expect(opcionesCookie(false).secure).toBe(true);
  });
});

describe("secreto()", () => {
  it("usa SESSION_SECRET cuando tiene al menos 32 caracteres", async () => {
    vi.stubEnv("SESSION_SECRET", "x".repeat(32));
    const { secreto } = await cargar();
    expect(secreto()).toBe("x".repeat(32));
  });

  it("permite el secreto de desarrollo en mock fuera de producción", async () => {
    vi.stubEnv("SESSION_SECRET", "");
    vi.stubEnv("DATA_SOURCE", "mock");
    const { secreto } = await cargar();
    expect(secreto()).toMatch(/^dev-only-secret/);
  });

  it("un SESSION_SECRET demasiado corto cae al de desarrollo en mock", async () => {
    vi.stubEnv("SESSION_SECRET", "corto");
    const { secreto } = await cargar();
    expect(secreto()).toMatch(/^dev-only-secret/);
  });

  it("lanza con DATA_SOURCE=db sin SESSION_SECRET", async () => {
    vi.stubEnv("SESSION_SECRET", "");
    vi.stubEnv("DATA_SOURCE", "db");
    const { secreto } = await cargar();
    expect(() => secreto()).toThrow(/SESSION_SECRET ausente o demasiado corto/);
  });

  it("lanza en producción sin SESSION_SECRET aunque la fuente sea mock", async () => {
    vi.stubEnv("SESSION_SECRET", "");
    vi.stubEnv("DATA_SOURCE", "mock");
    vi.stubEnv("NODE_ENV", "production");
    const { secreto } = await cargar();
    expect(() => secreto()).toThrow(/SESSION_SECRET/);
  });

  it("sin secreto válido en producción no se puede firmar ni verificar (verificar devuelve null)", async () => {
    vi.stubEnv("SESSION_SECRET", "");
    vi.stubEnv("NODE_ENV", "production");
    const { firmarToken, verificarToken } = await cargar();
    await expect(firmarToken(1, 0, false)).rejects.toThrow(/SESSION_SECRET/);
    await expect(verificarToken("a.b")).resolves.toBeNull();
  });
});
