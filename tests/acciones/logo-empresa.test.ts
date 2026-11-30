import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// El logo sale de la empresa de la SESIÓN. La sesión la controla cada prueba.
let sesion: { usuario: { tipo: "cliente" | "dmc"; clienteId: number | null } } | null = null;
vi.mock("@/lib/auth", () => ({ getSesion: vi.fn(async () => sesion) }));

import { GET } from "@/app/api/empresa/logo/route";
import { fijarEjecutor } from "@/lib/db/ejecutor";
import { hayLogo } from "@/lib/dmc/servidor/logo";
import { olvidarObjetos } from "@/lib/dmc/servidor/objetos";
import { BaseFalsa, crearMundo, type Mundo } from "../dobles/base-falsa";

let mundo: Mundo;
const PNG_A = Buffer.from([0x89, 0x50, 0x4e, 0x47, 1, 1, 1]);
const PNG_B = Buffer.from([0x89, 0x50, 0x4e, 0x47, 2, 2, 2]);

beforeEach(() => {
  olvidarObjetos();
  mundo = crearMundo();
  mundo.logos = { 1: { mime: "image/png", contenido: PNG_A }, 2: { mime: "image/png", contenido: PNG_B } };
  fijarEjecutor(new BaseFalsa(mundo));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => fijarEjecutor(null));

const bytes = async (r: Response) => Buffer.from(await r.arrayBuffer());

describe("GET /api/empresa/logo", () => {
  it("cada empresa recibe SU logo y nunca el de otra", async () => {
    sesion = { usuario: { tipo: "cliente", clienteId: 1 } };
    expect(await bytes(await GET())).toEqual(PNG_A);
    sesion = { usuario: { tipo: "cliente", clienteId: 2 } };
    expect(await bytes(await GET())).toEqual(PNG_B);
  });

  it("responde con el tipo guardado, en caché privada y sin adivinar el contenido", async () => {
    sesion = { usuario: { tipo: "cliente", clienteId: 1 } };
    const r = await GET();
    expect(r.headers.get("Content-Type")).toBe("image/png");
    expect(r.headers.get("Cache-Control")).toBe("private, max-age=300");
    expect(r.headers.get("X-Content-Type-Options")).toBe("nosniff");
  });

  it("sin sesión o con una cuenta de DMC responde 404", async () => {
    sesion = null;
    expect((await GET()).status).toBe(404);
    sesion = { usuario: { tipo: "dmc", clienteId: null } };
    expect((await GET()).status).toBe(404);
  });

  it("una empresa sin logo responde 404", async () => {
    mundo.logos = {};
    sesion = { usuario: { tipo: "cliente", clienteId: 1 } };
    expect((await GET()).status).toBe(404);
  });

  it("un tipo que no es imagen permitida (p. ej. SVG) no se sirve", async () => {
    mundo.logos = { 1: { mime: "image/svg+xml", contenido: Buffer.from("<svg onload=alert(1)>") } };
    sesion = { usuario: { tipo: "cliente", clienteId: 1 } };
    expect((await GET()).status).toBe(404);
  });

  it("si la tabla del script 010 aún no existe, no falla: no hay logo", async () => {
    mundo.hayTablaLogo = false;
    sesion = { usuario: { tipo: "cliente", clienteId: 1 } };
    expect((await GET()).status).toBe(404);
    expect(await hayLogo(1)).toBe(false);
  });

  it("si la base no responde, 503 sin detalles", async () => {
    const base = new BaseFalsa(mundo);
    fijarEjecutor(base);
    sesion = { usuario: { tipo: "cliente", clienteId: 1 } };
    const { BaseNoDisponible } = await import("@/lib/db/errores");
    base.fallar = () => new BaseNoDisponible(new Error("srv-ficticio"));
    const r = await GET();
    expect(r.status).toBe(503);
    expect(await r.text()).toBe("");
  });
});
