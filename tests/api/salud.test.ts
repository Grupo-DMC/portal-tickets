import { beforeEach, describe, expect, it, vi } from "vitest";

// Ninguna prueba abre una conexión real: la consulta pasa por un doble del ejecutor.
vi.setConfig({ testTimeout: 30_000 }); // la primera carga de la ruta compila módulos
const leer = vi.fn();

const BD = {
  DB_SERVER: "srv-ficticio.test",
  DB_NAME: "base_ficticia",
  DB_USER: "usuario_ficticio_xyz",
  DB_PASSWORD: "clave-ficticia-xyz",
  ADJUNTOS_DIR: "/tmp/adjuntos-de-prueba",
};

// La ruta recuerda el último resultado unos segundos: cada prueba carga una copia nueva.
async function cargarRuta() {
  vi.resetModules();
  const { fijarEjecutor } = await import("@/lib/db/ejecutor");
  fijarEjecutor({ leer, transaccion: vi.fn() });
  return (await import("@/app/api/salud/route")).GET;
}

beforeEach(() => {
  leer.mockReset();
  vi.unstubAllEnvs();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

describe("GET /api/salud", () => {
  it("con la base respondiendo: 200 y solo { ok: true }", async () => {
    for (const [k, v] of Object.entries(BD)) vi.stubEnv(k, v);
    leer.mockResolvedValue([{ conexion: 1 }]);
    const GET = await cargarRuta();
    const r = await GET();
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true });
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(leer).toHaveBeenCalledTimes(1);
    expect(String(leer.mock.calls[0][0])).toMatch(/^SELECT 1/);
  });

  it("no pide ningún token: es pública y no tiene variable de token", async () => {
    for (const [k, v] of Object.entries(BD)) vi.stubEnv(k, v);
    leer.mockResolvedValue([{ conexion: 1 }]);
    const GET = await cargarRuta();
    expect((await GET()).status).toBe(200);
  });

  it("si la base no responde: 503 y solo { ok: false }, sin filtrar el error del driver", async () => {
    for (const [k, v] of Object.entries(BD)) vi.stubEnv(k, v);
    leer.mockRejectedValue(new Error(`Login failed for user '${BD.DB_USER}' password ${BD.DB_PASSWORD} en ${BD.DB_SERVER}`));
    const GET = await cargarRuta();
    const r = await GET();
    expect(r.status).toBe(503);
    const crudo = JSON.stringify(await r.json());
    expect(crudo).toBe('{"ok":false}');
  });

  it("con el entorno incompleto: 503 sin consultar nada y sin nombrar variables ni valores", async () => {
    vi.stubEnv("DB_USER", BD.DB_USER);
    const GET = await cargarRuta();
    const r = await GET();
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ ok: false });
    expect(leer).not.toHaveBeenCalled();
  });

  it("si la consulta no devuelve 1, no está bien", async () => {
    for (const [k, v] of Object.entries(BD)) vi.stubEnv(k, v);
    leer.mockResolvedValue([{ conexion: 0 }]);
    const GET = await cargarRuta();
    expect((await GET()).status).toBe(503);
  });

  it("no expone nombre de servidor, base, usuario, versión ni secretos en ningún caso", async () => {
    for (const [k, v] of Object.entries(BD)) vi.stubEnv(k, v);
    vi.stubEnv("SESSION_SECRET", "z".repeat(40));
    leer.mockResolvedValue([{ conexion: 1, version: "Microsoft SQL Server 2022", servidor: BD.DB_SERVER }]);
    const GET = await cargarRuta();
    const r = await GET();
    const crudo = JSON.stringify(await r.json()) + JSON.stringify([...r.headers]);
    for (const secreto of [...Object.values(BD), "z".repeat(40), "Microsoft SQL Server"]) expect(crudo).not.toContain(secreto);
  });

  it("recuerda el resultado unos segundos: un monitor insistente no carga la base", async () => {
    for (const [k, v] of Object.entries(BD)) vi.stubEnv(k, v);
    leer.mockResolvedValue([{ conexion: 1 }]);
    const GET = await cargarRuta();
    await GET();
    await GET();
    await GET();
    expect(leer).toHaveBeenCalledTimes(1);
  });
});
