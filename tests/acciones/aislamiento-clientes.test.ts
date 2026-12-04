import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";

// Dos clientes ficticios, A (id 1: tiendas 101 y 102) y B (id 2: tienda 201).
// La sesión la controla cada prueba: exigirCliente devuelve la cuenta que se elija.
// La base es un doble en memoria (tests/dobles/base-falsa.ts): nada toca una base real.
let cuentaId = 11;
let mundoActual: Mundo;
vi.mock("@/lib/auth", () => ({
  exigirCliente: vi.fn(async () => {
    const c = mundoActual.cuentas.find((x) => x.id === cuentaId)!;
    return {
      usuario: {
        id: 1_000_000_000_000 + c.id, idReal: c.id, nombre: c.nombre, cargo: c.cargo ?? "", rol: "Cuenta de cliente", tipo: "cliente",
        roles: c.perfil === "CLIENTE_ADMIN" ? ["CLIENTE_ADMIN"] : ["CLIENTE_OPERACIONES"], clienteId: c.cliente_id, sucursales: c.sucursales,
        iniciales: "XX", correo: c.email, tel: "", activo: true,
      },
      permisos: [], recordar: false, clienteId: c.cliente_id,
    };
  }),
  // Sin sesión de admin no hay «Ver como» (lib/dmc/servidor/vista.ts): las exportaciones leen con exigirCliente.
  getSesion: vi.fn(async () => null),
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
import { GET as exportarReportes } from "@/app/(dmc)/portal/reportes/exportar/route";
import { fijarEjecutor } from "@/lib/db/ejecutor";
import { BaseNoDisponible, MENSAJE_BASE_NO_RESPONDE } from "@/lib/db/errores";
import { aplicar, leerFiltros } from "@/lib/dmc/lista";
import { contexto } from "@/lib/dmc/portal";
import { analizar, informesMensuales, leerFiltrosRp } from "@/lib/dmc/reportes";
import { datosDe, datosPortal, ticketDe } from "@/lib/dmc/servidor/datos";
import { armarFicha, infoTiendas } from "@/lib/dmc/tiendas";
import { estadoOf } from "@/lib/dmc/tickets";
import { BaseFalsa, alcanceDeCuenta, crearMundo, type Mundo } from "../dobles/base-falsa";

let base: BaseFalsa;
const A = () => alcanceDeCuenta(mundoActual, 11); // oficina de A (todas sus tiendas)
const B = () => alcanceDeCuenta(mundoActual, 31); // oficina de B
const leerTexto = async (r: Response) => new TextDecoder().decode(await r.arrayBuffer());
const FOLIOS_A = ["TKT-2031-0001", "TKT-2031-0002", "TKT-2031-0003"];
const FOLIO_B = "TKT-2031-0004";

beforeEach(() => {
  mundoActual = crearMundo();
  base = new BaseFalsa(mundoActual);
  fijarEjecutor(base);
  cuentaId = 11;
  bloquesPdf.length = 0;
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => fijarEjecutor(null));

describe("aislamiento entre clientes: lo que se lee", () => {
  it("A ve solo lo suyo y B solo lo suyo: empresa, tiendas, equipos, tickets, visitas y encargados", async () => {
    const a = await datosDe(A());
    const b = await datosDe(B());
    expect(a.empresa).toEqual({ nombre: "Empresa A", razon: "Empresa A SpA", rut: "11.111.111-1" });
    expect(b.empresa.nombre).toBe("Empresa B");
    expect(a.tiendas.map((t) => t.id).sort()).toEqual(["101", "102"]);
    expect(b.tiendas.map((t) => t.id)).toEqual(["201"]);
    expect(a.tickets.map((t) => t.id).sort()).toEqual(FOLIOS_A);
    expect(b.tickets.map((t) => t.id)).toEqual([FOLIO_B]);
    expect(a.visitas.map((v) => v.folio)).toEqual(["V-2031-00001"]);
    expect(Object.keys(a.encargados).sort()).toEqual(["101", "102"]);
    expect(Object.keys(b.encargados)).toEqual(["201"]);
    const todoA = JSON.stringify(a);
    for (const ajeno of ["Empresa B", "B Única", "B-EQ-1", FOLIO_B, "Secreto de B", "Bruno Tienda", "V-2031-00002", "Pórtico B"]) expect(todoA).not.toContain(ajeno);
    const todoB = JSON.stringify(b);
    for (const ajeno of ["Empresa A", "A Centro", "A-EQ-1", ...FOLIOS_A, "Tomás Tienda"]) expect(todoB).not.toContain(ajeno);
  });

  it("toda consulta se hace con el cliente de la sesión y su texto lo filtra", async () => {
    await datosDe(A());
    await ticketDe(A(), await datosDe(A()), FOLIOS_A[0]);
    expect(base.registro.length).toBeGreaterThan(8);
    for (const q of base.registro.filter((r) => r.tag !== "ahora")) {
      expect(q.params.cliente, `consulta ${q.tag}`).toBe(1);
      expect(q.texto, `consulta ${q.tag}`).toMatch(/(cliente_id|c\.id) = @cliente\b/);
    }
  });

  it("el cliente jamás sale de un parámetro del usuario: un alcance de B no ve nada de A aunque pida sus ids", async () => {
    const b = await datosDe({ ...B(), sucursales: [101, 102] }); // asignaciones de A en una cuenta de B
    expect(b.tiendas).toHaveLength(0);
    expect(b.tickets).toHaveLength(0);
  });

  it("una cuenta con tiendas asignadas solo ve esas tiendas, y con ninguna no ve nada", async () => {
    const solo101 = await datosDe(alcanceDeCuenta(mundoActual, 21));
    expect(solo101.tiendas.map((t) => t.id)).toEqual(["101"]);
    expect(solo101.tickets.map((t) => t.id).sort()).toEqual([FOLIOS_A[0], FOLIOS_A[1]]);
    expect(solo101.visitas.map((v) => v.tienda)).toEqual(["101"]);
    const ninguna = await datosDe({ ...A(), sucursales: [] });
    expect(ninguna.tiendas).toHaveLength(0);
    expect(ninguna.tickets).toHaveLength(0);
  });

  it("las notas internas de DMC nunca salen", async () => {
    const d = await datosDe(A());
    const t = await ticketDe(A(), d, FOLIOS_A[0]);
    expect(JSON.stringify(t)).not.toContain("NOTA INTERNA");
    expect(t.coment.map((c) => c.txt)).toEqual(["Visita coordinada"]);
  });
});

describe("un id de otra empresa responde 404", () => {
  it("el detalle de un folio de B, pedido por A, no existe", async () => {
    const d = await datosDe(A());
    await expect(ticketDe(A(), d, FOLIO_B)).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(ticketDe(B(), await datosDe(B()), FOLIO_B)).resolves.toMatchObject({ id: FOLIO_B });
  });

  it("un id adivinado (folios consecutivos, inexistentes o con comillas) tampoco existe", async () => {
    const d = await datosDe(A());
    for (const adivinado of ["TKT-2031-0004", "TKT-2031-0005", "TKT-2031-9999", "TKT-2030-0001", "' OR 1=1 --", "0004", ""]) {
      await expect(ticketDe(A(), d, adivinado)).rejects.toThrow("NEXT_NOT_FOUND");
    }
  });

  it("aunque el folio ajeno llegue directo a la lectura del detalle, la consulta lo descarta", async () => {
    const { leerDetalleTicket } = await import("@/lib/dmc/servidor/db");
    await expect(leerDetalleTicket(A(), FOLIO_B)).resolves.toBeNull();
    await expect(leerDetalleTicket(B(), FOLIO_B)).resolves.not.toBeNull();
  });

  it("las acciones sobre un folio de B, desde A, responden que no existe y no cambian nada", async () => {
    cuentaId = 11;
    const antes = JSON.stringify(mundoActual.tickets.find((t) => t.folio === FOLIO_B));
    const nComentarios = mundoActual.comentarios.length;
    await expect(comentarAction(FOLIO_B, "hola, ¿novedades?")).resolves.toMatchObject({ ok: false, aviso: "No encontramos ese ticket." });
    await expect(confirmarAction(FOLIO_B)).resolves.toMatchObject({ ok: false, aviso: "No encontramos ese ticket." });
    await expect(reabrirAction(FOLIO_B, "sigue fallando la antena")).resolves.toMatchObject({ ok: false, aviso: "No encontramos ese ticket." });
    expect(JSON.stringify(mundoActual.tickets.find((t) => t.folio === FOLIO_B))).toBe(antes);
    expect(mundoActual.comentarios).toHaveLength(nComentarios);
    expect(mundoActual.eventos).toHaveLength(0);
  });

  it("la escritura vuelve a buscar el ticket con el cliente de la sesión (aunque se salte la lectura previa)", async () => {
    const { comentarEnBd, TicketNoEncontrado } = await import("@/lib/dmc/servidor/db-escritura");
    await expect(comentarEnBd(A(), FOLIO_B, "intruso")).rejects.toBeInstanceOf(TicketNoEncontrado);
    expect(mundoActual.comentarios.some((c) => c.texto === "intruso")).toBe(false);
  });

  it("la ficha de una tienda de B no existe para A", async () => {
    const a = await datosDe(A());
    expect(armarFicha(a, "101", "Ana")).not.toBeNull();
    expect(armarFicha(a, "201", "Ana")).toBeNull();
    expect(infoTiendas(a).lista.map((i) => i.tn.id).sort()).toEqual(["101", "102"]);
  });
});

describe("exportaciones, PDF y reportes", () => {
  it("el CSV y el PDF de tickets de A no traen tickets de B, aunque pida su folio en ids", async () => {
    cuentaId = 11;
    const csv = await leerTexto(await exportarTickets(new Request(`http://x/portal/tickets/exportar?formato=csv&ids=${[...FOLIOS_A, FOLIO_B].join(",")}`)));
    for (const f of FOLIOS_A) expect(csv).toContain(f);
    expect(csv).not.toContain(FOLIO_B);
    expect(csv).not.toContain("Secreto de B");
    await exportarTickets(new Request(`http://x/portal/tickets/exportar?formato=pdf&ids=${FOLIO_B}`));
    const dibujado = JSON.stringify(bloquesPdf.at(-1));
    expect(dibujado).toContain("0 tickets seleccionados");
    expect(dibujado).not.toContain(FOLIO_B);
  });

  it("B recibe solo lo suyo en la misma exportación", async () => {
    cuentaId = 31;
    const csv = await leerTexto(await exportarTickets(new Request(`http://x/portal/tickets/exportar?formato=csv&ids=${[...FOLIOS_A, FOLIO_B].join(",")}`)));
    expect(csv).toContain(FOLIO_B);
    for (const f of FOLIOS_A) expect(csv).not.toContain(f);
  });

  it("la exportación de tiendas de A no incluye tiendas de B", async () => {
    cuentaId = 11;
    const csv = await leerTexto(await exportarTiendas());
    expect(csv).toContain("A Centro");
    expect(csv).not.toContain("B Única");
    expect(csv).not.toContain("Mall B");
  });

  it("los informes (tickets, tiendas, mes y análisis) de A no traen datos de B", async () => {
    cuentaId = 11;
    const mes = informesMensuales(await datosDe(A()))[0].clave;
    for (const q of ["informe=tickets", "informe=tiendas", `informe=mes&mes=${mes}&formato=csv`]) {
      const t = await leerTexto(await exportarReportes(new Request(`http://x/portal/reportes/exportar?${q}`)));
      expect(t).not.toContain("B Única");
      expect(t).not.toContain(FOLIO_B);
    }
    await exportarReportes(new Request("http://x/portal/reportes/exportar?informe=analisis&formato=pdf"));
    await exportarReportes(new Request(`http://x/portal/reportes/exportar?informe=mes&mes=${mes}&formato=pdf`));
    for (const bloque of bloquesPdf) {
      expect(JSON.stringify(bloque)).not.toContain("B Única");
      expect(JSON.stringify(bloque)).not.toContain("Empresa B");
    }
  });

  it("las métricas de Reportes cuentan solo los tickets de la propia empresa", async () => {
    const a = analizar(await datosDe(A()), leerFiltrosRp(new URLSearchParams("per=12")));
    const b = analizar(await datosDe(B()), leerFiltrosRp(new URLSearchParams("per=12")));
    expect(a.metricas.n).toBe(3);
    expect(b.metricas.n).toBe(1);
    expect(a.filas.map((f) => f.nombre)).not.toContain("B Única");
  });

  it("la lista de Tickets (filtros y búsqueda) parte solo de los tickets de la empresa", async () => {
    const d = await datosDe(A());
    const c = contexto(d);
    const r = aplicar(d.tickets, leerFiltros(new URLSearchParams("q=secreto")), c);
    expect(r.lista).toHaveLength(0);
    const todos = aplicar(d.tickets, leerFiltros(new URLSearchParams()), c);
    expect(todos.lista.map((t) => t.id).sort()).toEqual(FOLIOS_A);
    expect(estadoOf(todos.lista.find((t) => t.id === FOLIOS_A[0])!, d.ahora)).toBe("resuelto");
  });
});

describe("el nombre, RUT y empresa salen de la base según la sesión", () => {
  it("datosPortal usa la cuenta de la sesión", async () => {
    cuentaId = 31;
    const { datos } = await datosPortal();
    expect(datos.empresa).toMatchObject({ nombre: "Empresa B", rut: "22.222.222-2" });
    cuentaId = 11;
    expect((await datosPortal()).datos.empresa).toMatchObject({ nombre: "Empresa A", rut: "11.111.111-1" });
  });

  it("la hora es la de la base, no una fecha fija", async () => {
    mundoActual.ahora = new Date(Date.UTC(2040, 5, 1, 9, 30));
    expect((await datosDe(A())).ahora).toBe(Date.UTC(2040, 5, 1, 9, 30));
  });
});

describe("acciones del detalle", () => {
  it("comentar guarda el mensaje con las claves ocultas y registra el evento", async () => {
    await expect(comentarAction(FOLIOS_A[1], "x")).resolves.toMatchObject({ ok: false, campo: "tdCmTxt" });
    await expect(comentarAction(FOLIOS_A[1], "La clave: 1234 del candado")).resolves.toMatchObject({ ok: true });
    expect(mundoActual.comentarios.at(-1)).toMatchObject({ texto: "La clave: •••• del candado", origen: "CLIENTE", autor_cliente_id: 11 });
    expect(mundoActual.eventos.at(-1)).toMatchObject({ tipo: "nota", ticket_id: 2 });
  });

  it("reabrir exige motivo y deja el ticket abierto; confirmar lo cierra", async () => {
    await expect(reabrirAction(FOLIOS_A[0], "corto")).resolves.toMatchObject({ ok: false, campo: "tdRoTxt" });
    await expect(reabrirAction(FOLIOS_A[0], "La antena volvió a sonar sola")).resolves.toMatchObject({ ok: true });
    expect(mundoActual.tickets.find((t) => t.folio === FOLIOS_A[0])).toMatchObject({ estado: "ASIGNADO", solucion: null });
    await expect(confirmarAction(FOLIOS_A[0])).resolves.toMatchObject({ ok: false });
  });
});

describe("si la base no responde", () => {
  it("la lectura lanza BaseNoDisponible y la acción devuelve un mensaje claro, sin datos técnicos", async () => {
    base.fallar = () => new BaseNoDisponible(new Error("Failed to connect to srv-ficticio:1433"));
    await expect(datosDe(A())).rejects.toBeInstanceOf(BaseNoDisponible);
    base.fallar = () => new BaseNoDisponible(new Error("Failed to connect to srv-ficticio:1433"));
    const r = await comentarAction(FOLIOS_A[1], "hola, ¿hay novedades?");
    expect(r).toEqual({ ok: false, aviso: MENSAJE_BASE_NO_RESPONDE });
    expect(JSON.stringify(r)).not.toContain("srv-ficticio");
  });
});
