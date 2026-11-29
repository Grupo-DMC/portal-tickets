import { describe, expect, it } from "vitest";
import { CUENTA_DEMO } from "@/lib/data/mock/cuenta";
import { repoMock } from "@/lib/data/mock";
import { dur } from "@/lib/format";
import { verificarPassword } from "@/lib/password";
import type { NuevoTicket } from "@/lib/types";

async function nuevoTicketDe(extra: Partial<NuevoTicket> = {}): Promise<NuevoTicket> {
  const [tienda] = await repoMock.tiendas();
  return {
    tienda, equipo: tienda.eq[0].s, tipo: "Conectividad", prio: "Alta", desc: "El pórtico perdió la señal esta mañana.",
    adj: [], contexto: [], contacto: "", ...extra,
  };
}

describe("repoMock: lecturas", () => {
  it("se identifica como fuente mock", () => {
    expect(repoMock.fuente).toBe("mock");
  });

  it("tickets() devuelve tickets enriquecidos con tienda, equipo y antigüedad", async () => {
    const tickets = await repoMock.tickets();
    expect(tickets.length).toBeGreaterThan(0);
    for (const t of tickets) {
      expect(t.tienda.id).toBe(t.ti);
      expect(t.tiendaN).toBe(t.tienda.n);
      expect(t.antig).toBe(dur(t.hrs));
    }
    const conEquipo = tickets.find((t) => t.equipo);
    expect(conEquipo?.modelo).toBe(conEquipo?.equipo?.m);
    expect(conEquipo?.ubic).toBe(conEquipo?.equipo?.u);
  });

  it("los ids de los tickets semilla tienen el formato TKT-AAAA-NNNN", async () => {
    for (const t of await repoMock.tickets()) expect(t.id).toMatch(/^TKT-\d{4}-\d{4}$/);
  });

  it("los dominios sin datos de demostración devuelven listas vacías", async () => {
    expect(await repoMock.visitas()).toEqual([]);
    expect(await repoMock.cotizaciones()).toEqual([]);
    expect(await repoMock.despachos()).toEqual([]);
    expect(await repoMock.credencialesLocales()).toEqual([]);
    expect(await repoMock.trabajosPlanificados()).toEqual([]);
  });

  it("estadisticas() mantiene series paralelas del mismo largo", async () => {
    const e = await repoMock.estadisticas();
    expect(e.creados).toHaveLength(e.meses.length);
    expect(e.resueltos).toHaveLength(e.meses.length);
    expect(e.cumplimiento).toHaveLength(e.ranking.length);
  });
});

describe("repoMock: crearTicket", () => {
  it("genera el siguiente id TKT-2026-NNNN y el ticket aparece en tickets()", async () => {
    const antes = await repoMock.tickets();
    const maximo = Math.max(...antes.map((t) => Number(t.id.slice(-4))));
    const id = await repoMock.crearTicket(await nuevoTicketDe(), "Sofia Ayala");
    expect(id).toBe(`TKT-2026-${String(maximo + 1).padStart(4, "0")}`);

    const despues = await repoMock.tickets();
    expect(despues).toHaveLength(antes.length + 1);
    const t = despues.find((x) => x.id === id)!;
    expect(t).toMatchObject({ est: "Nuevo", prio: "Alta", hrs: 0, tec: "Por asignar", tipo: "Conectividad" });
    expect(despues[0].id).toBe(id);
  });

  it("dos creaciones seguidas reciben ids consecutivos", async () => {
    const a = await repoMock.crearTicket(await nuevoTicketDe(), "Autor");
    const b = await repoMock.crearTicket(await nuevoTicketDe(), "Autor");
    expect(Number(b.slice(-4))).toBe(Number(a.slice(-4)) + 1);
  });

  it("el primer comentario y la línea de tiempo salen del contacto, o del autor si no hay contacto", async () => {
    const id = await repoMock.crearTicket(await nuevoTicketDe({ contacto: "Marta Pérez", contexto: ["Hubo obras"] }), "Sofia Ayala");
    const t = (await repoMock.tickets()).find((x) => x.id === id)!;
    expect(t.co?.[0].a).toBe("Marta Pérez");
    expect(t.co?.[0].x).toContain("Contexto: Hubo obras");
    expect(t.tl?.[0].a).toContain("Marta Pérez");

    const id2 = await repoMock.crearTicket(await nuevoTicketDe(), "Sofia Ayala");
    const t2 = (await repoMock.tickets()).find((x) => x.id === id2)!;
    expect(t2.co?.[0].a).toBe("Sofia Ayala");
  });

  it("cuenta los adjuntos", async () => {
    const id = await repoMock.crearTicket(await nuevoTicketDe({ adj: ["a.png", "b.mp4"] }), "Autor");
    expect((await repoMock.tickets()).find((x) => x.id === id)?.adj).toBe(2);
  });
});

describe("repoMock: escrituras sobre un ticket existente", () => {
  async function unTicket() {
    return (await repoMock.tickets())[0];
  }

  it("agregarComentario añade el comentario al final del hilo y devuelve true", async () => {
    const { id } = await unTicket();
    expect(await repoMock.agregarComentario(id, "Sofia Ayala", "Ya está operativo.", [])).toBe(true);
    const t = (await repoMock.tickets()).find((x) => x.id === id)!;
    expect(t.co?.at(-1)).toMatchObject({ a: "Sofia Ayala", r: "Cliente", x: "Ya está operativo." });
    expect(t.co?.at(-1)).not.toHaveProperty("adj");
  });

  it("agregarComentario conserva los adjuntos cuando los hay", async () => {
    const { id } = await unTicket();
    await repoMock.agregarComentario(id, "Sofia Ayala", "Con foto.", ["foto.png"]);
    const t = (await repoMock.tickets()).find((x) => x.id === id)!;
    expect(t.co?.at(-1)?.adj).toEqual(["foto.png"]);
  });

  it("cambiarEstado actualiza el estado y registra el evento", async () => {
    const { id } = await unTicket();
    expect(await repoMock.cambiarEstado(id, "En terreno", "Mesa de ayuda")).toBe(true);
    const t = (await repoMock.tickets()).find((x) => x.id === id)!;
    expect(t.est).toBe("En terreno");
    expect(t.tl?.at(-1)).toMatchObject({ t: "Estado cambiado a En terreno", a: "Mesa de ayuda", k: "est" });
  });

  it("valorarTicket guarda la valoración", async () => {
    const { id } = await unTicket();
    expect(await repoMock.valorarTicket(id, 4)).toBe(true);
    expect((await repoMock.tickets()).find((x) => x.id === id)?.valoracion).toBe(4);
  });

  it("sobre un ticket inexistente las tres escrituras devuelven false y no crean nada", async () => {
    const antes = (await repoMock.tickets()).length;
    expect(await repoMock.agregarComentario("TKT-2026-9999", "x", "y", [])).toBe(false);
    expect(await repoMock.cambiarEstado("TKT-2026-9999", "Cerrado", "x")).toBe(false);
    expect(await repoMock.valorarTicket("TKT-2026-9999", 5)).toBe(false);
    expect((await repoMock.tickets()).length).toBe(antes);
  });
});

describe("repoMock: cuentas", () => {
  it("credencialPorCorreo con la cuenta demo devuelve un hash bcrypt que verifica la clave demo", async () => {
    const c = await repoMock.credencialPorCorreo(CUENTA_DEMO.correo);
    expect(c).not.toBeNull();
    expect(c!.passwordHash).toMatch(/^\$2[aby]\$/);
    expect(c!.usuario.correo).toBe(CUENTA_DEMO.correo);
    expect(c!.usuario.activo).toBe(true);
    expect(await verificarPassword(CUENTA_DEMO.password, c!.passwordHash)).toBe(true);
    expect(await verificarPassword("otra-clave", c!.passwordHash)).toBe(false);
  });

  it("el hash no contiene la contraseña en claro", async () => {
    const c = await repoMock.credencialPorCorreo(CUENTA_DEMO.correo);
    expect(c!.passwordHash).not.toContain(CUENTA_DEMO.password);
  });

  it("un correo desconocido no tiene credencial", async () => {
    expect(await repoMock.credencialPorCorreo("nadie@ejemplo.test")).toBeNull();
  });

  it("usuarioPorId devuelve la cuenta demo y null para cualquier otro id", async () => {
    const r = await repoMock.usuarioPorId(CUENTA_DEMO.id);
    expect(r?.usuario.correo).toBe(CUENTA_DEMO.correo);
    expect(r?.sesionVersion).toBe(0);
    expect(await repoMock.usuarioPorId(CUENTA_DEMO.id + 1)).toBeNull();
  });
});
