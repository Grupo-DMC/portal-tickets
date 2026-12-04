import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// El buscador de la barra: el índice sale de los datos acotados a la cuenta.
let cuentaId = 11;
let mundoSesion: Mundo;
vi.mock("@/lib/auth", async (original) => {
  const real = await original<typeof import("@/lib/auth")>();
  return {
    ...real,
    getSesion: vi.fn(async () => {
      const c = mundoSesion.cuentas.find((x) => x.id === cuentaId);
      if (!c) return null;
      return {
        usuario: {
          id: 1_000_000_000_000 + c.id, idReal: c.id, nombre: c.nombre, cargo: "", rol: "Cuenta", tipo: "cliente" as const,
          roles: [c.perfil], clienteId: c.cliente_id, sucursales: c.sucursales, iniciales: "XX", correo: c.email, tel: "", activo: true,
        },
        permisos: [], recordar: false,
      };
    }),
  };
});

import { GET } from "@/app/api/buscador/route";
import { fijarEjecutor } from "@/lib/db/ejecutor";
import { MAX_TICKETS, buscar, consultaDe, resaltar, type Indice } from "@/lib/dmc/buscador";
import { olvidarObjetos } from "@/lib/dmc/servidor/objetos";
import { BaseFalsa, crearMundo, type Mundo } from "../dobles/base-falsa";

let base: BaseFalsa;
beforeEach(() => {
  const m = crearMundo();
  m.cuentas.push({ ...m.cuentas[0], id: 41, email: "sur.a@a.test", nombre: "Sandra Sur", perfil: "CLIENTE_OPERACIONES", sucursales: [102] });
  base = new BaseFalsa(m);
  mundoSesion = base.mundo;
  cuentaId = 11;
  fijarEjecutor(base);
  olvidarObjetos();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => fijarEjecutor(null));

async function indice(): Promise<Indice> {
  const r = await GET();
  expect(r.status).toBe(200);
  expect(r.headers.get("cache-control")).toBe("no-store");
  return ((await r.json()) as { indice: Indice }).indice;
}

describe("GET /api/buscador", () => {
  it("lleva solo lo de la empresa, sin notas, descripciones ni contactos", async () => {
    const i = await indice();
    expect(i.tickets.map((t) => t.id).sort()).toEqual(["TKT-2031-0001", "TKT-2031-0002", "TKT-2031-0003"]);
    expect(i.tiendas.map((t) => t.nombre)).toEqual(["A Centro", "A Sur"]);
    expect(JSON.stringify(i)).not.toMatch(/NOTA INTERNA|Falla de la antena|912345678|Contacto Prueba|Secreto de B|B Única|B-EQ-1|Técnico Dos/);
  });

  it("una cuenta con tiendas asignadas solo busca en ellas", async () => {
    cuentaId = 41;
    const i = await indice();
    expect(i.tickets.map((t) => t.id)).toEqual(["TKT-2031-0003"]);
    expect(buscar(i, consultaDe("A Centro"))).toEqual([]);
    expect(buscar(i, consultaDe("A-EQ-1"))).toEqual([]);
  });

  it("sin sesión o desde una cuenta de tienda no entrega nada", async () => {
    for (const id of [0, 21]) {
      cuentaId = id;
      const r = await GET();
      expect(r.status).toBe(401);
      expect(await r.json()).toEqual({ ok: false });
    }
    expect(base.registro).toEqual([]);
  });
});

describe("buscar", () => {
  it("encuentra por folio, tienda, serie y técnico, sin tildes ni mayúsculas", async () => {
    const i = await indice();
    const titulos = (q: string) => buscar(i, consultaDe(q)).map((r) => r.titulo);
    expect(titulos("0002")).toEqual(["TKT-2031-0002"]);
    expect(titulos("TECNICO UNO").sort()).toEqual(["TKT-2031-0001", "TKT-2031-0002"]);
    expect(titulos("a-eq-1")).toEqual(["TKT-2031-0001", "A Centro"]);
    expect(titulos("a-eq-3")).toEqual(["A Sur"]); // la serie sin tickets lleva a su tienda
    expect(titulos("zona sur")).toEqual(["A Sur"]);
    expect(titulos("nada de esto")).toEqual([]);
    expect(titulos("   ")).toEqual([]);
  });

  it("cada resultado lleva a su ticket o su tienda", async () => {
    const r = buscar(await indice(), consultaDe("a-eq-1"));
    expect(r.map((x) => x.href)).toEqual(["/portal/tickets/TKT-2031-0001", "/portal/tiendas/101"]);
    expect(r[0].detalle).toContain("A-EQ-1");
  });

  it("muestra como máximo siete tickets, los más nuevos primero", async () => {
    const i = await indice();
    const muchos: Indice = { tiendas: [], tickets: Array.from({ length: 20 }, (_, n) => ({ ...i.tickets[0], id: `TKT-2031-${1000 + n}` })) };
    expect(buscar(muchos, "tkt")).toHaveLength(MAX_TICKETS);
    expect(i.tickets.map((t) => t.creado)).toEqual([...i.tickets.map((t) => t.creado)].sort((a, b) => b - a));
  });

  it("resalta respetando las tildes del texto original, compuestas o no", () => {
    expect(resaltar("Mall Plaza Egaña", consultaDe("EGANA"))).toEqual([{ t: "Mall Plaza " }, { t: "Egaña", m: true }]);
    expect(resaltar("Iván Reyes".normalize("NFD"), "ivan")).toEqual([{ t: "Iván".normalize("NFD"), m: true }, { t: " Reyes" }]);
    expect(resaltar("Sincronización TX/RX", "cion")).toEqual([{ t: "Sincroniza" }, { t: "ción", m: true }, { t: " TX/RX" }]);
    expect(resaltar("A Sur", "zzz")).toEqual([{ t: "A Sur" }]);
  });
});
