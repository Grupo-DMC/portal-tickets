import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OBJETOS, T, calificado, esquema, grupoDe, type Objeto } from "@/lib/db/esquema";

beforeEach(() => {
  vi.stubEnv("DB_SCHEMA", "");
  vi.stubEnv("DB_SCHEMA_CLIENTES", "");
  vi.stubEnv("DB_SCHEMA_SEGURIDAD", "");
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("esquema por defecto", () => {
  it("usa dmc para todos los grupos cuando no hay variables", () => {
    expect(esquema()).toBe("dmc");
    expect(esquema("tecnico")).toBe("dmc");
    expect(esquema("clientes")).toBe("dmc");
    expect(esquema("seguridad")).toBe("dmc");
  });

  it("T.sucursal usa dmc por defecto", () => {
    expect(T.sucursal).toBe("dmc.sucursal");
    expect(T.usuario).toBe("dmc.usuario");
    expect(T.visita).toBe("dmc.visita");
  });
});

describe("esquemas por grupo", () => {
  it("cada grupo va a su esquema (sucursal->clientes, usuario->seguridad, visita->tecnico)", () => {
    vi.stubEnv("DB_SCHEMA", "tecnico");
    vi.stubEnv("DB_SCHEMA_CLIENTES", "clientes");
    vi.stubEnv("DB_SCHEMA_SEGURIDAD", "seguridad");
    expect(T.sucursal).toBe("clientes.sucursal");
    expect(T.usuario).toBe("seguridad.usuario");
    expect(T.usuario_rol).toBe("seguridad.usuario_rol");
    expect(T.visita).toBe("tecnico.visita");
    expect(T.tecnico).toBe("tecnico.tecnico");
  });

  it("los grupos sin variable propia caen en DB_SCHEMA", () => {
    vi.stubEnv("DB_SCHEMA", "otro");
    expect(T.sucursal).toBe("otro.sucursal");
    expect(T.usuario).toBe("otro.usuario");
  });

  it("T se resuelve en cada acceso, no al importar", () => {
    expect(T.sucursal).toBe("dmc.sucursal");
    vi.stubEnv("DB_SCHEMA_CLIENTES", "clientes");
    expect(T.sucursal).toBe("clientes.sucursal");
  });

  it("clasifica cada objeto en su grupo", () => {
    expect(grupoDe("sucursal")).toBe("clientes");
    expect(grupoDe("usuario_rol")).toBe("seguridad");
    expect(grupoDe("visita")).toBe("tecnico");
  });

  it("calificado funciona para todos los objetos conocidos", () => {
    for (const o of OBJETOS) expect(calificado(o)).toBe(`dmc.${o}`);
  });
});

describe("validación", () => {
  it.each(["mi.esquema", "mi esquema", "1abc", "a;drop", "a-b", "a'b"])("rechaza el nombre de esquema inválido %j", (valor) => {
    vi.stubEnv("DB_SCHEMA", valor);
    expect(() => esquema()).toThrow(/no es un nombre de esquema válido/);
  });

  it("rechaza un esquema inválido en DB_SCHEMA_CLIENTES y nombra la variable", () => {
    vi.stubEnv("DB_SCHEMA_CLIENTES", "con.punto");
    expect(() => esquema("clientes")).toThrow(/DB_SCHEMA_CLIENTES/);
  });

  it("T.sucursal lanza con un esquema inválido", () => {
    vi.stubEnv("DB_SCHEMA_CLIENTES", "con espacio");
    expect(() => T.sucursal).toThrow(/esquema válido/);
  });

  it("un objeto desconocido lanza", () => {
    expect(() => calificado("no_existe" as Objeto)).toThrow(/no es un objeto conocido/);
    expect(() => (T as unknown as Record<string, string>).no_existe).toThrow(/no es un objeto conocido/);
  });
});
