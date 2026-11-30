import { beforeEach, describe, expect, it, vi } from "vitest";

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
// getSesion va con React.cache: sin una petición de Next no memoriza y cada llamada relee la cookie.

import { exigirAdmin, inicioDe } from "@/lib/auth";
import { CUENTA_DEMO, CUENTA_DEMO_ADMIN } from "@/lib/data/mock/cuenta";
import { repoMock } from "@/lib/data/mock";
import { firmarToken } from "@/lib/session";

beforeEach(() => {
  cookieSesion = undefined;
  vi.stubEnv("SESSION_SECRET", "x".repeat(40));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("exigirAdmin", () => {
  it("sin sesión redirige al login", async () => {
    await expect(exigirAdmin()).rejects.toThrow("NEXT_REDIRECT:/login");
  });

  it("un cliente con sesión válida NO entra: vuelve a su portal", async () => {
    cookieSesion = await firmarToken(CUENTA_DEMO.id, 0, false);
    await expect(exigirAdmin()).rejects.toThrow("NEXT_REDIRECT:/portal");
    await expect(exigirAdmin("admin.usuarios")).rejects.toThrow("NEXT_REDIRECT:/portal");
  });

  it("el administrador entra al panel y a la pantalla de usuarios", async () => {
    cookieSesion = await firmarToken(CUENTA_DEMO_ADMIN.id, 0, false);
    const s = await exigirAdmin();
    expect(s.usuario.correo).toBe(CUENTA_DEMO_ADMIN.correo);
    await expect(exigirAdmin("admin.usuarios")).resolves.toBeDefined();
  });
});

describe("inicioDe", () => {
  it("personal DMC a /mesa, encargado a /local y el resto de los clientes a /portal", () => {
    expect(inicioDe({ tipo: "dmc", roles: ["ADMIN"] })).toBe("/mesa");
    expect(inicioDe({ tipo: "dmc", roles: ["COORDINADOR"] })).toBe("/mesa");
    expect(inicioDe({ tipo: "cliente", roles: ["CLIENTE_ADMIN"] })).toBe("/portal");
    expect(inicioDe({ tipo: "cliente", roles: ["CLIENTE_OPERACIONES"] })).toBe("/portal");
    expect(inicioDe({ tipo: "cliente", roles: ["CLIENTE_TIENDA"] })).toBe("/local");
  });
});

describe("cuenta demo de administración (mock)", () => {
  it("es ADMIN y la de cliente no", async () => {
    expect((await repoMock.usuarioPorId(CUENTA_DEMO_ADMIN.id))?.usuario.roles).toEqual(["ADMIN"]);
    expect((await repoMock.usuarioPorId(CUENTA_DEMO.id))?.usuario.roles).toEqual(["CLIENTE_ADMIN"]);
  });

  it("usuariosPortal no expone contraseñas ni hashes", async () => {
    const lista = await repoMock.usuariosPortal();
    expect(lista.map((u) => u.correo)).toContain(CUENTA_DEMO_ADMIN.correo);
    const texto = JSON.stringify(lista);
    expect(texto).not.toContain(CUENTA_DEMO_ADMIN.password);
    expect(texto).not.toMatch(/hash|\$2[aby]\$/i);
  });
});
