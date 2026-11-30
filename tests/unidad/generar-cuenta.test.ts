import bcrypt from "bcryptjs";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { generarClaveTemporal, hashearPassword } from "@/lib/password-hash";

// scripts/generar-cuenta.mjs escribe un script SQL nuevo y NO se conecta a ninguna base.
// Se ejecuta de verdad, pero en una carpeta temporal (GENERAR_CUENTA_RAIZ), sin tocar /sql.
const SCRIPT = path.resolve(__dirname, "../../scripts/generar-cuenta.mjs");
let raiz: string;

beforeEach(() => {
  raiz = mkdtempSync(path.join(tmpdir(), "cuenta-"));
  mkdirSync(path.join(raiz, "sql"));
  mkdirSync(path.join(raiz, "scripts"));
  for (const n of ["001_a", "002_b", "010_c"]) writeFileSync(path.join(raiz, "sql", `${n}.sql`), "-- vacío");
});

const correr = (args: string[]) =>
  spawnSync(process.execPath, ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", SCRIPT, ...args], {
    env: { ...process.env, GENERAR_CUENTA_RAIZ: raiz }, encoding: "utf8",
  });
const BASE = ["--cliente", "3", "--sucursal", "41", "--correo", "Tienda@Cliente.cl", "--nombre", "Ana Pérez", "--perfil", "CLIENTE_TIENDA"];
const nuevoSql = () => readdirSync(path.join(raiz, "sql")).filter((f) => /^011_/.test(f));

describe("scripts/generar-cuenta", () => {
  it("escribe un script SQL nuevo con el siguiente número libre y no ejecuta nada", () => {
    const r = correr([...BASE, "--cargo", "Encargada", "--telefono", "987654321"]);
    expect(r.status).toBe(0);
    expect(nuevoSql()).toEqual(["011_cuenta_tienda_tienda.sql"]);
    const sql = readFileSync(path.join(raiz, "sql", nuevoSql()[0]), "utf8");
    expect(sql).toContain("tienda@cliente.cl"); // el correo va en minúsculas
    expect(sql).toMatch(/INSERT INTO seguridad\.usuario_cliente/);
    expect(sql).toMatch(/INSERT INTO tickets\.usuario_perfil .*\n.*'CLIENTE_TIENDA', N'Encargada', '987654321'/);
    expect(sql).toMatch(/INSERT INTO tickets\.usuario_sucursal \(usuario_cliente_id, sucursal_id\) VALUES \(@id, 41\)/);
  });

  it("el script generado: sin DROP ni DELETE, repetible, en transacción y valida cliente y tienda", () => {
    correr(BASE);
    const sql = readFileSync(path.join(raiz, "sql", nuevoSql()[0]), "utf8");
    // La cabecera dice "sin DROP": se mira solo el SQL ejecutable.
    expect(sql.replace(/\/\*[\s\S]*?\*\//, "")).not.toMatch(/\b(DROP|DELETE|TRUNCATE|ALTER)\b/i);
    expect(sql).toMatch(/IF EXISTS \(SELECT 1 FROM seguridad\.usuario_cliente WHERE email = N'tienda@cliente\.cl'\)/);
    expect(sql).toMatch(/BEGIN TRANSACTION[\s\S]*COMMIT TRANSACTION/);
    expect(sql).toMatch(/clientes\.sucursal WHERE id = 41 AND cliente_id = @cliente/);
    expect(sql).toMatch(/Qué hace[\s\S]*Orden[\s\S]*Depende/); // cabecera
  });

  it("el archivo trae solo el hash; la contraseña queda en el archivo ignorado y coincide con el hash", () => {
    const r = correr(BASE);
    expect(r.stdout + r.stderr).not.toMatch(/Contraseña temporal:/);
    const sql = readFileSync(path.join(raiz, "sql", nuevoSql()[0]), "utf8");
    const hash = /N'(\$2b\$10\$[^']+)'/.exec(sql)![1];
    const [, , clave] = readFileSync(path.join(raiz, "scripts", ".claves-generadas.txt"), "utf8").trim().split("\t");
    expect(sql).not.toContain(clave);
    expect(clave).toHaveLength(14);
    expect(bcrypt.compareSync(clave, hash)).toBe(true);
  });

  it("--mostrar-clave la imprime en la consola", () => {
    expect(correr([...BASE, "--mostrar-clave"]).stdout).toMatch(/Contraseña temporal: \S{14}/);
  });

  it("escapa las comillas: un nombre con apóstrofe no rompe ni inyecta SQL", () => {
    const args = [...BASE];
    args[args.indexOf("Ana Pérez")] = "O'Brien'); DROP TABLE x;--";
    expect(correr(args).status).toBe(0);
    const sql = readFileSync(path.join(raiz, "sql", nuevoSql()[0]), "utf8");
    expect(sql).toContain("N'O''Brien''); DROP TABLE x;--'");
  });

  it.each([
    ["sin perfil válido", ["--perfil", "SUPERUSUARIO"]],
    ["con un correo inválido", ["--correo", "no-es-correo"]],
    ["con un cliente que no es número", ["--cliente", "1; DROP"]],
    ["con una sucursal que no es número", ["--sucursal", "abc"]],
    ["con un nombre demasiado corto", ["--nombre", "A"]],
    ["con un teléfono de 8 dígitos", ["--telefono", "12345678"]],
    ["con sucursales repetidas", ["--sucursal", "41,41"]],
  ])("rechaza una cuenta %s y no escribe nada", (_n, cambio) => {
    const args = [...BASE];
    for (let i = 0; i < cambio.length; i += 2) {
      const k = args.indexOf(cambio[i]);
      if (k >= 0) args[k + 1] = cambio[i + 1]; else args.push(cambio[i], cambio[i + 1]);
    }
    const r = correr(args);
    expect(r.status).toBe(1);
    expect(nuevoSql()).toEqual([]);
  });

  it("una tienda necesita sucursal; un administrador no la lleva (ve todas)", () => {
    const sinSucursal = BASE.filter((_, i) => i < 2 || i > 3);
    expect(correr(sinSucursal).status).toBe(1);
    expect(correr([...sinSucursal.map((x) => (x === "CLIENTE_TIENDA" ? "CLIENTE_ADMIN" : x))]).status).toBe(0);
    expect(correr([...BASE.map((x) => (x === "CLIENTE_TIENDA" ? "CLIENTE_ADMIN" : x))]).status).toBe(1);
  });

  it("varias sucursales se asignan todas", () => {
    correr(BASE.map((x) => (x === "41" ? "41,42" : x)));
    const sql = readFileSync(path.join(raiz, "sql", nuevoSql()[0]), "utf8");
    expect(sql).toMatch(/VALUES \(@id, 41\)[\s\S]*VALUES \(@id, 42\)/);
  });

  it("no tiene ninguna conexión a la base: no importa mssql ni pide variables de entorno de la base", () => {
    const fuente = readFileSync(SCRIPT, "utf8");
    expect(fuente).not.toMatch(/from "mssql"|require\("mssql"\)|lib\/db|DB_PASSWORD|getPool/);
  });

  it("la contraseña temporal es aleatoria y el hash es bcrypt", () => {
    const a = generarClaveTemporal();
    expect(a).toMatch(/^[A-Za-z2-9]{14}$/);
    expect(generarClaveTemporal()).not.toBe(a);
    expect(hashearPassword(a)).toMatch(/^\$2[aby]\$10\$/);
    expect(existsSync(SCRIPT)).toBe(true);
  });
});
