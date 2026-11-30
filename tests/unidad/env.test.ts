import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// `enProduccion` se calcula al importar lib/env, así que cada test recarga el módulo.
async function cargar() {
  vi.resetModules();
  return import("@/lib/env");
}

const COMPLETO = {
  DB_SERVER: "srv.ejemplo.test",
  DB_NAME: "base_ficticia",
  DB_USER: "usuario_ficticio",
  DB_PASSWORD: "clave-ficticia",
  ADJUNTOS_DIR: "/tmp/adjuntos-de-prueba",
  SESSION_SECRET: "s".repeat(40),
};

function definir(vars: Record<string, string>) {
  for (const [k, v] of Object.entries(vars)) vi.stubEnv(k, v);
}

beforeEach(() => {
  vi.unstubAllEnvs();
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("ya no existe el modo demostración ni un cliente fijo", () => {
  it("lib/env no exporta fuenteDatos ni clientePortalId", async () => {
    const env = (await cargar()) as Record<string, unknown>;
    expect(env.fuenteDatos).toBeUndefined();
    expect(env.clientePortalId).toBeUndefined();
  });

  it("DATA_SOURCE y PORTAL_CLIENTE_ID no cambian nada", async () => {
    definir({ ...COMPLETO, DATA_SOURCE: "mock", PORTAL_CLIENTE_ID: "7" });
    const { problemasDeEntorno } = await cargar();
    expect(problemasDeEntorno()).toEqual([]);
  });
});

describe("env, envObligatoria, envBooleana y envNumero", () => {
  it("env recorta y trata vacío como ausente", async () => {
    const { env } = await cargar();
    vi.stubEnv("X_PRUEBA", "  hola ");
    expect(env("X_PRUEBA")).toBe("hola");
    vi.stubEnv("X_PRUEBA", "   ");
    expect(env("X_PRUEBA")).toBeUndefined();
  });

  it("envObligatoria nombra la variable que falta", async () => {
    const { envObligatoria } = await cargar();
    expect(() => envObligatoria("NO_EXISTE_NUNCA", "Explica.")).toThrow(/NO_EXISTE_NUNCA.*Explica/);
  });

  it("envBooleana acepta true y 1; envNumero exige un positivo", async () => {
    const { envBooleana, envNumero } = await cargar();
    vi.stubEnv("B1", "TRUE");
    vi.stubEnv("B2", "1");
    vi.stubEnv("B3", "no");
    expect(envBooleana("B1", false)).toBe(true);
    expect(envBooleana("B2", false)).toBe(true);
    expect(envBooleana("B3", true)).toBe(false);
    expect(envBooleana("B4", true)).toBe(true);
    vi.stubEnv("N1", "-5");
    expect(() => envNumero("N1", 1)).toThrow(/N1 debe ser un número positivo/);
    expect(envNumero("N2", 15000)).toBe(15000);
  });
});

describe("problemasDeEntorno", () => {
  it("con todo definido no hay problemas", async () => {
    definir(COMPLETO);
    const { problemasDeEntorno } = await cargar();
    expect(problemasDeEntorno()).toEqual([]);
  });

  it("lista de una vez TODO lo que falta, nombrando las variables y nunca los valores", async () => {
    definir({ DB_USER: "usuario_secreto_abc", SESSION_SECRET: "corto-secreto" });
    const { problemasDeEntorno } = await cargar();
    const texto = problemasDeEntorno().join("\n");
    for (const v of ["DB_SERVER", "DB_NAME", "DB_PASSWORD", "ADJUNTOS_DIR", "SESSION_SECRET"]) expect(texto).toContain(v);
    expect(texto).not.toContain("DB_USER");
    expect(texto).not.toContain("usuario_secreto_abc");
    expect(texto).not.toContain("corto-secreto");
  });

  it("un número mal escrito se informa", async () => {
    definir({ ...COMPLETO, DB_POOL_MAX: "cero", DB_CONNECT_TIMEOUT_MS: "-1" });
    const { problemasDeEntorno } = await cargar();
    const texto = problemasDeEntorno().join("\n");
    expect(texto).toContain("DB_POOL_MAX");
    expect(texto).toContain("DB_CONNECT_TIMEOUT_MS");
  });

  it("DB_ENCRYPT=false solo es un problema en producción", async () => {
    definir({ ...COMPLETO, DB_ENCRYPT: "false" });
    expect((await cargar()).problemasDeEntorno()).toEqual([]);
    vi.stubEnv("NODE_ENV", "production");
    expect((await cargar()).problemasDeEntorno().join("\n")).toContain("DB_ENCRYPT=false");
  });

  it("validarEntorno lanza un único error con la lista", async () => {
    const { validarEntorno } = await cargar();
    expect(() => validarEntorno()).toThrow(/Configuración de entorno inválida[\s\S]*DB_SERVER/);
  });
});

describe("carpetaAdjuntos y exigirConexionSql", () => {
  it("la carpeta de adjuntos sale solo de ADJUNTOS_DIR", async () => {
    const { carpetaAdjuntos } = await cargar();
    expect(() => carpetaAdjuntos()).toThrow(/ADJUNTOS_DIR/);
    vi.stubEnv("ADJUNTOS_DIR", "/var/dmc/adjuntos");
    expect(carpetaAdjuntos()).toBe("/var/dmc/adjuntos");
  });

  it("exigirConexionSql nombra las variables que faltan", async () => {
    definir({ DB_SERVER: "x" });
    const { exigirConexionSql, hayConexionSql } = await cargar();
    expect(hayConexionSql()).toBe(false);
    expect(() => exigirConexionSql()).toThrow(/DB_NAME, DB_USER, DB_PASSWORD/);
  });
});
