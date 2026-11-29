import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// `enProduccion` se calcula al importar lib/env, así que cada test recarga el módulo.
async function cargar() {
  vi.resetModules();
  return import("@/lib/env");
}

const BD_COMPLETA = {
  DATA_SOURCE: "db",
  DB_SERVER: "srv.ejemplo.test",
  DB_NAME: "base_ficticia",
  DB_USER: "usuario_ficticio",
  DB_PASSWORD: "clave-ficticia",
  PORTAL_CLIENTE_ID: "7",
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

describe("fuenteDatos", () => {
  it("usa mock por defecto fuera de producción cuando no hay DATA_SOURCE", async () => {
    vi.stubEnv("DATA_SOURCE", "");
    const { fuenteDatos } = await cargar();
    expect(fuenteDatos()).toBe("mock");
  });

  it("acepta mock y db, sin importar mayúsculas ni espacios", async () => {
    const { fuenteDatos } = await cargar();
    vi.stubEnv("DATA_SOURCE", "mock");
    expect(fuenteDatos()).toBe("mock");
    vi.stubEnv("DATA_SOURCE", "  DB ");
    expect(fuenteDatos()).toBe("db");
  });

  it("lanza con un valor inválido y lo cita en el mensaje", async () => {
    vi.stubEnv("DATA_SOURCE", "postgres");
    const { fuenteDatos } = await cargar();
    expect(() => fuenteDatos()).toThrow(/DATA_SOURCE debe ser "mock" o "db"; llegó "postgres"/);
  });

  it("en producción exige DATA_SOURCE explícita", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DATA_SOURCE", "");
    const { fuenteDatos, enProduccion } = await cargar();
    expect(enProduccion).toBe(true);
    expect(() => fuenteDatos()).toThrow(/Falta la variable de entorno DATA_SOURCE/);
  });
});

describe("helpers de variables", () => {
  it("env recorta espacios y trata vacío como undefined", async () => {
    vi.stubEnv("X_PRUEBA", "  hola ");
    vi.stubEnv("X_VACIA", "   ");
    const { env } = await cargar();
    expect(env("X_PRUEBA")).toBe("hola");
    expect(env("X_VACIA")).toBeUndefined();
    expect(env("X_NO_EXISTE_JAMAS")).toBeUndefined();
  });

  it("envObligatoria nombra la variable que falta", async () => {
    const { envObligatoria } = await cargar();
    expect(() => envObligatoria("X_NO_EXISTE_JAMAS", "Es de prueba.")).toThrow(/X_NO_EXISTE_JAMAS.*Es de prueba/);
  });

  it("envBooleana entiende true/1 y usa el valor por defecto si no hay variable", async () => {
    const { envBooleana } = await cargar();
    expect(envBooleana("X_BOOL", true)).toBe(true);
    vi.stubEnv("X_BOOL", "TRUE");
    expect(envBooleana("X_BOOL", false)).toBe(true);
    vi.stubEnv("X_BOOL", "1");
    expect(envBooleana("X_BOOL", false)).toBe(true);
    vi.stubEnv("X_BOOL", "no");
    expect(envBooleana("X_BOOL", true)).toBe(false);
  });

  it("envNumero devuelve el valor numérico o el por defecto", async () => {
    const { envNumero } = await cargar();
    expect(envNumero("X_NUM", 5)).toBe(5);
    vi.stubEnv("X_NUM", "1433");
    expect(envNumero("X_NUM", 5)).toBe(1433);
  });

  it.each(["abc", "0", "-3", "Infinity"])("envNumero lanza con el valor inválido %s", async (valor) => {
    vi.stubEnv("X_NUM", valor);
    const { envNumero } = await cargar();
    expect(() => envNumero("X_NUM", 5)).toThrow(/X_NUM debe ser un número positivo/);
  });
});

describe("clientePortalId", () => {
  it("devuelve el entero configurado", async () => {
    vi.stubEnv("PORTAL_CLIENTE_ID", "12");
    const { clientePortalId } = await cargar();
    expect(clientePortalId()).toBe(12);
  });

  it("lanza si falta o no es un entero positivo", async () => {
    const { clientePortalId } = await cargar();
    expect(() => clientePortalId()).toThrow(/PORTAL_CLIENTE_ID/);
    vi.stubEnv("PORTAL_CLIENTE_ID", "1.5");
    expect(() => clientePortalId()).toThrow(/entero positivo/);
    vi.stubEnv("PORTAL_CLIENTE_ID", "-2");
    expect(() => clientePortalId()).toThrow(/entero positivo/);
  });
});

describe("hayConexionSql / exigirConexionSql", () => {
  it("hayConexionSql es false sin variables y true con las cuatro", async () => {
    const { hayConexionSql } = await cargar();
    expect(hayConexionSql()).toBe(false);
    definir(BD_COMPLETA);
    expect(hayConexionSql()).toBe(true);
  });

  it("exigirConexionSql lista las variables que faltan y no las presentes", async () => {
    vi.stubEnv("DB_SERVER", "srv");
    const { exigirConexionSql } = await cargar();
    expect(() => exigirConexionSql()).toThrow(/DB_NAME, DB_USER, DB_PASSWORD/);
    expect(() => exigirConexionSql()).not.toThrow(/DB_SERVER,/);
  });
});

describe("problemasDeEntorno / validarEntorno", () => {
  it("en mock fuera de producción no hay problemas", async () => {
    const { problemasDeEntorno, validarEntorno } = await cargar();
    expect(problemasDeEntorno()).toEqual([]);
    expect(() => validarEntorno()).not.toThrow();
  });

  it("con DATA_SOURCE=db y nada más, nombra cada variable que falta", async () => {
    vi.stubEnv("DATA_SOURCE", "db");
    vi.stubEnv("SESSION_SECRET", "corto");
    const { problemasDeEntorno, validarEntorno } = await cargar();
    const variables = ["DB_SERVER", "DB_NAME", "DB_USER", "DB_PASSWORD", "PORTAL_CLIENTE_ID", "SESSION_SECRET"];
    const texto = problemasDeEntorno().join("\n");
    for (const v of variables) expect(texto).toContain(v);

    let mensaje = "";
    try {
      validarEntorno();
    } catch (e) {
      mensaje = (e as Error).message;
    }
    expect(mensaje).toMatch(/Configuración de entorno inválida/);
    for (const v of variables) expect(mensaje).toContain(v);
  });

  it("un SESSION_SECRET corto se rechaza con DATA_SOURCE=db", async () => {
    definir({ ...BD_COMPLETA, SESSION_SECRET: "a".repeat(31) });
    const { problemasDeEntorno } = await cargar();
    const p = problemasDeEntorno();
    expect(p).toHaveLength(1);
    expect(p[0]).toMatch(/SESSION_SECRET/);
  });

  it("un SESSION_SECRET de exactamente 32 caracteres es válido", async () => {
    definir({ ...BD_COMPLETA, SESSION_SECRET: "a".repeat(32) });
    const { problemasDeEntorno } = await cargar();
    expect(problemasDeEntorno()).toEqual([]);
  });

  it("con db y el entorno completo no hay problemas", async () => {
    definir(BD_COMPLETA);
    const { problemasDeEntorno, validarEntorno } = await cargar();
    expect(problemasDeEntorno()).toEqual([]);
    expect(() => validarEntorno()).not.toThrow();
  });

  it("los problemas nombran variables pero nunca sus valores", async () => {
    definir({ ...BD_COMPLETA, DB_USER: "", DB_PASSWORD: "" });
    const { problemasDeEntorno } = await cargar();
    const texto = problemasDeEntorno().join("\n");
    expect(texto).toContain("DB_USER");
    expect(texto).not.toContain(BD_COMPLETA.DB_SERVER);
    expect(texto).not.toContain(BD_COMPLETA.SESSION_SECRET);
  });

  it("reporta un envNumero inválido (DB_PORT) entre los problemas", async () => {
    definir({ ...BD_COMPLETA, DB_PORT: "no-es-numero" });
    const { problemasDeEntorno } = await cargar();
    expect(problemasDeEntorno().join("\n")).toMatch(/DB_PORT debe ser un número positivo/);
  });

  it("un DATA_SOURCE inválido se reporta como problema", async () => {
    vi.stubEnv("DATA_SOURCE", "oracle");
    const { problemasDeEntorno } = await cargar();
    expect(problemasDeEntorno().join("\n")).toMatch(/DATA_SOURCE debe ser/);
  });

  it("en producción exige SESSION_SECRET aunque la fuente sea mock", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DATA_SOURCE", "mock");
    vi.stubEnv("SESSION_SECRET", "");
    const { problemasDeEntorno } = await cargar();
    expect(problemasDeEntorno().join("\n")).toMatch(/SESSION_SECRET/);
  });

  it("en producción con DB_ENCRYPT=false avisa que los datos viajarían en claro", async () => {
    vi.stubEnv("NODE_ENV", "production");
    definir({ ...BD_COMPLETA, DB_ENCRYPT: "false" });
    const { problemasDeEntorno } = await cargar();
    expect(problemasDeEntorno().join("\n")).toMatch(/DB_ENCRYPT=false/);
  });
});
