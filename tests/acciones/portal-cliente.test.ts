import { beforeEach, describe, expect, it, vi } from "vitest";

// Sesión controlada por cada prueba: exigirCliente devuelve la cuenta que se elija.
// Así se prueba el aislamiento entre empresas sin tocar el login ni la base.
type Cuenta = { clienteId: number; nombre: string; sucursales?: number[] | null };
let cuenta: Cuenta = { clienteId: 1, nombre: "Sofia Ayala" };
vi.mock("@/lib/auth", () => ({
  exigirCliente: vi.fn(async () => ({
    usuario: {
      id: 1, idReal: 1, nombre: cuenta.nombre, cargo: "Prevención", rol: "Administrador de cuenta", tipo: "cliente",
      roles: cuenta.sucursales ? ["CLIENTE_OPERACIONES"] : ["CLIENTE_ADMIN"], clienteId: cuenta.clienteId, sucursales: cuenta.sucursales ?? [],
      iniciales: "SA", correo: "x@y.cl", tel: "", activo: true,
    },
    permisos: [], recordar: false, clienteId: cuenta.clienteId,
  })),
}));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); }),
  redirect: vi.fn((d: string) => { throw new Error(`NEXT_REDIRECT:${d}`); }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// El PDF va comprimido: se revisa lo que se le pide dibujar.
const bloquesPdf: unknown[] = [];
vi.mock("@/lib/dmc/servidor/pdf", async (original) => {
  const real = await original<typeof import("@/lib/dmc/servidor/pdf")>();
  return { ...real, generarPdf: vi.fn(async (...args: Parameters<typeof real.generarPdf>) => { bloquesPdf.push(args[3]); return real.generarPdf(...args); }) };
});

import { comentarAction, confirmarAction, reabrirAction } from "@/app/actions/portal-tickets";
import { GET as exportarTickets } from "@/app/(dmc)/portal/tickets/exportar/route";
import { GET as exportarTiendas } from "@/app/(dmc)/portal/tiendas/exportar/route";
import { armarFicha } from "@/lib/dmc/tiendas";
import { GET as exportarReportes } from "@/app/(dmc)/portal/reportes/exportar/route";
import { analizar, informesMensuales, leerFiltrosRp } from "@/lib/dmc/reportes";
import { aplicar, leerFiltros } from "@/lib/dmc/lista";
import { contexto } from "@/lib/dmc/portal";
import { datosDe, datosPortal, ticketDe } from "@/lib/dmc/servidor/datos";
import { estadoDemo } from "@/lib/dmc/servidor/demo-estado";
import { estadoOf, type Ticket } from "@/lib/dmc/tickets";
import type { Alcance } from "@/lib/dmc/portal";

const PUMA: Alcance = { clienteId: 1, sucursales: null, cuentaId: 1, nombre: "Sofia Ayala", cargo: "Prevención" };
const OTRA: Alcance = { clienteId: 2, sucursales: null, cuentaId: 9, nombre: "Otra Empresa", cargo: "" };

beforeEach(() => {
  vi.stubEnv("DATA_SOURCE", "mock");
  cuenta = { clienteId: 1, nombre: "Sofia Ayala" };
  estadoDemo().reiniciar();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

const leerTexto = async (r: Response) => new TextDecoder().decode(await r.arrayBuffer());

describe("aislamiento entre empresas", () => {
  it("otra empresa no ve tickets, tiendas, visitas ni encargados", async () => {
    const propia = await datosDe(PUMA);
    const ajena = await datosDe(OTRA);
    expect(propia.tickets.length).toBeGreaterThan(100);
    expect(ajena.tickets).toHaveLength(0);
    expect(ajena.tiendas).toHaveLength(0);
    expect(ajena.visitas).toHaveLength(0);
    expect(Object.keys(ajena.encargados)).toHaveLength(0);
  });

  it("el detalle de un folio ajeno responde 404, nunca el dato", async () => {
    const propia = await datosDe(PUMA);
    const folio = propia.tickets[0].id;
    const ajena = await datosDe(OTRA);
    await expect(ticketDe(OTRA, ajena, folio)).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(ticketDe(PUMA, propia, folio)).resolves.toMatchObject({ id: folio });
  });

  it("la exportación (CSV y PDF) de otra empresa no trae tickets ajenos, aunque pida sus ids", async () => {
    const folios = (await datosDe(PUMA)).tickets.slice(0, 5).map((t) => t.id);
    cuenta = { clienteId: 2, nombre: "Otra Empresa" };
    const csv = await leerTexto(await exportarTickets(new Request(`http://x/portal/tickets/exportar?formato=csv&ids=${folios.join(",")}`)));
    expect(csv.trim().split("\r\n")).toHaveLength(1); // solo la cabecera
    for (const f of folios) expect(csv).not.toContain(f);
    const pdf = await exportarTickets(new Request(`http://x/portal/tickets/exportar?formato=pdf&ids=${folios.join(",")}`));
    expect(pdf.headers.get("Content-Type")).toBe("application/pdf");
    const dibujado = JSON.stringify(bloquesPdf.at(-1));
    expect(dibujado).toContain("0 tickets seleccionados");
    for (const f of folios) expect(dibujado).not.toContain(f);
  });

  it("las acciones sobre un folio ajeno responden que no existe", async () => {
    const folio = (await datosDe(PUMA)).tickets[0].id;
    cuenta = { clienteId: 2, nombre: "Otra Empresa" };
    await expect(comentarAction(folio, "hola, ¿novedades?")).resolves.toMatchObject({ ok: false, aviso: "No encontramos ese ticket." });
    await expect(confirmarAction(folio)).resolves.toMatchObject({ ok: false });
    await expect(reabrirAction(folio, "sigue fallando la antena")).resolves.toMatchObject({ ok: false });
  });

  it("tiendas: la ficha de una tienda ajena no existe y la exportación no la trae", async () => {
    const propia = await datosDe(PUMA);
    const id = propia.tiendas[0].id;
    expect(armarFicha(propia, id, "Sofia Ayala")).not.toBeNull();
    expect(armarFicha(await datosDe(OTRA), id, "Otra Empresa")).toBeNull();
    cuenta = { clienteId: 2, nombre: "Otra Empresa" };
    const csv = await leerTexto(await exportarTiendas());
    expect(csv.trim().split("\r\n")).toHaveLength(1);
    expect(csv).not.toContain(propia.tiendas[0].nombre);
  });

  it("una cuenta con tiendas asignadas solo ve esas tiendas", async () => {
    const d = await datosDe({ ...PUMA, sucursales: [] });
    expect(d.tiendas).toHaveLength(0);
    expect(d.tickets).toHaveLength(0);
  });
});

describe("notas internas", () => {
  it("nunca salen: ni en los datos, ni en el detalle, ni en la exportación", async () => {
    const d = await datosDe(PUMA);
    const todos = JSON.stringify(d.tickets);
    expect(todos).not.toContain("NOTA INTERNA");
    for (const t of d.tickets) expect(t.coment.some((c) => c.interno)).toBe(false);
    const conNota = d.tickets.find((t) => t.adjuntos?.length);
    expect(conNota).toBeDefined();
    expect(JSON.stringify(await ticketDe(PUMA, d, conNota!.id))).not.toContain("NOTA INTERNA");
    const csv = await leerTexto(await exportarTickets(new Request("http://x/portal/tickets/exportar?formato=csv&prueba=1")));
    expect(csv).not.toContain("NOTA INTERNA");
  });
});

describe("textos libres", () => {
  it("la exportación oculta las claves escritas en la descripción", async () => {
    const csv = await leerTexto(await exportarTickets(new Request("http://x/portal/tickets/exportar?formato=csv&prueba=1")));
    expect(csv).not.toMatch(/clave\s*:\s*\d/i);
  });
});

describe("lista de tickets en el servidor", () => {
  it("'hasta' anterior a 'desde' se ignora; valores desconocidos se descartan", () => {
    const f = leerFiltros(new URLSearchParams("desde=2026-05-10&hasta=2026-05-01&tab=nada&tipo=conect,xx&por=7"));
    expect(f).toMatchObject({ desde: "2026-05-10", hasta: "", tab: "todos", tipos: ["conect"], por: 50 });
  });

  it("los contadores por pestaña suman el total y la página no pasa de 'por'", async () => {
    const d = await datosDe(PUMA);
    const r = aplicar(d.tickets, leerFiltros(new URLSearchParams("por=20")), contexto(d));
    const suma = r.conteos.ingresado + r.conteos.asignado + r.conteos.en_visita + r.conteos.resuelto + r.conteos.cerrado;
    expect(suma).toBe(r.conteos.todos);
    expect(r.pagina.length).toBeLessThanOrEqual(20);
    expect(r.lista.length).toBe(r.conteos.todos);
  });

  it("oculta los datos de prueba por defecto", async () => {
    const d = await datosDe(PUMA);
    const c = contexto(d);
    const sin = aplicar(d.tickets, leerFiltros(new URLSearchParams()), c).lista;
    const con = aplicar(d.tickets, leerFiltros(new URLSearchParams("prueba=1")), c).lista;
    expect(con.length).toBe(sin.length + 1);
  });
});

describe("acciones del detalle (demo)", () => {
  const primero = (d: Awaited<ReturnType<typeof datosDe>>, e: string) => d.tickets.find((t: Ticket) => estadoOf(t, d.ahora) === e)!;

  it("comentar guarda el mensaje con las claves ocultas y registra el evento", async () => {
    const t = primero(await datosDe(PUMA), "asignado");
    await expect(comentarAction(t.id, "x")).resolves.toMatchObject({ ok: false, campo: "tdCmTxt" });
    await expect(comentarAction(t.id, "La clave: 1234 del candado")).resolves.toMatchObject({ ok: true });
    const despues = (await datosDe(PUMA)).tickets.find((x) => x.id === t.id)!;
    expect(despues.coment.at(-1)?.txt).toBe("La clave: •••• del candado");
    expect(despues.eventos?.some((e) => e.txt.startsWith("Comentario de"))).toBe(true);
  });

  it("reabrir exige motivo y deja el ticket abierto; confirmar lo cierra", async () => {
    const d = await datosDe(PUMA);
    const [a, b] = d.tickets.filter((t) => estadoOf(t, d.ahora) === "resuelto");
    await expect(reabrirAction(a.id, "corto")).resolves.toMatchObject({ ok: false, campo: "tdRoTxt" });
    await expect(reabrirAction(a.id, "La antena volvió a sonar sola")).resolves.toMatchObject({ ok: true });
    await expect(confirmarAction(b.id)).resolves.toMatchObject({ ok: true });
    const d2 = await datosDe(PUMA);
    expect(estadoOf(d2.tickets.find((t) => t.id === a.id)!, d2.ahora)).not.toMatch(/resuelto|cerrado/);
    expect(estadoOf(d2.tickets.find((t) => t.id === b.id)!, d2.ahora)).toBe("cerrado");
  });

  it("datosPortal usa la cuenta de la sesión", async () => {
    cuenta = { clienteId: 2, nombre: "Otra Empresa" };
    const { datos } = await datosPortal();
    expect(datos.tickets).toHaveLength(0);
  });
});

describe("Reportes", () => {
  it("los totales cuadran con la lista de Tickets usando los mismos filtros", async () => {
    const d = await datosDe(PUMA);
    const c = contexto(d);
    for (const per of [3, 6, 12]) {
      const a = analizar(d, leerFiltrosRp(new URLSearchParams(`per=${per}`)));
      const lista = (qs: string) => aplicar(d.tickets, leerFiltros(new URLSearchParams(qs)), c).lista.length;
      // Total del período = lista desde el inicio del período, sin datos de prueba.
      expect(lista(`desde=${a.desde}`)).toBe(a.metricas.n);
      // Cada tienda y cada falla: su enlace abre exactamente esa cantidad de tickets.
      for (const r of a.filas) expect(lista(new URL(r.href, "http://x").search.slice(1))).toBe(r.n);
      for (const r of a.fallas) expect(lista(new URL(r.href, "http://x").search.slice(1))).toBe(r.v);
      expect(a.filas.reduce((s2, r) => s2 + r.n, 0)).toBe(a.metricas.n);
    }
  });

  it("'a tiempo' es resuelto en 48 h o menos y los de prueba no cuentan", async () => {
    const d = await datosDe(PUMA);
    const a = analizar(d, leerFiltrosRp(new URLSearchParams("per=12")));
    expect(a.lista.some((t) => t.test)).toBe(false);
    const resueltos = a.lista.filter((t) => t.resuelto !== null && t.resuelto <= d.ahora);
    expect(a.metricas.ok).toBe(resueltos.filter((t) => t.resuelto! - t.creado <= 48 * 3600e3).length);
    expect(a.metricas.ok + a.metricas.bad + a.metricas.pend).toBe(a.metricas.n);
  });

  it("otra empresa no ve reportes ajenos (pantalla, CSV y PDF)", async () => {
    const ajena = await datosDe(OTRA);
    expect(analizar(ajena, leerFiltrosRp(new URLSearchParams())).metricas.n).toBe(0);
    expect(informesMensuales(ajena).every((m) => m.n === 0)).toBe(true);
    const mes = informesMensuales(await datosDe(PUMA))[1].clave;
    cuenta = { clienteId: 2, nombre: "Otra Empresa" };
    for (const q of ["informe=tickets", "informe=tiendas", `informe=mes&mes=${mes}&formato=csv`]) {
      const t = await leerTexto(await exportarReportes(new Request(`http://x/portal/reportes/exportar?${q}`)));
      expect(t.trim().split("\r\n")).toHaveLength(1);
    }
    await exportarReportes(new Request(`http://x/portal/reportes/exportar?informe=mes&mes=${mes}&formato=pdf`));
    const pdf = JSON.stringify(bloquesPdf.at(-1));
    expect(pdf).toContain('"Tickets","0"');
    expect(pdf).not.toContain("Costanera");
  });
});
