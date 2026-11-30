import { beforeEach, describe, expect, it, vi } from "vitest";

// La capa SQL se simula entera: ninguna consulta llega a un pool real.
vi.mock("@/lib/data/sql", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/data/sql")>();
  return { ...real, consultaCon: vi.fn(), consulta: vi.fn() };
});

import { leerCredencialPorCorreo, leerUsuarioPorId, leerUsuariosPortal } from "@/lib/data/db/usuarios";
import { consulta, consultaCon } from "@/lib/data/sql";

const consultaConMock = vi.mocked(consultaCon);
const consultaMock = vi.mocked(consulta);

const fila = (roles: string | null, extra: Record<string, unknown> = {}) => ({
  id: "15",
  email: "persona@dmc.test",
  password_hash: "$2b$10$hashficticiohashficticiohashficticiohashficticiohashfic",
  nombre: "Ana María López",
  telefono: "+56 9 1111 2222",
  activo: true,
  sesion_version: "4",
  roles,
  ...extra,
});

beforeEach(() => {
  consultaConMock.mockReset();
  // Sin fila preparada, una consulta no devuelve nada (p. ej. la búsqueda en usuario_cliente).
  consultaConMock.mockResolvedValue([]);
  consultaMock.mockReset();
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("leerCredencialPorCorreo", () => {
  it.each([
    ["una cuenta sin roles", null],
    ["un rol de cliente", "CLIENTE_ADMIN"],
    ["roles desconocidos", "TECNICO,INVITADO"],
    ["solo roles de cliente", "CLIENTE_TIENDA,CLIENTE_OPERACIONES"],
  ])("devuelve null para %s", async (_nombre, roles) => {
    consultaConMock.mockResolvedValueOnce([fila(roles)]);
    expect(await leerCredencialPorCorreo("persona@dmc.test")).toBeNull();
  });

  it("devuelve null si no hay fila para el correo", async () => {
    consultaConMock.mockResolvedValueOnce([]);
    expect(await leerCredencialPorCorreo("nadie@dmc.test")).toBeNull();
  });

  it("devuelve el usuario para ADMIN", async () => {
    consultaConMock.mockResolvedValueOnce([fila("ADMIN")]);
    const c = await leerCredencialPorCorreo("persona@dmc.test");
    expect(c).not.toBeNull();
    expect(c!.usuario).toMatchObject({
      id: 15, correo: "persona@dmc.test", nombre: "Ana María López", iniciales: "AM", roles: ["ADMIN"], activo: true, tel: "+56 9 1111 2222",
    });
    expect(c!.sesionVersion).toBe(4);
    expect(c!.passwordHash).toMatch(/^\$2b\$/);
  });

  it("devuelve el usuario para COORDINADOR", async () => {
    consultaConMock.mockResolvedValueOnce([fila("COORDINADOR")]);
    const c = await leerCredencialPorCorreo("persona@dmc.test");
    expect(c?.usuario.roles).toEqual(["COORDINADOR"]);
  });

  it("con varios roles los ordena y el primero define la etiqueta", async () => {
    consultaConMock.mockResolvedValueOnce([fila("COORDINADOR,ADMIN")]);
    const c = await leerCredencialPorCorreo("persona@dmc.test");
    expect(c?.usuario.roles).toEqual(["ADMIN", "COORDINADOR"]);
    expect(c?.usuario.rol).toBe("Administrador DMC");
  });

  it("un rol de DMC mezclado con uno de cliente sigue entrando como personal DMC", async () => {
    consultaConMock.mockResolvedValueOnce([fila("CLIENTE_ADMIN,COORDINADOR")]);
    const c = await leerCredencialPorCorreo("persona@dmc.test");
    expect(c?.usuario.roles).toContain("COORDINADOR");
  });

  it("sin nombre usa el correo como nombre", async () => {
    consultaConMock.mockResolvedValueOnce([fila("ADMIN", { nombre: "  ", telefono: null })]);
    const c = await leerCredencialPorCorreo("persona@dmc.test");
    expect(c?.usuario.nombre).toBe("persona@dmc.test");
    expect(c?.usuario.tel).toBe("");
  });

  it("si no es personal DMC, busca entre las cuentas de cliente de sys_clientes (portal.cuenta)", async () => {
    consultaConMock.mockResolvedValueOnce([]).mockResolvedValueOnce([{ id: "7", cliente_id: "3" }]).mockResolvedValueOnce([{
      id: "7", cliente_id: "3", email: "ops@cliente.test", password_hash: "$2b$10$x", nombre: "Olga Paz", activo: true,
      sesion_version: 2, ultimo_acceso: "2026-11-01T10:00:00", cliente_activo: true, alcance_tipo: "regiones", cargo: "Operaciones",
      telefono: null, rol_codigo: "r-zona", permisos: "dash,suc,vis,tk", invitaciones: 0, suc_todo: null, suc_regiones: "11,12", suc_asignadas: null,
    }]);
    const c = await leerCredencialPorCorreo("ops@cliente.test");
    expect(c?.usuario).toMatchObject({ tipo: "cliente", idReal: 7, clienteId: 3, sucursales: [11, 12], roles: ["CLIENTE_OPERACIONES"] });
    expect(c!.usuario.id).toBeGreaterThan(1_000_000_000_000);
    expect(consultaConMock.mock.calls[2][0]).toMatch(/portal\.cuenta/);
  });

  it("un usuario sin @ (cuenta de local) no consulta al personal DMC: va directo a portal.cuenta", async () => {
    consultaConMock.mockResolvedValueOnce([]);
    expect(await leerCredencialPorCorreo("puma.mall.paseo")).toBeNull();
    expect(consultaConMock).toHaveBeenCalledTimes(1);
    expect(consultaConMock.mock.calls[0][0]).toMatch(/pc\.usuario = @id/);
  });

  it("consulta por parámetro: el correo no se interpola en el texto SQL", async () => {
    consultaConMock.mockResolvedValueOnce([]);
    await leerCredencialPorCorreo("x@'; DROP TABLE t;--");
    const [texto, params] = consultaConMock.mock.calls[0];
    expect(texto).not.toContain("DROP TABLE");
    expect(params?.[0][0]).toBe("email");
    expect(params?.[0][2]).toBe("x@'; DROP TABLE t;--");
  });
});

describe("leerUsuarioPorId", () => {
  it("un id de cuenta de cliente (con BASE_ID_CLIENTE) lee las cuentas de cliente con el id real", async () => {
    consultaConMock.mockResolvedValueOnce([{ id: "7", cliente_id: "3" }]).mockResolvedValueOnce([]);
    expect(await leerUsuarioPorId(1_000_000_000_000 + 7)).toBeNull();
    const [quien, ficha] = consultaConMock.mock.calls;
    expect(quien[0]).toMatch(/seguridad\.usuario_cliente/);
    expect(quien[1]?.[0][2]).toBe(7);
    expect(ficha[0]).toMatch(/portal\.cuenta/);
  });

  it("devuelve null para un rol que no es de DMC", async () => {
    consultaConMock.mockResolvedValueOnce([fila("CLIENTE_ADMIN")]);
    expect(await leerUsuarioPorId(15)).toBeNull();
  });

  it("devuelve usuario y versión de sesión para ADMIN, sin exponer el hash", async () => {
    consultaConMock.mockResolvedValueOnce([fila("ADMIN")]);
    const r = await leerUsuarioPorId(15);
    expect(r?.usuario.id).toBe(15);
    expect(r?.sesionVersion).toBe(4);
    expect(r).not.toHaveProperty("passwordHash");
  });
});

describe("leerUsuariosPortal (panel de administración)", () => {
  it("no pide password_hash y marca quién tiene acceso al portal", async () => {
    consultaConMock.mockResolvedValueOnce([
      { id: "1", email: "ana@dmc.test", nombre: "Ana", activo: true, roles: "ADMIN" },
      { id: "2", email: "tec@dmc.test", nombre: null, activo: false, roles: "TECNICO" },
      { id: "3", email: "sin@dmc.test", nombre: "Sin roles", activo: true, roles: null },
    ]);
    const r = await leerUsuariosPortal();
    expect(String(consultaConMock.mock.calls[0][0])).not.toMatch(/password/i);
    expect(r).toEqual([
      { id: 1, nombre: "Ana", correo: "ana@dmc.test", roles: ["ADMIN"], accesoPortal: true, activo: true },
      { id: 2, nombre: "tec@dmc.test", correo: "tec@dmc.test", roles: ["TECNICO"], accesoPortal: false, activo: false },
      { id: 3, nombre: "Sin roles", correo: "sin@dmc.test", roles: [], accesoPortal: false, activo: true },
    ]);
  });
});
