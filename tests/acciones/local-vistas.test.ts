import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Las pantallas del portal de tienda se arman en el servidor (lib/dmc/local.ts). Aquí se
// comprueba lo que muestran, con la base simulada y dos clientes ficticios.
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); }),
  redirect: vi.fn((d: string) => { throw new Error(`NEXT_REDIRECT:${d}`); }),
}));

import { fijarEjecutor } from "@/lib/db/ejecutor";
import {
  armarDetalleReporte, armarInicio, armarListaReportes, conversacionSoporte, cuando, FILTROS_PREDETERMINADOS, hrefReportes, leerFiltrosReportes,
  reportesDeSoporte,
} from "@/lib/dmc/local";
import { datosDe, ticketDe } from "@/lib/dmc/servidor/datos";
import { BaseFalsa, alcanceDeCuenta, crearMundo, type FTicket, type Mundo } from "../dobles/base-falsa";

let mundo: Mundo;
const H = 3600e3;
const tienda101 = () => datosDe(alcanceDeCuenta(mundo, 21, 101));

beforeEach(() => {
  mundo = crearMundo();
  fijarEjecutor(new BaseFalsa(mundo));
});
afterEach(() => fijarEjecutor(null));

/** Agrega reportes viejos a la tienda 101 para probar período, agrupación por mes y "ver más". */
function masReportes(n: number) {
  const base = mundo.tickets.find((t) => t.id === 2)!;
  for (let i = 0; i < n; i++) {
    const creado = new Date(mundo.ahora.getTime() - (40 + i * 7 * 24) * H);
    const resuelto = new Date(creado.getTime() + 20 * H);
    const t: FTicket = { ...base, id: 100 + i, folio: `TKT-2031-${String(100 + i).padStart(4, "0")}`, estado: "CERRADO", tecnico: "Técnico Uno", creado_en: creado, resuelto_en: resuelto, cerrado_en: resuelto, descripcion: `Antena ${i} sonando` };
    mundo.tickets.push(t);
    mundo.ticketTipos.push({ ticket_id: t.id, tipo: "FALSA_ALARMA", orden: 1 });
  }
}

describe("Inicio", () => {
  it("equipos con su estado, indicadores, reportes en curso y próxima visita de LA tienda", async () => {
    const d = await tienda101();
    const i = armarInicio(d, "101", "Tomás Tienda", null)!;
    expect(i).toMatchObject({ nombre: "Tomás", tienda: "A Centro", nEquipos: 2, abiertos: 1, mes: 2, en12: 2 });
    expect(i.saludo).toBe("Buenos días"); // la hora sale de la base (10:00)
    expect(i.equipos.map((e) => [e.tipo, e.estado, e.estadoN])).toEqual([["Antena AM", "ok", "Funcionando"], ["Desactivador", "ok", "Funcionando"]]);
    expect(i.enCurso.map((t) => t.id)).toEqual(["TKT-2031-0002"]);
    expect(i.proxima).toMatchObject({ titulo: "Jueves 20 de marzo" });
    expect(JSON.stringify(i)).not.toMatch(/A Sur|B Única|Secreto de B/);
  });

  it("un equipo con falla abierta se marca 'Falla reportada'", async () => {
    mundo.tickets.find((t) => t.id === 2)!.serie = "A-EQ-2";
    const i = armarInicio(await tienda101(), "101", "Tomás Tienda", null)!;
    expect(i.equipos.find((e) => e.tipo === "Desactivador")).toMatchObject({ estado: "warn", estadoN: "Falla reportada" });
  });

  it("el saludo cambia con la hora de la base", async () => {
    mundo.ahora = new Date(Date.UTC(2031, 2, 14, 15, 0));
    expect(armarInicio(await tienda101(), "101", "Ana", null)!.saludo).toBe("Buenas tardes");
    mundo.ahora = new Date(Date.UTC(2031, 2, 14, 22, 0));
    expect(armarInicio(await tienda101(), "101", "Ana", null)!.saludo).toBe("Buenas noches");
  });

  it("los dos indicadores filtran Mis reportes y los números coinciden con la lista", async () => {
    const d = await tienda101();
    const i = armarInicio(d, "101", "Ana", null)!;
    const mes = armarListaReportes(d, "101", leerFiltrosReportes({ per: "mes" }));
    expect(mes.total).toBe(i.mes);
    const curso = armarListaReportes(d, "101", leerFiltrosReportes({ tab: "abiertos", per: "todo" }));
    expect(curso.total).toBe(i.abiertos);
    expect(hrefReportes({ per: "mes" })).toBe("/local/reportes?per=mes");
    expect(hrefReportes({ tab: "abiertos", per: "todo" })).toBe("/local/reportes?tab=abiertos&per=todo");
  });

  it("el último mensaje de soporte se muestra con quién lo escribió y cuándo", async () => {
    const d = await tienda101();
    const i = armarInicio(d, "101", "Ana", { de: "dmc", autor: "Mesa", fecha: d.ahora - 3 * H, txt: "La clave: 1234" })!;
    expect(i.ultimo).toEqual({ de: "dmc", autor: "Mesa de ayuda DMC", cuando: "hoy 07:00", txt: "La clave: ••••" });
  });

  it("una tienda que no es de la cuenta no existe", async () => {
    expect(armarInicio(await tienda101(), "102", "Ana", null)).toBeNull();
  });
});

describe("Mis reportes", () => {
  it("lista por defecto: 12 meses, agrupada por mes, sin datos de otra tienda", async () => {
    const l = armarListaReportes(await tienda101(), "101", FILTROS_PREDETERMINADOS);
    expect(l.grupos).toHaveLength(1);
    expect(l.grupos[0].etiqueta).toBe("Este mes · marzo");
    expect(l.grupos[0].filas.map((f) => f.id)).toEqual(["TKT-2031-0002", "TKT-2031-0001"]);
    expect(l.resumen.map((r) => [r.k, r.n])).toEqual([["abiertos", 1], ["confirmar", 1], ["cerrados", 0], ["todos", 2]]);
  });

  it("el resumen filtra: En curso, Por confirmar y Cerrados", async () => {
    const d = await tienda101();
    expect(armarListaReportes(d, "101", leerFiltrosReportes({ tab: "abiertos" })).grupos[0].filas.map((f) => f.id)).toEqual(["TKT-2031-0002"]);
    const conf = armarListaReportes(d, "101", leerFiltrosReportes({ tab: "confirmar" }));
    expect(conf.grupos[0].filas[0]).toMatchObject({ id: "TKT-2031-0001", estadoN: "Resuelto", detalle: { kind: "conf" } });
    expect(armarListaReportes(d, "101", leerFiltrosReportes({ tab: "cerrados" })).vacio).toBe("No hay reportes en este período.");
  });

  it("busca por número, falla, equipo, técnico o texto, sin importar tildes ni mayúsculas", async () => {
    const d = await tienda101();
    const ids = (q: string) => armarListaReportes(d, "101", leerFiltrosReportes({ q })).grupos.flatMap((g) => g.filas.map((f) => f.id));
    expect(ids("0002")).toEqual(["TKT-2031-0002"]);
    expect(ids("FALSA")).toEqual(["TKT-2031-0002", "TKT-2031-0001"]);
    expect(ids("tecnico uno")).toEqual(["TKT-2031-0002", "TKT-2031-0001"]);
    expect(ids("sd-8088")).toEqual(["TKT-2031-0001"]);
    expect(ids("nada que ver")).toEqual([]);
    expect(armarListaReportes(d, "101", leerFiltrosReportes({ q: "zzz" })).vacio).toBe("No hay reportes que coincidan con “zzz”.");
  });

  it("el período recorta por fecha y 'Todo' no recorta", async () => {
    masReportes(30);
    const d = await tienda101();
    const n = (per: string) => armarListaReportes(d, "101", leerFiltrosReportes({ per, lim: "1000" })).total;
    expect(n("mes")).toBe(4); // los 2 de la tienda + los 2 viejos que caen en marzo
    expect(n("3m")).toBe(15);
    expect(n("12m")).toBe(32);
    expect(n("todo")).toBe(32);
  });

  it("agrupa por mes con su cantidad y 'ver más' pide de 20 en 20", async () => {
    masReportes(30);
    const d = await tienda101();
    const p1 = armarListaReportes(d, "101", leerFiltrosReportes({ per: "todo" }));
    expect(p1.grupos.flatMap((g) => g.filas)).toHaveLength(20);
    expect(p1.restan).toBe(12);
    expect(p1.siguientes).toBe(12);
    expect(p1.grupos[0].etiqueta).toMatch(/^Este mes/);
    expect(p1.grupos.reduce((s, g) => s + g.n, 0)).toBeGreaterThanOrEqual(20);
    const p2 = armarListaReportes(d, "101", leerFiltrosReportes({ per: "todo", lim: "40" }));
    expect(p2.grupos.flatMap((g) => g.filas)).toHaveLength(32);
    expect(p2.restan).toBe(0);
    expect(hrefReportes({ per: "todo", lim: 40 })).toBe("/local/reportes?per=todo&lim=40");
  });

  it("los filtros de la dirección se limpian: valores desconocidos vuelven al predeterminado", () => {
    expect(leerFiltrosReportes({ tab: "hackeo", per: "100a", lim: "-5", q: "x".repeat(300) })).toMatchObject({ tab: "todos", per: "12m", lim: 20 });
    expect(leerFiltrosReportes({ q: "x".repeat(300) }).q).toHaveLength(100);
    expect(leerFiltrosReportes({ lim: "99999" }).lim).toBe(1000);
    expect(hrefReportes({})).toBe("/local/reportes");
  });
});

describe("Detalle del reporte", () => {
  it("muestra el progreso, la conversación sin notas internas y la solución por confirmar", async () => {
    const a = alcanceDeCuenta(mundo, 21, 101);
    const d = await datosDe(a);
    const t = await ticketDe(a, d, "TKT-2031-0001");
    const det = armarDetalleReporte(t, d);
    expect(det).toMatchObject({ id: "TKT-2031-0001", estadoN: "Resuelto", cerrado: false, porConfirmar: { solucion: "Se recalibró la antena de A." } });
    expect(det.progreso).toMatchObject({ n: 4, etiqueta: "Solucionado" });
    expect(JSON.stringify(det)).not.toContain("NOTA INTERNA");
    expect(det.conversacion.some((l) => l.k === "msg" && l.txt === "Visita coordinada" && l.clase === "dmc")).toBe(true);
    expect(det.datos.reportadoPor).toBe("Tienda A Centro");
  });

  it("un reporte cerrado ofrece 'Volver a reportar' (sin formulario para escribir)", async () => {
    mundo.tickets.find((t) => t.id === 1)!.estado = "CERRADO";
    mundo.tickets.find((t) => t.id === 1)!.cerrado_en = new Date(mundo.ahora.getTime() - 3 * H);
    const a = alcanceDeCuenta(mundo, 21, 101);
    const d = await datosDe(a);
    const det = armarDetalleReporte(await ticketDe(a, d, "TKT-2031-0001"), d);
    expect(det).toMatchObject({ cerrado: true, porConfirmar: null });
  });

  it("en la conversación, lo propio es 'Tú', lo de la oficina lo dice y lo de DMC va como DMC", async () => {
    const a = alcanceDeCuenta(mundo, 21, 101);
    mundo.comentarios.push(
      { id: 10, ticket_id: 2, origen: "CLIENTE", autor_nombre: "Tomás Tienda", texto: "Hola", creado_en: new Date(mundo.ahora.getTime() - H), interno: false, autor_cliente_id: 21, perfil: "CLIENTE_TIENDA" },
      { id: 11, ticket_id: 2, origen: "CLIENTE", autor_nombre: "Ana Oficina", texto: "Desde la oficina", creado_en: new Date(mundo.ahora.getTime() - 2 * H), interno: false, autor_cliente_id: 11, perfil: "CLIENTE_ADMIN" },
    );
    const d = await datosDe(a);
    const det = armarDetalleReporte(await ticketDe(a, d, "TKT-2031-0002"), d);
    const msgs = det.conversacion.filter((l) => l.k === "msg");
    expect(msgs.find((m) => m.k === "msg" && m.txt === "Hola")).toMatchObject({ clase: "me", autor: "Tú" });
    expect(msgs.find((m) => m.k === "msg" && m.txt === "Desde la oficina")).toMatchObject({ clase: "loc", oficina: true, autor: "Ana Oficina" });
  });
});

describe("Soporte", () => {
  it("la lista de reportes separa En curso de Anteriores", async () => {
    const r = reportesDeSoporte(await tienda101(), "101");
    expect(r).toMatchObject({ nAbiertos: 1, nOtros: 1, total: 2 });
    expect(r.abiertos[0].id).toBe("TKT-2031-0002");
    expect(r.otros[0].id).toBe("TKT-2031-0001");
  });

  it("la conversación se agrupa por día y marca lo propio", () => {
    const ahora = Date.UTC(2031, 2, 14, 10, 0);
    const l = conversacionSoporte([
      { id: 1, de: "dmc", autor: "Mesa de ayuda DMC", fecha: ahora - 30 * H, txt: "Hola", propio: false },
      { id: 2, de: "local", autor: "Tomás Tienda", fecha: ahora - H, txt: "Gracias", propio: true },
    ], ahora);
    expect(l.map((x) => x.k === "dia" ? x.txt : x.clase)).toEqual(["Ayer", "dmc", "Hoy", "me"]);
  });
});

describe("fechas", () => {
  it("cuando(): recién, hoy, ayer y fecha corta", () => {
    const ahora = Date.UTC(2031, 2, 14, 10, 0);
    expect(cuando(ahora - 60e3, ahora)).toBe("recién");
    expect(cuando(ahora - 3 * H, ahora)).toBe("hoy 07:00");
    expect(cuando(ahora - 20 * H, ahora)).toBe("ayer 14:00");
    expect(cuando(ahora - 5 * 24 * H, ahora)).toBe("9 mar 10:00");
  });
});
