import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ESQUEMAS, OBJETOS, OBJETOS_POR_ESQUEMA, T, calificado, grupoDe, type Objeto } from "@/lib/db/esquema";

// Todos los scripts de /sql (001 crea el esquema; 003 en adelante agregan objetos).
const carpeta = new URL("../../sql/", import.meta.url);
const script = readdirSync(carpeta).filter((f) => /^\d{3}_.*\.sql$/.test(f)).sort()
  .map((f) => readFileSync(new URL(f, carpeta), "utf8")).join("\n");

describe("esquemas fijos de DMC_Core", () => {
  it("son tickets, tecnico, clientes y seguridad", () => {
    expect([...ESQUEMAS].sort()).toEqual(["clientes", "seguridad", "tecnico", "tickets"]);
  });

  it("cada objeto va a su esquema", () => {
    expect(T.sucursal).toBe("clientes.sucursal");
    expect(T.usuario).toBe("seguridad.usuario");
    expect(T.usuario_cliente).toBe("seguridad.usuario_cliente");
    expect(T.visita).toBe("tecnico.visita");
    expect(T.ticket).toBe("tickets.ticket");
    expect(grupoDe("usuario_perfil")).toBe("tickets");
  });

  it("las variables DB_SCHEMA* ya no cambian nada", () => {
    process.env.DB_SCHEMA = "dmc";
    try {
      expect(T.sucursal).toBe("clientes.sucursal");
    } finally {
      delete process.env.DB_SCHEMA;
    }
  });

  it("no hay nombres repetidos entre esquemas", () => {
    expect(new Set(OBJETOS).size).toBe(OBJETOS.length);
  });

  it.each([...OBJETOS_POR_ESQUEMA.tickets])("tickets.%s existe en los scripts del esquema", (objeto) => {
    expect(script).toMatch(new RegExp(`CREATE (TABLE|OR ALTER VIEW|OR ALTER PROCEDURE) tickets\\.${objeto}\\b`));
  });

  it("un objeto desconocido lanza", () => {
    expect(() => calificado("no_existe" as Objeto)).toThrow(/no es un objeto conocido/);
    expect(() => (T as unknown as Record<string, string>).no_existe).toThrow(/no es un objeto conocido/);
  });
});
