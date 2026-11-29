import { describe, expect, it } from "vitest";
import {
  buscarTickets, cargaPorTecnico, colaDeTickets, contarPorFiltro, filtroDe, ordenarPorUrgencia, resumenOperacion, sinAsignar, vencido,
} from "@/lib/admin";
import { SLA_HORAS } from "@/lib/catalogos";
import type { Estado, Prioridad, TicketRow, Tienda } from "@/lib/types";

const tienda = (id: string, offline = 0): Tienda => ({
  id, n: `Tienda ${id}`, dir: "", com: "", cont: "", cargo: "", tel: "", hor: "", inc: [],
  eq: [
    { s: `${id}-A`, m: "SD-8088", u: "Entrada", on: offline < 1, sig: "", inst: "", mant: "" },
    { s: `${id}-B`, m: "SD-601", u: "Caja", on: offline < 2, sig: "", inst: "", mant: "" },
  ],
});

let n = 0;
function t(est: Estado, hrs: number, extra: Partial<TicketRow> = {}, prio: Prioridad = "Media"): TicketRow {
  n += 1;
  return {
    id: `TKT-${n}`, ti: "p1", eq: "S", tipo: "Conectividad", prio, est, cre: "", hrs, act: "", tec: "Camila Fuentes", desc: "", adj: 0,
    tienda: tienda("p1"), equipo: null, modelo: "—", ubic: "—", antig: "", tiendaN: "Tienda p1", ...extra,
  };
}

describe("vencido / sinAsignar", () => {
  it("vencido: solo abierto y pasado de la ventana (el límite exacto no vence)", () => {
    expect(vencido(t("Asignado", SLA_HORAS + 1))).toBe(true);
    expect(vencido(t("Asignado", SLA_HORAS))).toBe(false);
    expect(vencido(t("Resuelto", 500))).toBe(false);
    expect(vencido(t("Cerrado", 500))).toBe(false);
  });

  it("sinAsignar es el estado Nuevo", () => {
    expect(sinAsignar(t("Nuevo", 1))).toBe(true);
    expect(sinAsignar(t("Asignado", 1))).toBe(false);
  });
});

describe("filtroDe", () => {
  it("acepta solo filtros conocidos; lo demás cae en abiertos", () => {
    expect(filtroDe("vencidos")).toBe("vencidos");
    expect(filtroDe("sin-asignar")).toBe("sin-asignar");
    expect(filtroDe("'; DROP TABLE x")).toBe("abiertos");
    expect(filtroDe(undefined)).toBe("abiertos");
    expect(filtroDe(["vencidos"])).toBe("abiertos");
  });
});

describe("ordenarPorUrgencia / colaDeTickets", () => {
  const nuevoBajo = t("Nuevo", 5, { id: "nuevo" }, "Baja");
  const vencidoMedia = t("Asignado", 60, { id: "vencido-media" }, "Media");
  const vencidoCritico = t("En terreno", 49, { id: "vencido-critico" }, "Crítica");
  const abiertoAlta = t("Asignado", 10, { id: "abierto-alta" }, "Alta");
  const cerrado = t("Cerrado", 900, { id: "cerrado" }, "Crítica");
  const todos = [nuevoBajo, cerrado, abiertoAlta, vencidoMedia, vencidoCritico];

  it("primero lo vencido, luego prioridad, luego antigüedad; los cerrados al final", () => {
    expect(ordenarPorUrgencia(todos).map((x) => x.id)).toEqual(["vencido-critico", "vencido-media", "abierto-alta", "nuevo", "cerrado"]);
  });

  it("no modifica el arreglo original", () => {
    const copia = [...todos];
    ordenarPorUrgencia(todos);
    expect(todos).toEqual(copia);
  });

  it("cada filtro deja lo que dice", () => {
    expect(colaDeTickets(todos, "abiertos").map((x) => x.id)).not.toContain("cerrado");
    expect(colaDeTickets(todos, "vencidos").map((x) => x.id)).toEqual(["vencido-critico", "vencido-media"]);
    expect(colaDeTickets(todos, "sin-asignar").map((x) => x.id)).toEqual(["nuevo"]);
    expect(colaDeTickets(todos, "criticos").map((x) => x.id)).toEqual(["vencido-critico", "abierto-alta"]);
    expect(colaDeTickets(todos, "todos")).toHaveLength(5);
  });

  it("contarPorFiltro coincide con el largo de cada cola", () => {
    const c = contarPorFiltro(todos);
    expect(c).toEqual({ abiertos: 4, vencidos: 2, "sin-asignar": 1, criticos: 2, todos: 5 });
  });
});

describe("resumenOperacion", () => {
  it("cuenta abiertos, vencidos, sin asignar, en terreno, críticos y equipos fuera de línea", () => {
    const tickets = [
      t("Nuevo", 3), t("Asignado", 80), t("En terreno", 20, {}, "Crítica"), t("Resuelto", 100), t("Cerrado", 200),
    ];
    const r = resumenOperacion(tickets, [tienda("p1", 1), tienda("p2", 2)]);
    expect(r).toMatchObject({
      abiertos: 3, vencidos: 1, sinAsignar: 1, enTerreno: 1, criticos: 1, tiendas: 2, equipos: 4, equiposFueraDeLinea: 3, cumplimientoSla: 67,
    });
  });

  it("sin tickets no inventa porcentajes ni divide por cero", () => {
    const r = resumenOperacion([], []);
    expect(r).toMatchObject({ abiertos: 0, vencidos: 0, equipos: 0, cumplimientoSla: null });
  });
});

describe("cargaPorTecnico", () => {
  it("agrupa los abiertos por técnico, de mayor a menor; ignora cerrados y sin asignar", () => {
    const tickets = [
      t("Asignado", 10, { tec: "Iván" }), t("Asignado", 90, { tec: "Iván" }), t("En terreno", 5, { tec: "Ana" }),
      t("Cerrado", 5, { tec: "Ana" }), t("Nuevo", 1, { tec: "Por asignar" }),
    ];
    expect(cargaPorTecnico(tickets)).toEqual([
      { tecnico: "Iván", abiertos: 2, vencidos: 1 },
      { tecnico: "Ana", abiertos: 1, vencidos: 0 },
    ]);
  });
});

describe("buscarTickets", () => {
  const lista = [t("Asignado", 1, { id: "TKT-2026-0107", tiendaN: "Mall Plaza Egaña", tec: "Matías Zúñiga" }), t("Asignado", 1, { id: "TKT-2026-0108", tiendaN: "Costanera Center" })];

  it("busca sin distinguir tildes ni mayúsculas", () => {
    expect(buscarTickets(lista, "egana").map((x) => x.id)).toEqual(["TKT-2026-0107"]);
    expect(buscarTickets(lista, "ZUNIGA")).toHaveLength(1);
    expect(buscarTickets(lista, "0108")).toHaveLength(1);
  });

  it("texto vacío o solo espacios devuelve todo; sin coincidencias, nada", () => {
    expect(buscarTickets(lista, "   ")).toHaveLength(2);
    expect(buscarTickets(lista, "zzz")).toEqual([]);
  });
});
