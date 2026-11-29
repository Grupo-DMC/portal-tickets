import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// lib/auth importa next/headers y next/navigation; fuera de una petición de Next lanzarían.
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({ get: vi.fn(), set: vi.fn(), delete: vi.fn() })),
  headers: vi.fn(async () => new Headers()),
}));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((destino: string) => {
    throw new Error(`NEXT_REDIRECT:${destino}`);
  }),
}));

import { MAX_INTENTOS, autenticar, cuentaDemo, exigirSesion, reiniciarIntentos } from "@/lib/auth";
import { CUENTA_DEMO } from "@/lib/data/mock/cuenta";

beforeEach(() => {
  reiniciarIntentos();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("autenticar (DATA_SOURCE=mock)", () => {
  it("con la credencial correcta devuelve ok y el usuario", async () => {
    const r = await autenticar(CUENTA_DEMO.correo, CUENTA_DEMO.password);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.usuario.correo).toBe(CUENTA_DEMO.correo);
      expect(r.sesionVersion).toBe(0);
      expect(r.usuario).not.toHaveProperty("passwordHash");
    }
  });

  it("normaliza el correo (mayúsculas y espacios)", async () => {
    const r = await autenticar(`  ${CUENTA_DEMO.correo.toUpperCase()} `, CUENTA_DEMO.password);
    expect(r.ok).toBe(true);
  });

  it("con clave incorrecta devuelve ok:false y los intentos restantes decrecen", async () => {
    const restantes: number[] = [];
    for (let i = 0; i < MAX_INTENTOS; i++) {
      const r = await autenticar(CUENTA_DEMO.correo, "mala");
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.bloqueado).toBe(false);
        restantes.push(r.restantes);
      }
    }
    expect(restantes).toEqual([2, 1, 0]);
  });

  it("tras 3 fallos queda bloqueado aunque luego la clave sea correcta", async () => {
    for (let i = 0; i < MAX_INTENTOS; i++) await autenticar(CUENTA_DEMO.correo, "mala");
    const r = await autenticar(CUENTA_DEMO.correo, CUENTA_DEMO.password);
    expect(r).toEqual({ ok: false, bloqueado: true, restantes: 0 });
  });

  it("un acierto antes del bloqueo reinicia la cuenta de fallos", async () => {
    await autenticar(CUENTA_DEMO.correo, "mala");
    await autenticar(CUENTA_DEMO.correo, "mala");
    expect((await autenticar(CUENTA_DEMO.correo, CUENTA_DEMO.password)).ok).toBe(true);
    const r = await autenticar(CUENTA_DEMO.correo, "mala");
    expect(r).toMatchObject({ ok: false, bloqueado: false, restantes: MAX_INTENTOS - 1 });
  });

  it("el bloqueo es por correo: otro correo no se ve afectado", async () => {
    for (let i = 0; i < MAX_INTENTOS; i++) await autenticar("otro@ejemplo.test", "mala");
    expect((await autenticar(CUENTA_DEMO.correo, CUENTA_DEMO.password)).ok).toBe(true);
  });

  it("un correo desconocido da ok:false con la misma forma que una clave mala, sin delatarse", async () => {
    const desconocido = await autenticar("nadie@ejemplo.test", "lo-que-sea");
    reiniciarIntentos();
    const claveMala = await autenticar(CUENTA_DEMO.correo, "mala");
    expect(desconocido).toEqual(claveMala);
    expect(desconocido).toEqual({ ok: false, bloqueado: false, restantes: MAX_INTENTOS - 1 });
  });

  it("también bloquea a un correo desconocido tras 3 intentos", async () => {
    for (let i = 0; i < MAX_INTENTOS; i++) await autenticar("nadie@ejemplo.test", "x");
    expect(await autenticar("nadie@ejemplo.test", "x")).toEqual({ ok: false, bloqueado: true, restantes: 0 });
  });

  it("una cuenta inactiva no entra ni con la clave correcta, y se cuenta como fallo", async () => {
    vi.resetModules();
    vi.doMock("@/lib/data", async () => {
      const { repoMock } = await import("@/lib/data/mock");
      const { usuario, passwordHash, sesionVersion } = (await repoMock.credencialPorCorreo(CUENTA_DEMO.correo))!;
      return {
        repo: async () => ({
          ...repoMock,
          credencialPorCorreo: async () => ({ usuario: { ...usuario, activo: false }, passwordHash, sesionVersion }),
        }),
      };
    });
    try {
      const auth = await import("@/lib/auth");
      auth.reiniciarIntentos();
      const r = await auth.autenticar(CUENTA_DEMO.correo, CUENTA_DEMO.password);
      expect(r).toEqual({ ok: false, bloqueado: false, restantes: MAX_INTENTOS - 1 });
    } finally {
      vi.doUnmock("@/lib/data");
    }
  });
});

describe("cuentaDemo / exigirSesion", () => {
  it("cuentaDemo expone la cuenta demo solo con DATA_SOURCE=mock", () => {
    expect(cuentaDemo()).toEqual({ correo: CUENTA_DEMO.correo, nombre: CUENTA_DEMO.nombre });
    vi.stubEnv("DATA_SOURCE", "db");
    expect(cuentaDemo()).toBeNull();
  });

  it("cuentaDemo no revela la contraseña", () => {
    expect(JSON.stringify(cuentaDemo())).not.toContain(CUENTA_DEMO.password);
  });

  it("exigirSesion sin cookie redirige a /login", async () => {
    await expect(exigirSesion()).rejects.toThrow("NEXT_REDIRECT:/login");
  });
});
