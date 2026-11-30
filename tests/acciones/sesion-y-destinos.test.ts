import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

// Cookie de sesión controlada por cada test; lib/auth la lee con next/headers.
let cookieSesion: string | undefined;
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ get: () => (cookieSesion ? { value: cookieSesion } : undefined), set: vi.fn(), delete: vi.fn() })),
  headers: vi.fn(async () => new Headers()),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((destino: string) => {
    throw new Error(`NEXT_REDIRECT:${destino}`);
  }),
}));

import { exigirAdmin, exigirCliente, exigirSesion, inicioDe } from "@/lib/auth";
import { BASE_ID_CLIENTE } from "@/lib/data/db/usuarios";
import { fijarEjecutor } from "@/lib/db/ejecutor";
import { firmarToken } from "@/lib/session";
import { BaseFalsa, crearMundo } from "../dobles/base-falsa";

const idSesion = (idReal: number) => BASE_ID_CLIENTE + idReal;

beforeEach(() => {
  cookieSesion = undefined;
  const mundo = crearMundo();
  mundo.usuariosDmc.push({ id: 5, email: "coord@dmc.test", password_hash: "$2b$10$x", nombre: "Coordinación", activo: true, sesion_version: 0, roles: "ADMIN" });
  fijarEjecutor(new BaseFalsa(mundo));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => fijarEjecutor(null));

describe("a dónde va cada cuenta", () => {
  it("personal DMC a /mesa, encargado de tienda a /local y el resto de los clientes a /portal", () => {
    expect(inicioDe({ tipo: "dmc", roles: ["ADMIN"] })).toBe("/mesa");
    expect(inicioDe({ tipo: "dmc", roles: ["COORDINADOR"] })).toBe("/mesa");
    expect(inicioDe({ tipo: "cliente", roles: ["CLIENTE_ADMIN"] })).toBe("/portal");
    expect(inicioDe({ tipo: "cliente", roles: ["CLIENTE_OPERACIONES"] })).toBe("/portal");
    expect(inicioDe({ tipo: "cliente", roles: ["CLIENTE_TIENDA"] })).toBe("/local");
  });
});

describe("redirecciones por tipo de cuenta", () => {
  it("sin sesión todo va al login", async () => {
    await expect(exigirSesion()).rejects.toThrow("NEXT_REDIRECT:/login");
    await expect(exigirCliente()).rejects.toThrow("NEXT_REDIRECT:/login");
    await expect(exigirAdmin()).rejects.toThrow("NEXT_REDIRECT:/login");
  });

  it("un encargado de tienda que abre el portal del cliente o la mesa vuelve a /local", async () => {
    cookieSesion = await firmarToken(idSesion(21), 0, false);
    await expect(exigirCliente()).rejects.toThrow("NEXT_REDIRECT:/local");
    await expect(exigirAdmin()).rejects.toThrow("NEXT_REDIRECT:/local");
  });

  it("la cuenta de oficina del cliente que abre la mesa vuelve a /portal", async () => {
    cookieSesion = await firmarToken(idSesion(11), 0, false);
    await expect(exigirCliente()).resolves.toMatchObject({ clienteId: 1 });
    await expect(exigirAdmin()).rejects.toThrow("NEXT_REDIRECT:/portal");
  });

  it("el personal DMC entra a la mesa y el portal del cliente lo devuelve a /mesa", async () => {
    cookieSesion = await firmarToken(5, 0, false);
    await expect(exigirAdmin()).resolves.toBeDefined();
    await expect(exigirCliente()).rejects.toThrow("NEXT_REDIRECT:/mesa");
  });

  it("una sesión cuya versión cambió (cerrada en otro equipo) deja de valer", async () => {
    cookieSesion = await firmarToken(idSesion(11), 7, false);
    await expect(exigirSesion()).rejects.toThrow("NEXT_REDIRECT:/login");
  });
});
