// Filtros de la lista de Tickets que viajan en la URL: sin Técnico, Tipo de falla
// ni "datos de prueba" (que se ocultan siempre); los parámetros viejos se ignoran.
import { describe, expect, it } from "vitest";
import { FILTROS_INICIALES, aQuery, chipsActivos, leerFiltros, quitarChip } from "@/lib/dmc/lista";

const nombre = (id: string) => `Tienda ${id}`;

describe("filtros de la lista de tickets", () => {
  it("ignora los parámetros antiguos ?tec=, ?tipo= y ?prueba=", () => {
    const f = leerFiltros(new URLSearchParams("tec=Ana&tipo=pos&prueba=1"));
    expect(f).toEqual(FILTROS_INICIALES);
    expect(aQuery(f)).toBe("");
    expect(chipsActivos(f, nombre)).toEqual([]);
  });

  it("conserva tienda, prioridad, situación y el rango de fechas", () => {
    const f = leerFiltros({ tienda: "101", prio: "alta,critica", sit: "sla", desde: "2026-11-01", hasta: "2026-11-30" });
    expect(aQuery(f)).toBe("?tienda=101&prio=alta%2Ccritica&sit=sla&desde=2026-11-01&hasta=2026-11-30");
    expect(chipsActivos(f, nombre).map(([k]) => k)).toEqual(["tienda", "prio:alta", "prio:critica", "sit", "desde", "hasta"]);
  });

  it("descarta fechas inválidas y un 'hasta' anterior a 'desde'", () => {
    expect(leerFiltros({ desde: "2026-11-10", hasta: "2026-11-01" })).toMatchObject({ desde: "2026-11-10", hasta: "" });
    expect(leerFiltros({ desde: "10-11-2026" }).desde).toBe("");
  });

  it("quitar un chip de fecha deja el otro extremo; limpiar todo conserva el orden", () => {
    const f = leerFiltros({ desde: "2026-11-01", hasta: "2026-11-30", orden: "sla:asc", por: "20" });
    expect(quitarChip(f, "desde")).toMatchObject({ desde: "", hasta: "2026-11-30" });
    expect(quitarChip(f, "__all")).toEqual({ ...FILTROS_INICIALES, orden: "sla", dir: "asc", por: 20 });
  });
});
