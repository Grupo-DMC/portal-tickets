import { describe, expect, it } from "vitest";
import { exigirSoloLectura } from "@/lib/data/sql";

describe("exigirSoloLectura: lo que acepta", () => {
  it.each([
    ["SELECT simple", "SELECT id, nombre FROM clientes.sucursal WHERE id = @id"],
    ["SELECT en minúsculas con espacios iniciales", "   select 1"],
    ["SELECT terminado en punto y coma", "SELECT 1;"],
    ["WITH ... SELECT", "WITH x AS (SELECT 1 AS a) SELECT a FROM x"],
    ["comentario de línea con DELETE", "-- DELETE FROM x\nSELECT 1"],
    ["comentario de bloque con DROP", "/* DROP TABLE x; */ SELECT 1"],
    ["literal que contiene DELETE", "SELECT id FROM t WHERE nota = 'DELETE FROM usuarios; DROP TABLE x'"],
    ["literal con comilla escapada", "SELECT id FROM t WHERE nota = 'it''s an INSERT; ok'"],
    ["nombres de columna que solo contienen la palabra", "SELECT updated_at, deleted_flag, intocable FROM t"],
  ])("acepta %s", (_nombre, texto) => {
    expect(() => exigirSoloLectura(texto)).not.toThrow();
  });
});

describe("exigirSoloLectura: lo que rechaza", () => {
  it.each([
    ["INSERT", "INSERT INTO t (a) VALUES (1)"],
    ["UPDATE", "UPDATE t SET a = 1"],
    ["DELETE", "DELETE FROM t"],
    ["DROP", "DROP TABLE t"],
    ["EXEC", "EXEC sp_who"],
    ["EXECUTE", "EXECUTE dbo.algo"],
    ["TRUNCATE", "TRUNCATE TABLE t"],
    ["MERGE", "MERGE t USING s ON 1=1 WHEN MATCHED THEN DELETE"],
  ])("rechaza %s como sentencia", (_nombre, texto) => {
    expect(() => exigirSoloLectura(texto)).toThrow(/solo lectura|solo admite SELECT/);
  });

  it("rechaza SELECT ... INTO", () => {
    expect(() => exigirSoloLectura("SELECT a INTO copia FROM t")).toThrow(/"INTO"/);
  });

  it("rechaza NEXT VALUE FOR (consume una secuencia)", () => {
    expect(() => exigirSoloLectura("SELECT NEXT VALUE FOR tecnico.seq")).toThrow(/NEXT VALUE FOR/i);
  });

  it("rechaza múltiples sentencias separadas por ;", () => {
    expect(() => exigirSoloLectura("SELECT 1; SELECT 2")).toThrow(/varias sentencias/);
    expect(() => exigirSoloLectura("SELECT 1; DELETE FROM t")).toThrow();
  });

  it("rechaza una escritura escondida tras un WITH", () => {
    expect(() => exigirSoloLectura("WITH x AS (SELECT 1 a) DELETE FROM t")).toThrow(/DELETE/);
  });

  it("rechaza funciones de conjunto de filas externas y procedimientos de sistema", () => {
    expect(() => exigirSoloLectura("SELECT * FROM OPENROWSET('x','y','z')")).toThrow(/OPENROWSET/);
    expect(() => exigirSoloLectura("SELECT xp_cmdshell")).toThrow(/xp_/);
  });

  it("rechaza texto vacío o que no empieza por SELECT/WITH", () => {
    expect(() => exigirSoloLectura("")).toThrow(/solo admite SELECT/);
    expect(() => exigirSoloLectura("  ; ")).toThrow(/solo admite SELECT/);
    expect(() => exigirSoloLectura("DECLARE @a int")).toThrow(/solo admite SELECT/);
  });

  // Un `--` DENTRO de un literal no debe arrastrar la comilla de cierre ni esconder la segunda
  // sentencia: sinLiteralesNiComentarios recorre en un solo paso, en orden de aparición.
  it("rechaza una escritura escondida tras un `--` dentro de un literal", () => {
    expect(() => exigirSoloLectura("SELECT 'x -- ' ; DELETE FROM t --'")).toThrow();
  });

  it("un comentario no puede esconder el inicio de la sentencia", () => {
    expect(() => exigirSoloLectura("/* SELECT */ DELETE FROM t")).toThrow();
  });
});
