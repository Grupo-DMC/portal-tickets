import { beforeEach, describe, expect, it, vi } from "vitest";

// La capa SQL se simula entera: ninguna consulta llega a un pool real.
vi.mock("@/lib/data/sql", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/data/sql")>();
  return { ...real, consultaCon: vi.fn(), consulta: vi.fn() };
});

import {
  BASE_ID_CLIENTE,
  leerCuentaPortalPorId,
  leerCuentaPortalPorIdentificador,
  mapearCuentaPortal,
} from "@/lib/data/db/cuentas-portal";
import { consultaCon } from "@/lib/data/sql";
import { exigirSoloLectura } from "@/lib/db/guardias";

const consultaConMock = vi.mocked(consultaCon);

const fila = (extra: Record<string, unknown> = {}) => ({
  id: "15",
  cliente_id: "3",
  email: "jefa@puma.test",
  nombre: "Sofía Ayala",
  password_hash: "$2b$12$hashficticiohashficticiohashficticiohashficticiohashfic",
  activo: true,
  sesion_version: "4",
  ultimo_acceso: "2026-11-01T10:00:00",
  cliente_activo: true,
  alcance_tipo: "todo",
  cargo: "Jefa de operaciones",
  telefono: "+56912345678",
  rol_codigo: "r-adm",
  permisos: "dash,suc,vis,pdf,tk,cot,cred,usr,rol",
  invitaciones: 0,
  suc_todo: "11,12,13",
  suc_regiones: null,
  suc_asignadas: null,
  ...extra,
});

const local = (extra: Record<string, unknown> = {}) =>
  fila({ rol_codigo: "r-local", alcance_tipo: "sucursales", permisos: "suc,vis,tk", suc_todo: null, suc_asignadas: "41", ...extra });
const zona = (extra: Record<string, unknown> = {}) =>
  fila({ rol_codigo: "r-zona", alcance_tipo: "regiones", permisos: "dash,suc,vis,pdf,tk,cot", suc_todo: null, suc_regiones: "21,22", ...extra });

beforeEach(() => {
  consultaConMock.mockReset();
  consultaConMock.mockResolvedValue([]);
});

describe("mapearCuentaPortal", () => {
  it("el administrador del cliente entra como CLIENTE_ADMIN, sin lista de tiendas (ve todas)", () => {
    const c = mapearCuentaPortal(fila())!;
    expect(c.usuario).toMatchObject({
      id: BASE_ID_CLIENTE + 15, idReal: 15, tipo: "cliente", clienteId: 3, roles: ["CLIENTE_ADMIN"],
      correo: "jefa@puma.test", nombre: "Sofía Ayala", iniciales: "SA", cargo: "Jefa de operaciones", tel: "912345678",
      activo: true, sucursales: [],
    });
    expect(c.sesionVersion).toBe(4);
  });

  it("un jefe de zona entra como CLIENTE_OPERACIONES con las tiendas de sus regiones", () => {
    const c = mapearCuentaPortal(zona())!;
    expect(c.usuario.roles).toEqual(["CLIENTE_OPERACIONES"]);
    expect(c.usuario.sucursales).toEqual([21, 22]);
  });

  it("una cuenta de local entra como CLIENTE_TIENDA con su tienda", () => {
    const c = mapearCuentaPortal(local())!;
    expect(c.usuario.roles).toEqual(["CLIENTE_TIENDA"]);
    expect(c.usuario.sucursales).toEqual([41]);
  });

  it("una cuenta de tienda sin ninguna tienda activa se trata como inexistente", () => {
    expect(mapearCuentaPortal(local({ suc_asignadas: null }))).toBeNull();
  });

  it("un jefe de zona sin tiendas entra, pero sin ver ninguna (no se le abre todo)", () => {
    const c = mapearCuentaPortal(zona({ suc_regiones: null }))!;
    expect(c.usuario.sucursales).toEqual([]);
    expect(c.usuario.roles).toEqual(["CLIENTE_OPERACIONES"]);
  });

  it("sin el permiso de tickets en su rol no entra", () => {
    expect(mapearCuentaPortal(fila({ permisos: "dash,suc,vis" }))).toBeNull();
    expect(mapearCuentaPortal(fila({ permisos: null }))).toBeNull();
  });

  it("sin rol (sin portal.cuenta) no entra", () => {
    expect(mapearCuentaPortal(fila({ rol_codigo: null }))).toBeNull();
  });

  it.each([
    ["la cuenta está inactiva", { activo: false }],
    ["la empresa está inactiva", { cliente_activo: false }],
    ["nunca entró y tiene una invitación vigente", { ultimo_acceso: null, invitaciones: 1 }],
  ])("queda inactiva si %s (la sesión no vale)", (_t, extra) => {
    expect(mapearCuentaPortal(fila(extra))!.usuario.activo).toBe(false);
  });

  it("una invitación vigente no bloquea a quien ya entró alguna vez", () => {
    expect(mapearCuentaPortal(fila({ invitaciones: 2 }))!.usuario.activo).toBe(true);
  });

  it("ignora ids de tienda que no sean números válidos y los repetidos", () => {
    const c = mapearCuentaPortal(zona({ suc_regiones: "21, x ,22,21,0,-3" }))!;
    expect(c.usuario.sucursales).toEqual([21, 22]);
  });
});

describe("lectura por identificador y por id", () => {
  /** Paso 1 (quién es) y paso 2 (rol y tiendas). */
  const responder = (f: ReturnType<typeof fila>) =>
    consultaConMock.mockResolvedValueOnce([{ id: f.id, cliente_id: f.cliente_id }]).mockResolvedValueOnce([f]);

  it("un correo se identifica en ámbito de login y la ficha se lee acotada a su cliente", async () => {
    responder(fila());
    const c = await leerCuentaPortalPorIdentificador("jefa@puma.test");
    expect(c!.usuario.id).toBe(BASE_ID_CLIENTE + 15);
    const [quien, ficha] = consultaConMock.mock.calls;
    expect(quien[0]).toMatch(/WHERE u\.email = @id/);
    expect(quien[1]).toEqual([["id", expect.anything(), "jefa@puma.test"]]);
    expect(quien[2]).toEqual({ login: true });
    expect(ficha[0]).toMatch(/WHERE u\.id = @id AND u\.cliente_id = @cliente/);
    expect(ficha[1]!.map(([n, , v]) => [n, v])).toEqual([["id", 15], ["cliente", 3]]);
    expect(ficha[2]).toBeUndefined(); // ya no es ámbito de login
  });

  it("sin @ busca por el usuario de la cuenta de local (portal.cuenta.usuario)", async () => {
    responder(local());
    const c = await leerCuentaPortalPorIdentificador("puma.mall.paseo.valdivia");
    expect(c!.usuario.roles).toEqual(["CLIENTE_TIENDA"]);
    expect(consultaConMock.mock.calls[0][0]).toMatch(/WHERE pc\.usuario = @id/);
  });

  it("si no hay cuenta, devuelve null sin pedir la ficha", async () => {
    expect(await leerCuentaPortalPorIdentificador("nadie@puma.test")).toBeNull();
    expect(await leerCuentaPortalPorId(999)).toBeNull();
    expect(consultaConMock).toHaveBeenCalledTimes(2);
  });

  it("por id lee con el id real, no con el del token", async () => {
    responder(fila());
    const r = await leerCuentaPortalPorId(15);
    expect(r!.usuario.idReal).toBe(15);
    expect(r!.sesionVersion).toBe(4);
    expect(consultaConMock.mock.calls[0][1]![0][2]).toBe(15);
  });

  it("las consultas pasan el guardia de solo lectura y la ficha une siempre por el cliente de la cuenta", async () => {
    responder(fila());
    await leerCuentaPortalPorIdentificador("a@b.cl");
    const textos = consultaConMock.mock.calls.map((c) => c[0]);
    expect(textos).toHaveLength(2);
    for (const texto of textos) expect(() => exigirSoloLectura(texto)).not.toThrow();
    expect(textos[1]).toMatch(/r\.cliente_id = pc\.cliente_id/);
    expect(textos[1]).toMatch(/s\.cliente_id = u\.cliente_id/);
  });
});
