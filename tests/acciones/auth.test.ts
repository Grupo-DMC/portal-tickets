import bcrypt from "bcryptjs";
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

import { MAX_INTENTOS, autenticar, exigirSesion, reiniciarIntentos } from "@/lib/auth";
import { fijarEjecutor } from "@/lib/db/ejecutor";
import { BaseFalsa, crearMundo, type Mundo } from "../dobles/base-falsa";

const CLAVE = "clave-de-prueba-123";
const CORREO = "admin.a@a.test";
let mundo: Mundo;

beforeEach(() => {
  reiniciarIntentos();
  mundo = crearMundo();
  const hash = bcrypt.hashSync(CLAVE, 4);
  for (const c of mundo.cuentas) c.password_hash = hash;
  fijarEjecutor(new BaseFalsa(mundo));
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  fijarEjecutor(null);
  vi.unstubAllEnvs();
});

describe("autenticar (contra la base simulada)", () => {
  it("con la credencial correcta devuelve ok, el usuario y su empresa", async () => {
    const r = await autenticar(CORREO, CLAVE);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.usuario).toMatchObject({ correo: CORREO, tipo: "cliente", clienteId: 1, idReal: 11 });
      expect(r.sesionVersion).toBe(0);
      expect(r.usuario).not.toHaveProperty("passwordHash");
    }
  });

  it("normaliza el correo (mayúsculas y espacios)", async () => {
    expect((await autenticar(`  ${CORREO.toUpperCase()} `, CLAVE)).ok).toBe(true);
  });

  it("una cuenta de tienda entra con su empresa y sus tiendas", async () => {
    const r = await autenticar("multi.a@a.test", CLAVE);
    expect(r.ok && r.usuario).toMatchObject({ clienteId: 1, sucursales: [101, 102], roles: ["CLIENTE_TIENDA"] });
  });

  it("con clave incorrecta devuelve ok:false y los intentos restantes decrecen", async () => {
    const restantes: number[] = [];
    for (let i = 0; i < MAX_INTENTOS; i++) {
      const r = await autenticar(CORREO, "mala");
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.bloqueado).toBe(false);
        restantes.push(r.restantes);
      }
    }
    expect(restantes).toEqual([2, 1, 0]);
  });

  it("tras 3 fallos queda bloqueado aunque luego la clave sea correcta", async () => {
    for (let i = 0; i < MAX_INTENTOS; i++) await autenticar(CORREO, "mala");
    expect(await autenticar(CORREO, CLAVE)).toEqual({ ok: false, bloqueado: true, restantes: 0 });
  });

  it("un acierto antes del bloqueo reinicia la cuenta de fallos", async () => {
    await autenticar(CORREO, "mala");
    await autenticar(CORREO, "mala");
    expect((await autenticar(CORREO, CLAVE)).ok).toBe(true);
    expect(await autenticar(CORREO, "mala")).toMatchObject({ ok: false, bloqueado: false, restantes: MAX_INTENTOS - 1 });
  });

  it("el bloqueo es por correo: otro correo no se ve afectado", async () => {
    for (let i = 0; i < MAX_INTENTOS; i++) await autenticar("otro@ejemplo.test", "mala");
    expect((await autenticar(CORREO, CLAVE)).ok).toBe(true);
  });

  it("un correo desconocido da ok:false con la misma forma que una clave mala, sin delatarse", async () => {
    const desconocido = await autenticar("nadie@ejemplo.test", "lo-que-sea");
    reiniciarIntentos();
    const claveMala = await autenticar(CORREO, "mala");
    expect(desconocido).toEqual(claveMala);
    expect(desconocido).toEqual({ ok: false, bloqueado: false, restantes: MAX_INTENTOS - 1 });
  });

  it("una cuenta inactiva no entra ni con la clave correcta, y se cuenta como fallo", async () => {
    mundo.cuentas.find((c) => c.email === CORREO)!.activo = false;
    expect(await autenticar(CORREO, CLAVE)).toEqual({ ok: false, bloqueado: false, restantes: MAX_INTENTOS - 1 });
  });

  it("el correo viaja como parámetro, nunca dentro del texto SQL", async () => {
    const base = new BaseFalsa(mundo);
    fijarEjecutor(base);
    await autenticar("x@'; DROP TABLE t;--", CLAVE);
    for (const q of base.registro) {
      expect(q.texto).not.toContain("DROP TABLE");
      expect(q.params.email ?? q.params.id).toBe("x@'; drop table t;--"); // el login normaliza a minúsculas
    }
  });

  describe("las cuentas son las de sys_clientes", () => {
    it("una cuenta de local entra con su usuario (sin @)", async () => {
      mundo.cuentas.find((c) => c.id === 21)!.usuario = "tienda.a";
      const r = await autenticar("  Tienda.A ", CLAVE);
      expect(r.ok).toBe(true);
      if (r.ok) expect(r.usuario).toMatchObject({ idReal: 21, roles: ["CLIENTE_TIENDA"], sucursales: [101] });
    });

    it("un usuario de local no sirve con otra clave ni si no existe", async () => {
      mundo.cuentas.find((c) => c.id === 21)!.usuario = "tienda.a";
      expect((await autenticar("tienda.a", "otra-clave")).ok).toBe(false);
      expect((await autenticar("nadie.por.aqui", CLAVE)).ok).toBe(false);
    });

    it("una cuenta cuya empresa está inactiva no entra", async () => {
      mundo.cuentas.find((c) => c.id === 11)!.clienteInactivo = true;
      expect((await autenticar(CORREO, CLAVE)).ok).toBe(false);
    });

    it("una cuenta invitada que aún no acepta la invitación no entra", async () => {
      mundo.cuentas.find((c) => c.id === 11)!.invitada = true;
      expect((await autenticar(CORREO, CLAVE)).ok).toBe(false);
    });
  });
});

describe("exigirSesion", () => {
  it("exigirSesion sin cookie redirige a /login", async () => {
    await expect(exigirSesion()).rejects.toThrow("NEXT_REDIRECT:/login");
  });
});
