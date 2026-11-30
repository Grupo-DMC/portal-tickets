import { beforeEach, describe, expect, it, vi } from "vitest";

// La capa SQL se simula entera: ninguna consulta llega a un pool real.
vi.mock("@/lib/data/sql", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/lib/data/sql")>();
  return { ...real, consultaCon: vi.fn(), consulta: vi.fn() };
});

import { SoloLecturaError } from "@/lib/data/repositorio";
import { repoDb } from "@/lib/data/db";
import { leerCredencialPorCorreo, leerUsuarioPorId, leerUsuariosPortal } from "@/lib/data/db/usuarios";
import { consulta, consultaCon } from "@/lib/data/sql";
import type { NuevoTicket } from "@/lib/types";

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

describe("repoDb: solo lectura", () => {
  it("se identifica como fuente db", () => {
    expect(repoDb.fuente).toBe("db");
  });

  it("las cuatro escrituras lanzan SoloLecturaError", async () => {
    const datos = {} as NuevoTicket;
    await expect(repoDb.agregarComentario("TKT-2026-0001", "a", "b", [])).rejects.toBeInstanceOf(SoloLecturaError);
    await expect(repoDb.cambiarEstado("TKT-2026-0001", "Cerrado", "a")).rejects.toBeInstanceOf(SoloLecturaError);
    await expect(repoDb.valorarTicket("TKT-2026-0001", 5)).rejects.toBeInstanceOf(SoloLecturaError);
    await expect(repoDb.crearTicket(datos, "a")).rejects.toBeInstanceOf(SoloLecturaError);
  });

  it("el error de escritura explica que el portal está en solo lectura", async () => {
    await expect(repoDb.crearTicket({} as NuevoTicket, "a")).rejects.toThrow(/solo lectura.*crear un ticket/);
  });

  it("las escrituras no llegan a consultar la base", async () => {
    await repoDb.crearTicket({} as NuevoTicket, "a").catch(() => {});
    await repoDb.valorarTicket("x", 1).catch(() => {});
    expect(consultaConMock).not.toHaveBeenCalled();
    expect(consultaMock).not.toHaveBeenCalled();
  });
});

describe("repoDb: dominios sin tabla", () => {
  it("tickets() y cotizaciones() devuelven [] sin tocar la base", async () => {
    expect(await repoDb.tickets()).toEqual([]);
    expect(await repoDb.cotizaciones()).toEqual([]);
    expect(consultaConMock).not.toHaveBeenCalled();
    expect(consultaMock).not.toHaveBeenCalled();
  });

  it("el resto de dominios pendientes también salen vacíos sin consultar", async () => {
    expect(await repoDb.despachos()).toEqual([]);
    expect(await repoDb.credencialesLocales()).toEqual([]);
    expect(await repoDb.trabajosPlanificados()).toEqual([]);
    expect(await repoDb.usuariosCuenta()).toEqual([]);
    expect(await repoDb.notificaciones()).toEqual([]);
    const e = await repoDb.estadisticas();
    expect(e.meses).toEqual([]);
    expect(e.ranking).toEqual([]);
    expect(consultaConMock).not.toHaveBeenCalled();
  });

  it("avisa una sola vez por dominio pendiente", async () => {
    const warn = vi.mocked(console.warn);
    warn.mockClear();
    await repoDb.despachos();
    await repoDb.despachos();
    const avisos = warn.mock.calls.filter((c) => String(c[0]).includes("despachos"));
    expect(avisos.length).toBeLessThanOrEqual(1);
  });
});

describe("repoDb: lecturas con filas simuladas", () => {
  it("tecnicos() mapea los nombres devueltos por la consulta simulada", async () => {
    consultaConMock.mockResolvedValueOnce([{ nombre: "Camila Fuentes" }, { nombre: "Iván Reyes" }]);
    expect(await repoDb.tecnicos()).toEqual(["Camila Fuentes", "Iván Reyes"]);
    expect(consultaConMock).toHaveBeenCalledTimes(1);
  });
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

  it("una cuenta de cliente con perfil entra con su empresa, id real y tiendas", async () => {
    consultaConMock.mockResolvedValueOnce([]).mockResolvedValueOnce([{
      id: "7", cliente_id: "3", email: "ops@cliente.test", password_hash: "$2b$10$x", nombre: "Olga Paz", activo: true,
      sesion_version: 2, perfil: "CLIENTE_OPERACIONES", cargo: "Operaciones", telefono: null, sucursales: "11,12",
    }]);
    const c = await leerCredencialPorCorreo("ops@cliente.test");
    expect(c?.usuario).toMatchObject({ tipo: "cliente", idReal: 7, clienteId: 3, sucursales: [11, 12], roles: ["CLIENTE_OPERACIONES"] });
    expect(c!.usuario.id).toBeGreaterThan(1_000_000_000_000);
  });

  it("un encargado de tienda sin tienda asignada no entra", async () => {
    consultaConMock.mockResolvedValueOnce([]).mockResolvedValueOnce([{
      id: "8", cliente_id: "3", email: "t@cliente.test", password_hash: "$2b$10$x", nombre: "T", activo: true,
      sesion_version: 0, perfil: "CLIENTE_TIENDA", cargo: null, telefono: null, sucursales: null,
    }]);
    expect(await leerCredencialPorCorreo("t@cliente.test")).toBeNull();
  });

  it("consulta por parámetro: el correo no se interpola en el texto SQL", async () => {
    consultaConMock.mockResolvedValueOnce([]);
    await leerCredencialPorCorreo("x'; DROP TABLE t;--");
    const [texto, params] = consultaConMock.mock.calls[0];
    expect(texto).not.toContain("DROP TABLE");
    expect(params?.[0][0]).toBe("email");
    expect(params?.[0][2]).toBe("x'; DROP TABLE t;--");
  });
});

describe("leerUsuarioPorId", () => {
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
