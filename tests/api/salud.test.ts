import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Pool simulado: ningún test de esta ruta abre una conexión real.
const consulta = vi.fn();
vi.mock("@/lib/db/pool", () => ({
  getPool: vi.fn(async () => ({ request: () => ({ query: consulta }) })),
}));

import { GET } from "@/app/api/salud/route";
import { getPool } from "@/lib/db/pool";

const TOKEN = "token-de-prueba-123";
const BD = {
  DATA_SOURCE: "db",
  DB_SERVER: "srv-ficticio.test",
  DB_NAME: "base_ficticia",
  DB_USER: "usuario_ficticio_xyz",
  DB_PASSWORD: "clave-ficticia-xyz",
  PORTAL_CLIENTE_ID: "7",
};

function peticion(autorizacion?: string) {
  return new NextRequest("http://localhost:3000/api/salud", autorizacion ? { headers: { authorization: autorizacion } } : {});
}

beforeEach(() => {
  consulta.mockReset();
  vi.mocked(getPool).mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GET /api/salud: autorización", () => {
  it("sin HEALTHCHECK_TOKEN la ruta no existe (404)", async () => {
    const r = await GET(peticion(`Bearer ${TOKEN}`));
    expect(r.status).toBe(404);
    expect(await r.text()).toBe("");
  });

  it("con token configurado pero sin cabecera responde 401", async () => {
    vi.stubEnv("HEALTHCHECK_TOKEN", TOKEN);
    expect((await GET(peticion())).status).toBe(401);
  });

  it("con un token incorrecto responde 401", async () => {
    vi.stubEnv("HEALTHCHECK_TOKEN", TOKEN);
    expect((await GET(peticion("Bearer incorrecto"))).status).toBe(401);
    expect((await GET(peticion(`Bearer ${TOKEN}x`))).status).toBe(401);
  });

  it("rechaza un esquema distinto de Bearer aunque el valor coincida", async () => {
    vi.stubEnv("HEALTHCHECK_TOKEN", TOKEN);
    expect((await GET(peticion(`Basic ${TOKEN}`))).status).toBe(401);
    expect((await GET(peticion(TOKEN))).status).toBe(401);
  });
});

describe("GET /api/salud: modo mock", () => {
  it("con token correcto y DATA_SOURCE=mock responde 200 {fuente: mock} sin consultar la base", async () => {
    vi.stubEnv("HEALTHCHECK_TOKEN", TOKEN);
    const r = await GET(peticion(`Bearer ${TOKEN}`));
    expect(r.status).toBe(200);
    const cuerpo = await r.json();
    expect(cuerpo).toMatchObject({ ok: true, fuente: "mock", entorno: "desarrollo" });
    expect(getPool).not.toHaveBeenCalled();
  });
});

describe("GET /api/salud: modo db", () => {
  it("con entorno incompleto responde 503 y nombra las variables que faltan, nunca valores", async () => {
    vi.stubEnv("HEALTHCHECK_TOKEN", TOKEN);
    vi.stubEnv("DATA_SOURCE", "db");
    vi.stubEnv("DB_USER", "usuario_secreto_abc");
    vi.stubEnv("SESSION_SECRET", "corto-secreto");
    const r = await GET(peticion(`Bearer ${TOKEN}`));
    expect(r.status).toBe(503);
    const cuerpo = await r.json();
    expect(cuerpo.ok).toBe(false);
    const problemas = (cuerpo.problemas as string[]).join("\n");
    for (const v of ["DB_SERVER", "DB_NAME", "DB_PASSWORD", "PORTAL_CLIENTE_ID", "SESSION_SECRET"]) expect(problemas).toContain(v);
    expect(problemas).not.toContain("DB_USER");

    const crudo = JSON.stringify(cuerpo);
    expect(crudo).not.toContain("usuario_secreto_abc");
    expect(crudo).not.toContain("corto-secreto");
    expect(crudo).not.toContain(TOKEN);
    expect(getPool).not.toHaveBeenCalled();
  });

  it("con db completo y el pool simulado responde 200, ok:true y modo solo-lectura", async () => {
    vi.stubEnv("HEALTHCHECK_TOKEN", TOKEN);
    for (const [k, v] of Object.entries(BD)) vi.stubEnv(k, v);
    consulta.mockResolvedValue({ recordset: [{ conexion: 1 }] });

    const r = await GET(peticion(`Bearer ${TOKEN}`));
    expect(r.status).toBe(200);
    const cuerpo = await r.json();
    expect(cuerpo).toMatchObject({ ok: true, fuente: "db", modo: "solo-lectura", sesionFirmada: true });
    expect(cuerpo.esquema).toEqual({ tecnico: "dmc", clientes: "dmc", seguridad: "dmc" });
    expect(cuerpo.pendientes).toContain("tickets");
    expect(consulta).toHaveBeenCalledWith("SELECT 1 AS conexion");
  });

  it("no expone usuario, contraseña, secreto de sesión ni el token en el JSON", async () => {
    vi.stubEnv("HEALTHCHECK_TOKEN", TOKEN);
    for (const [k, v] of Object.entries(BD)) vi.stubEnv(k, v);
    consulta.mockResolvedValue({ recordset: [{ conexion: 1 }] });

    const crudo = JSON.stringify(await (await GET(peticion(`Bearer ${TOKEN}`))).json());
    expect(crudo).not.toContain(BD.DB_USER);
    expect(crudo).not.toContain(BD.DB_PASSWORD);
    expect(crudo).not.toContain(process.env.SESSION_SECRET!);
    expect(crudo).not.toContain(TOKEN);
  });

  it("si la consulta no devuelve 1, ok es false", async () => {
    vi.stubEnv("HEALTHCHECK_TOKEN", TOKEN);
    for (const [k, v] of Object.entries(BD)) vi.stubEnv(k, v);
    consulta.mockResolvedValue({ recordset: [{ conexion: 0 }] });
    const cuerpo = await (await GET(peticion(`Bearer ${TOKEN}`))).json();
    expect(cuerpo.ok).toBe(false);
  });

  it("si el pool falla responde 503 con un mensaje genérico, sin filtrar el error del driver", async () => {
    vi.stubEnv("HEALTHCHECK_TOKEN", TOKEN);
    for (const [k, v] of Object.entries(BD)) vi.stubEnv(k, v);
    consulta.mockRejectedValue(new Error("Login failed for user 'usuario_ficticio_xyz' password clave-ficticia-xyz"));

    const r = await GET(peticion(`Bearer ${TOKEN}`));
    expect(r.status).toBe(503);
    const crudo = JSON.stringify(await r.json());
    expect(crudo).toContain("No se pudo consultar SQL Server");
    expect(crudo).not.toContain(BD.DB_USER);
    expect(crudo).not.toContain(BD.DB_PASSWORD);
  });
});
