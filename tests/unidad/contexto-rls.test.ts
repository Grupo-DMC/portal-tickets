import { describe, expect, it } from "vitest";
import { clienteDe, contextoDe } from "@/lib/db/contexto";
import type { Parametro } from "@/lib/db/ejecutor";
import sql from "mssql";

// Lo que cada consulta declara a la base para la seguridad a nivel de fila de sys_clientes.
const valores = (ps: Parametro[]) => Object.fromEntries(ps.map(([n, , v]) => [n, v]));

describe("contextoDe", () => {
  it("una consulta con @cliente declara ese cliente y ningún modo", () => {
    const params: Parametro[] = [["cliente", sql.BigInt, 7]];
    expect(clienteDe(params)).toBe(7);
    expect(valores(contextoDe(params).params)).toEqual({ __cliente: 7, __modo: null, __admin: null });
  });

  it("la identificación de la cuenta declara modo login y ningún cliente", () => {
    expect(valores(contextoDe([["id", sql.BigInt, 1]], true).params)).toEqual({ __cliente: null, __modo: "login", __admin: null });
  });

  it("con cliente conocido nunca se abre el modo login", () => {
    expect(valores(contextoDe([["cliente", sql.BigInt, 7]], true).params)).toEqual({ __cliente: 7, __modo: null, __admin: null });
  });

  it("sin nada que declarar escribe las dos claves en NULL: no hereda lo de la petición anterior", () => {
    const c = contextoDe([]);
    expect(valores(c.params)).toEqual({ __cliente: null, __modo: null, __admin: null });
    expect(c.texto).toContain("N'cliente_id'");
    expect(c.texto).toContain("N'modo'");
    expect(c.texto).toContain("N'es_admin'");
    // Sin @read_only: la conexión del pool se reutiliza.
    expect(c.texto).not.toMatch(/read_only/);
  });

  it("solo la mesa de ayuda declara es_admin, y nunca junto al modo login", () => {
    expect(valores(contextoDe([], false, true).params)).toEqual({ __cliente: null, __modo: null, __admin: 1 });
    expect(valores(contextoDe([], true, true).params)).toEqual({ __cliente: null, __modo: null, __admin: 1 });
  });
});
