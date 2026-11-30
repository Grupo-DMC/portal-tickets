import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Pool simulado, propio de esta prueba: permite fallar a voluntad sin abrir ninguna conexión.
const query = vi.fn();
const request = vi.fn(() => ({ input: vi.fn().mockReturnThis(), query }));
const getPool = vi.fn(async () => ({ request }));
const reiniciarPool = vi.fn(async () => {});
vi.mock("@/lib/db/pool", () => ({ getPool: () => getPool(), reiniciarPool: () => reiniciarPool() }));

import { BaseNoDisponible } from "@/lib/db/errores";
import { ejecutor, fijarEjecutor } from "@/lib/db/ejecutor";

const corte = () => Object.assign(new Error("Connection lost"), { code: "ECONNRESET", name: "ConnectionError" });

beforeEach(() => {
  fijarEjecutor(null);
  query.mockReset();
  getPool.mockClear();
  reiniciarPool.mockClear();
  vi.useFakeTimers();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => vi.useRealTimers());

const leer = async (texto = "SELECT 1 AS n") => {
  const p = ejecutor().leer(texto).catch((e) => e);
  await vi.runAllTimersAsync();
  return p;
};

describe("ejecutor.leer", () => {
  it("devuelve las filas", async () => {
    query.mockResolvedValue({ recordset: [{ n: 1 }] });
    expect(await leer()).toEqual([{ n: 1 }]);
  });

  it("reintenta un corte de conexión y se recupera sin que la pantalla lo note", async () => {
    query.mockRejectedValueOnce(corte()).mockRejectedValueOnce(corte()).mockResolvedValue({ recordset: [{ n: 1 }] });
    expect(await leer()).toEqual([{ n: 1 }]);
    expect(query).toHaveBeenCalledTimes(3);
    expect(reiniciarPool).toHaveBeenCalledTimes(2);
  });

  it("si el corte persiste, lanza BaseNoDisponible tras 3 intentos y no más", async () => {
    query.mockRejectedValue(corte());
    const r = await leer();
    expect(r).toBeInstanceOf(BaseNoDisponible);
    expect(query).toHaveBeenCalledTimes(3);
  });

  it("un error de SQL (no de conexión) NO se reintenta", async () => {
    query.mockRejectedValue(Object.assign(new Error("Invalid column name 'x'"), { code: "EREQUEST", number: 207 }));
    const r = await leer();
    expect(r).not.toBeInstanceOf(BaseNoDisponible);
    expect(query).toHaveBeenCalledTimes(1);
  });

  it("una consulta lenta (tiempo de la consulta) NO se repite, pero se informa como base no disponible", async () => {
    query.mockRejectedValue(Object.assign(new Error("Timeout: Request failed to complete"), { code: "ETIMEOUT", name: "RequestError" }));
    const r = await leer();
    expect(query).toHaveBeenCalledTimes(1);
    expect(r).toBeInstanceOf(BaseNoDisponible);
  });

  it("rechaza una escritura aunque llegue por leer()", async () => {
    const r = await leer("UPDATE t SET a = 1");
    expect(r).toBeInstanceOf(Error);
    expect(query).not.toHaveBeenCalled();
  });

  it("al fallar deja en el log solo código y mensaje, sin los parámetros", async () => {
    query.mockRejectedValue(corte());
    const espia = vi.mocked(console.error);
    const p = ejecutor().leer("SELECT 1 WHERE a = @a", [["a", (await import("mssql")).default.VarChar(10), "dato-personal-123"]]).catch(() => {});
    await vi.runAllTimersAsync();
    await p;
    const log = espia.mock.calls.map((c) => String(c[0])).join("\n");
    expect(log).toContain("ECONNRESET");
    expect(log).not.toContain("dato-personal-123");
  });
});

describe("fijarEjecutor", () => {
  it("el doble reemplaza la conexión real y se puede quitar", async () => {
    const doble = { leer: vi.fn(async () => [{ x: 1 }]), transaccion: vi.fn() };
    fijarEjecutor(doble as never);
    expect(await ejecutor().leer("SELECT 1")).toEqual([{ x: 1 }]);
    expect(getPool).not.toHaveBeenCalled();
  });

  it("fuera de las pruebas no se puede usar", async () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      expect(() => fijarEjecutor(null)).toThrow(/solo para pruebas/);
    } finally {
      vi.unstubAllEnvs();
    }
  });
});
