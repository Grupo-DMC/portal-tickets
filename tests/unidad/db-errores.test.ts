import { describe, expect, it } from "vitest";
import { BaseNoDisponible, esBaseNoDisponible, esErrorTransitorio, resumenDeError } from "@/lib/db/errores";
import { exigirEscrituraAcotada, exigirSoloLectura } from "@/lib/db/guardias";

const conCodigo = (code: string, name = "Error") => Object.assign(new Error("fallo"), { code, name });

describe("errores transitorios de conexión (los únicos que se reintentan)", () => {
  it.each(["ESOCKET", "ECONNRESET", "ECONNCLOSED", "ECONNREFUSED", "ENOTOPEN", "EHOSTUNREACH", "EAI_AGAIN", "ETIMEDOUT"])(
    "%s se reintenta",
    (codigo) => expect(esErrorTransitorio(conCodigo(codigo))).toBe(true),
  );

  it("un tiempo agotado al conectar (ConnectionError) se reintenta", () => {
    expect(esErrorTransitorio(conCodigo("ETIMEOUT", "ConnectionError"))).toBe(true);
  });

  it("una consulta lenta (RequestError ETIMEOUT) NO se repite", () => {
    expect(esErrorTransitorio(conCodigo("ETIMEOUT", "RequestError"))).toBe(false);
  });

  it("un login rechazado NO se reintenta", () => {
    expect(esErrorTransitorio(conCodigo("ELOGIN", "ConnectionError"))).toBe(false);
  });

  it("errores de SQL (restricción, sintaxis, permisos) NO se reintentan", () => {
    expect(esErrorTransitorio(Object.assign(new Error("Violation of UNIQUE KEY"), { code: "EREQUEST", number: 2627 }))).toBe(false);
    expect(esErrorTransitorio(new Error("Invalid column name"))).toBe(false);
    expect(esErrorTransitorio(null)).toBe(false);
    expect(esErrorTransitorio("texto")).toBe(false);
  });
});

describe("¿la base no responde?", () => {
  it("cubre cortes, tiempos agotados y login rechazado, pero no errores de la consulta", () => {
    expect(esBaseNoDisponible(new BaseNoDisponible())).toBe(true);
    expect(esBaseNoDisponible(conCodigo("ECONNRESET"))).toBe(true);
    expect(esBaseNoDisponible(conCodigo("ELOGIN", "ConnectionError"))).toBe(true);
    expect(esBaseNoDisponible(conCodigo("ETIMEOUT", "RequestError"))).toBe(true);
    expect(esBaseNoDisponible(new Error("Invalid column name 'x'"))).toBe(false);
  });
});

describe("resumen para el log", () => {
  it("lleva nombre, código y mensaje, sin parámetros", () => {
    const err = Object.assign(new Error("Failed to connect"), { code: "ESOCKET", name: "ConnectionError", parametros: ["secreto"] });
    const r = resumenDeError(new BaseNoDisponible(err));
    expect(r).toEqual({ nombre: "ConnectionError", codigo: "ESOCKET", mensaje: "Failed to connect" });
    expect(JSON.stringify(r)).not.toContain("secreto");
  });
});

describe("guardias del texto SQL", () => {
  it("solo lectura: acepta un SELECT y rechaza escrituras, varias sentencias y utilidades", () => {
    expect(() => exigirSoloLectura("/* q:x */ SELECT a FROM t WHERE b = @b")).not.toThrow();
    for (const mala of ["UPDATE t SET a = 1", "SELECT 1; DROP TABLE t", "EXEC sp_who", "SELECT * INTO x FROM t", "DELETE FROM t"]) {
      expect(() => exigirSoloLectura(mala)).toThrow(/rechazada/);
    }
  });

  it("escritura acotada: INSERT, UPDATE y el folio sí; DELETE, DDL y otros procedimientos no", () => {
    expect(() => exigirEscrituraAcotada("INSERT INTO t (a) VALUES (@a)")).not.toThrow();
    expect(() => exigirEscrituraAcotada("UPDATE t SET a = @a WHERE id = @id")).not.toThrow();
    expect(() => exigirEscrituraAcotada("DECLARE @f varchar(16); EXEC tickets.sp_siguiente_folio_ticket @folio = @f OUTPUT; SELECT @f AS folio")).not.toThrow();
    for (const mala of ["DELETE FROM t", "DROP TABLE t", "ALTER TABLE t ADD x int", "TRUNCATE TABLE t", "EXEC sp_who", "EXEC xp_cmdshell 'dir'", "GRANT SELECT ON t TO u"]) {
      expect(() => exigirEscrituraAcotada(mala)).toThrow(/rechazada/);
    }
  });

  it("un valor dentro de un literal no dispara la guardia", () => {
    expect(() => exigirEscrituraAcotada("INSERT INTO t (a) VALUES ('DELETE FROM x')")).not.toThrow();
  });
});
