import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Red de seguridad: el código no puede volver a depender de un cliente fijo, de datos de
// demostración ni de una fecha fija. Recorre el código de la aplicación (no las pruebas).

const RAIZ = path.resolve(__dirname, "../..");
const CARPETAS = ["app", "components", "lib"];

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    return statSync(p).isDirectory() ? archivos(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}
const fuentes = CARPETAS.flatMap((c) => archivos(path.join(RAIZ, c))).map((p) => ({
  ruta: path.relative(RAIZ, p).split(path.sep).join("/"),
  texto: readFileSync(p, "utf8"),
}));

const PROHIBIDO: [string, RegExp][] = [
  ["PORTAL_CLIENTE_ID", /PORTAL_CLIENTE_ID/],
  ["DATA_SOURCE (ya no hay modo demostración)", /DATA_SOURCE/],
  ["datos de demostración (mock)", /lib\/data\/mock|repoMock|CUENTA_DEMO|SOLUCION_DEMO|AHORA_DEMO|CLIENTE_DEMO|estadoDemo/],
  ["el cliente de la demo", /\bPUMA\b|\bPuma\b|Sofia Ayala|Sofía Ayala|88\.887\.900/],
  ["la fecha fija del prototipo", /Date\.UTC\(\s*2026\s*,\s*10\s*,\s*25/],
];

describe("el código no tiene clientes, datos ni fechas fijas", () => {
  it.each(PROHIBIDO)("sin %s", (_nombre, rx) => {
    const infractores = fuentes.filter((f) => !f.ruta.startsWith("app/login/") && rx.test(f.texto)).map((f) => f.ruta); // el login solo lo menciona en comentarios
    expect(infractores).toEqual([]);
  });

  it("el cliente de una consulta nunca sale de una variable de entorno", () => {
    const infractores = fuentes.filter((f) => /process\.env\.[A-Z_]*CLIENTE/.test(f.texto)).map((f) => f.ruta);
    expect(infractores).toEqual([]);
  });

  it("nada del código escribe una credencial: ninguna clave ni contraseña literal", () => {
    const rx = /(password|passwd|pwd|secret)\s*[:=]\s*["'`][^"'`\s]{8,}["'`]/i;
    const infractores = fuentes.filter((f) => !f.ruta.startsWith("app/login/") && rx.test(f.texto)).map((f) => f.ruta);
    expect(infractores).toEqual([]);
  });
});
