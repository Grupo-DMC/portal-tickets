import { describe, expect, it } from "vitest";
import { SLA_HORAS } from "@/lib/catalogos";
import { abierto, dur, iniciales, pesoPrio, slaInfo } from "@/lib/format";
import { comentariosDe, lineaTiempoDe } from "@/lib/ticket";
import type { Estado, TicketRow, Tienda } from "@/lib/types";

const tienda: Tienda = {
  id: "p1", n: "Costanera Center", dir: "Av. Andrés Bello 2425", com: "Providencia", cont: "Rodrigo Pizarro", cargo: "Jefe de tienda",
  tel: "+56 9 7000 0000", hor: "Lun a Dom", inc: [], eq: [],
};

function ticket(est: Estado, extra: Partial<TicketRow> = {}): TicketRow {
  return {
    id: "TKT-2026-0001", ti: tienda.id, eq: "SD8088-22-0100", tipo: "Conectividad", prio: "Media", est,
    cre: "01/11/2026 09:00", hrs: 10, act: "02/11/2026 10:00", tec: "Camila Fuentes", desc: "Sin señal Ethernet en el pórtico principal.",
    adj: 0, tienda, equipo: null, modelo: "—", ubic: "—", antig: "10h", tiendaN: tienda.n,
    ...extra,
  };
}

describe("lineaTiempoDe", () => {
  it("un ticket Nuevo solo tiene la solicitud ingresada, a nombre del contacto y la tienda", () => {
    const ev = lineaTiempoDe(ticket("Nuevo"));
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ t: "Solicitud ingresada", k: "crea", d: "01/11/2026 09:00", a: "Rodrigo Pizarro · Costanera Center" });
  });

  it("Asignado agrega la asignación al técnico", () => {
    const ev = lineaTiempoDe(ticket("Asignado"));
    expect(ev.map((e) => e.k)).toEqual(["crea", "asig"]);
    expect(ev[1].t).toBe("Ticket asignado a Camila Fuentes");
  });

  it("En terreno agrega la visita", () => {
    expect(lineaTiempoDe(ticket("En terreno")).map((e) => e.k)).toEqual(["crea", "asig", "visita"]);
  });

  it("En espera cliente agrega la nota de espera, sin visita", () => {
    const ev = lineaTiempoDe(ticket("En espera cliente"));
    expect(ev.map((e) => e.k)).toEqual(["crea", "asig", "nota"]);
    expect(ev[2].a).toBe("Camila Fuentes");
  });

  it("Resuelto agrega visita y resolución", () => {
    expect(lineaTiempoDe(ticket("Resuelto")).map((e) => e.k)).toEqual(["crea", "asig", "visita", "res"]);
  });

  it("Cerrado suma además el cierre, en último lugar", () => {
    const ev = lineaTiempoDe(ticket("Cerrado"));
    expect(ev.map((e) => e.k)).toEqual(["crea", "asig", "visita", "res", "cierre"]);
    expect(ev.at(-1)?.t).toBe("Ticket cerrado");
  });

  it("si el ticket trae su propia línea de tiempo la devuelve tal cual (en una copia)", () => {
    const tl = [{ t: "Solicitud ingresada", a: "x", d: "d", k: "crea" as const }];
    const t = ticket("Cerrado", { tl });
    const ev = lineaTiempoDe(t);
    expect(ev).toEqual(tl);
    expect(ev).not.toBe(tl);
  });
});

describe("comentariosDe", () => {
  it("sin hilo propio devuelve el reporte inicial del local", () => {
    const c = comentariosDe(ticket("Nuevo"));
    expect(c).toEqual([{ a: "Rodrigo Pizarro", r: "Cliente", d: "01/11/2026 09:00", x: "Sin señal Ethernet en el pórtico principal." }]);
  });

  it("con hilo propio lo devuelve sin tocarlo", () => {
    const co = [{ a: "Soporte", r: "Soporte DMC" as const, d: "d", x: "Revisando" }];
    expect(comentariosDe(ticket("Asignado", { co }))).toBe(co);
  });
});

describe("format: dur", () => {
  it.each([
    [0, "0h"],
    [5, "5h"],
    [23, "23h"],
    [24, "1d 0h"],
    [50, "2d 2h"],
    [167, "6d 23h"],
  ])("dur(%i) = %s", (horas, esperado) => {
    expect(dur(horas)).toBe(esperado);
  });
});

describe("format: abierto", () => {
  it.each([
    ["Nuevo", true],
    ["Asignado", true],
    ["En terreno", true],
    ["En espera cliente", true],
    ["Resuelto", false],
    ["Cerrado", false],
  ] as [Estado, boolean][])("abierto(%s) = %s", (est, esperado) => {
    expect(abierto({ est })).toBe(esperado);
  });
});

describe("format: slaInfo", () => {
  it("un ticket resuelto o cerrado figura como Cumplido al 100 %", () => {
    expect(slaInfo({ est: "Resuelto", hrs: 500 })).toMatchObject({ txt: "Cumplido", pct: 100 });
    expect(slaInfo({ est: "Cerrado", hrs: 1 })).toMatchObject({ txt: "Cumplido", pct: 100 });
  });

  it("abierto y holgado: muestra el tiempo restante sin aviso", () => {
    const s = slaInfo({ est: "Nuevo", hrs: 10 });
    expect(s.txt).toBe(`${dur(SLA_HORAS - 10)} restantes`);
    expect(s.txt).toBe("1d 14h restantes");
    expect(s.pct).toBe(21);
    expect(s.fg).toBe("#48443b");
  });

  it("con menos de 12 h restantes cambia a color de advertencia", () => {
    const s = slaInfo({ est: "Asignado", hrs: 40 });
    expect(s.txt).toBe("8h restantes");
    expect(s.fg).toBe("#85570c");
    expect(s.pct).toBe(83);
  });

  it("justo en el límite (12 h restantes) todavía no advierte", () => {
    expect(slaInfo({ est: "Nuevo", hrs: SLA_HORAS - 12 }).fg).toBe("#48443b");
    expect(slaInfo({ est: "Nuevo", hrs: SLA_HORAS - 11 }).fg).toBe("#85570c");
  });

  it("vencido: cuenta cuánto se pasó y marca 100 %", () => {
    expect(slaInfo({ est: "En terreno", hrs: SLA_HORAS })).toMatchObject({ txt: "Vencido hace 0h", pct: 100 });
    expect(slaInfo({ est: "En terreno", hrs: 100 })).toMatchObject({ txt: "Vencido hace 2d 4h", pct: 100, fg: "#a3312b" });
  });

  it("acepta un SLA distinto del predeterminado", () => {
    expect(slaInfo({ est: "Nuevo", hrs: 10 }, 24).txt).toBe("14h restantes");
  });
});

describe("format: utilidades", () => {
  it("iniciales toma las dos primeras letras de las palabras", () => {
    expect(iniciales("Sofia Ayala")).toBe("SA");
    expect(iniciales("Ana María López")).toBe("AM");
  });

  it("pesoPrio ordena Crítica > Alta > Media > Baja y 0 para desconocidos", () => {
    expect(pesoPrio("Crítica")).toBeGreaterThan(pesoPrio("Alta"));
    expect(pesoPrio("Alta")).toBeGreaterThan(pesoPrio("Media"));
    expect(pesoPrio("Media")).toBeGreaterThan(pesoPrio("Baja"));
    expect(pesoPrio("Otra")).toBe(0);
  });
});
