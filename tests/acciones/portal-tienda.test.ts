import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Portal de tienda (/local), con la base simulada (tests/dobles/base-falsa.ts) y dos
// clientes ficticios: A (tiendas 101 y 102) y B (tienda 201). La sesión la fija cada prueba.
let cuentaId = 21;
let mundoActual: Mundo;
let cookieSucursal: string | undefined;

const sesionDe = (id: number) => {
  const c = mundoActual.cuentas.find((x) => x.id === id)!;
  return {
    usuario: {
      id: 1_000_000_000_000 + c.id, idReal: c.id, nombre: c.nombre, cargo: c.cargo ?? "", rol: "Cuenta", tipo: "cliente" as const,
      roles: [c.perfil], clienteId: c.cliente_id, sucursales: c.sucursales, iniciales: "XX", correo: c.email, tel: c.telefono ?? "", activo: true,
    },
    permisos: [], recordar: false,
  };
};
vi.mock("@/lib/auth", async (original) => {
  const real = await original<typeof import("@/lib/auth")>();
  return { ...real, exigirSesion: vi.fn(async () => sesionDe(cuentaId)), getSesion: vi.fn(async () => (cuentaId ? sesionDe(cuentaId) : null)) };
});
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (n: string) => (n === "dmc_tk_sucursal" && cookieSucursal ? { value: cookieSucursal } : undefined),
    set: (n: string, v: string) => { if (n === "dmc_tk_sucursal") cookieSucursal = v; },
    delete: () => { cookieSucursal = undefined; },
  })),
  headers: vi.fn(async () => new Headers()),
}));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); }),
  redirect: vi.fn((d: string) => { throw new Error(`NEXT_REDIRECT:${d}`); }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { POST as crearReporte } from "@/app/api/local/reportes/route";
import {
  comentarLocalAction, confirmarLocalAction, elegirSucursalAction, enviarSoporteAction, marcarSoporteLeidoAction, reabrirLocalAction,
} from "@/app/actions/local";
import { fijarAlmacen } from "@/lib/adjuntos/almacen";
import { fijarEjecutor } from "@/lib/db/ejecutor";
import { BaseNoDisponible, MENSAJE_BASE_NO_RESPONDE } from "@/lib/db/errores";
import { ticketDe } from "@/lib/dmc/servidor/datos";
import { olvidarObjetos } from "@/lib/dmc/servidor/objetos";
import { datosTienda, exigirTienda } from "@/lib/dmc/servidor/tienda";
import { BaseFalsa, crearMundo, type Mundo } from "../dobles/base-falsa";

const TIENDA_A = 21; // Tomás: una tienda (101)
const MULTI_A = 22; //  Marta: dos tiendas (101 y 102)
const OFICINA_A = 11;
const TIENDA_B = 32;
let base: BaseFalsa;
let guardados: Map<string, Uint8Array>;
let borrados: string[];

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8]);
const MP4 = Uint8Array.from([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0]);
const TEXTO = new TextEncoder().encode("esto es solo un texto que finge ser una foto");

beforeEach(() => {
  mundoActual = crearMundo();
  base = new BaseFalsa(mundoActual);
  fijarEjecutor(base);
  cuentaId = TIENDA_A;
  cookieSucursal = undefined;
  olvidarObjetos();
  guardados = new Map();
  borrados = [];
  fijarAlmacen({ guardar: async (k, d) => { guardados.set(k, d); }, eliminar: async (k) => { borrados.push(k); guardados.delete(k); } });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { fijarEjecutor(null); fijarAlmacen(null); });

const mundo = () => mundoActual;

describe("quién entra al portal de tienda", () => {
  it("una cuenta de tienda entra", async () => {
    await expect(exigirTienda()).resolves.toMatchObject({ clienteId: 1, asignadas: [101] });
  });

  it("la oficina del cliente y el personal DMC que abren /local vuelven a su portal", async () => {
    cuentaId = OFICINA_A;
    await expect(exigirTienda()).rejects.toThrow("NEXT_REDIRECT:/portal");
    mundo().cuentas.push({ ...mundo().cuentas[0], id: 99, perfil: "CLIENTE_OPERACIONES" });
    cuentaId = 99;
    await expect(exigirTienda()).rejects.toThrow("NEXT_REDIRECT:/portal");
  });
});

describe("la tienda de la cuenta", () => {
  it("una cuenta con una tienda ve solo esa: sus equipos, reportes y visitas, nada de la otra tienda del cliente ni de B", async () => {
    const t = await datosTienda();
    if (t.sinSucursal) throw new Error("debía tener tienda");
    expect(t.elegida).toEqual({ id: 101, nombre: "A Centro" });
    expect(t.datos.tiendas.map((x) => x.id)).toEqual(["101"]);
    expect(t.datos.tickets.map((x) => x.id).sort()).toEqual(["TKT-2031-0001", "TKT-2031-0002"]);
    const todo = JSON.stringify(t.datos);
    for (const ajeno of ["A Sur", "A-EQ-3", "TKT-2031-0003", "B Única", "Secreto de B", "TKT-2031-0004"]) expect(todo).not.toContain(ajeno);
  });

  it("toda lectura lleva el cliente de la sesión y la tienda elegida", async () => {
    await datosTienda();
    const lecturas = base.registro.filter((r) => !["ahora", "objeto.existe"].includes(r.tag));
    expect(lecturas.length).toBeGreaterThan(6);
    for (const q of lecturas) {
      expect(q.params.cliente, q.tag).toBe(1);
      if (q.tag !== "local.sucursales" && q.tag !== "soporte.sinleer" && q.tag !== "empresa") expect(q.params.sucursal, q.tag).toBe(101);
    }
  });

  it("con dos tiendas se elige entre SUS tiendas; por defecto, la primera", async () => {
    cuentaId = MULTI_A;
    const t = await datosTienda();
    if (t.sinSucursal) throw new Error("debía tener tienda");
    expect(t.tiendas.map((x) => x.nombre)).toEqual(["A Centro", "A Sur"]);
    expect(t.elegida.id).toBe(101);
    cookieSucursal = "102";
    const otra = await datosTienda();
    expect(!otra.sinSucursal && otra.elegida.id).toBe(102);
    expect(!otra.sinSucursal && otra.datos.tickets.map((x) => x.id)).toEqual(["TKT-2031-0003"]);
  });

  it("una tienda ajena en la cookie (otra empresa o no asignada) se ignora", async () => {
    cuentaId = TIENDA_A;
    for (const valor of ["201", "102", "999", "abc", "-1", "101; DROP TABLE x"]) {
      cookieSucursal = valor;
      const t = await datosTienda();
      expect(!t.sinSucursal && t.elegida.id, valor).toBe(101);
    }
  });

  it("elegir tienda solo acepta las de la cuenta", async () => {
    cuentaId = MULTI_A;
    await expect(elegirSucursalAction(102)).resolves.toMatchObject({ ok: true });
    expect(cookieSucursal).toBe("102");
    await expect(elegirSucursalAction(201)).resolves.toMatchObject({ ok: false });
    await expect(elegirSucursalAction(Number.NaN)).resolves.toMatchObject({ ok: false });
    expect(cookieSucursal).toBe("102");
  });

  it("sin ninguna tienda asignada no hay datos: solo el aviso para contactar a DMC", async () => {
    mundo().cuentas.find((c) => c.id === TIENDA_A)!.sucursales = [];
    const t = await datosTienda();
    expect(t.sinSucursal).toBe(true);
    expect(t.tiendas).toEqual([]);
    // Y no se hizo ninguna lectura de tickets, equipos ni visitas.
    expect(base.registro.map((r) => r.tag)).not.toContain("tickets");
  });

  it("B ve la suya y nada de A", async () => {
    cuentaId = TIENDA_B;
    const t = await datosTienda();
    if (t.sinSucursal) throw new Error("debía tener tienda");
    expect(t.datos.empresa.nombre).toBe("Empresa B");
    expect(JSON.stringify(t.datos)).not.toContain("A Centro");
  });

  it("el detalle de un reporte de otra tienda (aunque sea del mismo cliente) o de otra empresa responde 404", async () => {
    const t = await datosTienda();
    if (t.sinSucursal) throw new Error("x");
    for (const folio of ["TKT-2031-0003", "TKT-2031-0004", "TKT-2031-0099"]) {
      await expect(ticketDe(t.alcance, t.datos, folio), folio).rejects.toThrow("NEXT_NOT_FOUND");
    }
    await expect(ticketDe(t.alcance, t.datos, "TKT-2031-0002")).resolves.toMatchObject({ id: "TKT-2031-0002" });
  });

  it("si la base no responde, la lectura lanza BaseNoDisponible", async () => {
    base.fallar = () => new BaseNoDisponible(new Error("srv-ficticio"));
    await expect(datosTienda()).rejects.toBeInstanceOf(BaseNoDisponible);
  });
});

describe("acciones sobre los reportes", () => {
  it("escribir: guarda con las claves ocultas y registra el evento; no sobre un reporte de otra tienda ni empresa", async () => {
    await expect(comentarLocalAction("TKT-2031-0002", "x")).resolves.toMatchObject({ ok: false });
    await expect(comentarLocalAction("TKT-2031-0002", "El candado: clave: 4471")).resolves.toMatchObject({ ok: true });
    expect(mundo().comentarios.at(-1)).toMatchObject({ texto: "El candado: clave: ••••", origen: "CLIENTE", autor_cliente_id: TIENDA_A });
    expect(mundo().eventos.at(-1)).toMatchObject({ tipo: "nota", ticket_id: 2 });
    for (const folio of ["TKT-2031-0003", "TKT-2031-0004", "nada"]) {
      await expect(comentarLocalAction(folio, "hola, ¿hay novedades?")).resolves.toMatchObject({ ok: false, aviso: "No encontramos ese reporte." });
    }
    expect(mundo().comentarios.some((c) => c.ticket_id === 3 || c.ticket_id === 4 && c.autor_cliente_id === TIENDA_A)).toBe(false);
  });

  it("confirmar 'Sí, funciona' cierra un reporte resuelto; uno en curso no", async () => {
    await expect(confirmarLocalAction("TKT-2031-0002")).resolves.toMatchObject({ ok: false });
    await expect(confirmarLocalAction("TKT-2031-0001")).resolves.toMatchObject({ ok: true });
    expect(mundo().tickets.find((t) => t.folio === "TKT-2031-0001")!.estado).toBe("CERRADO");
    expect(mundo().eventos.at(-1)).toMatchObject({ tipo: "cierre" });
  });

  it("reabrir 'No, sigue fallando' lo deja en curso, quita la solución y lo anota 'desde la tienda'", async () => {
    await expect(reabrirLocalAction("TKT-2031-0001", "")).resolves.toMatchObject({ ok: false });
    await expect(reabrirLocalAction("TKT-2031-0001", "Volvió a sonar sola esta mañana")).resolves.toMatchObject({ ok: true });
    expect(mundo().tickets.find((t) => t.folio === "TKT-2031-0001")).toMatchObject({ estado: "ASIGNADO", solucion: null });
    expect(mundo().eventos.at(-1)).toMatchObject({ tipo: "est", titulo: "Reabierto por Tomás Tienda desde la tienda" });
    expect(mundo().comentarios.at(-1)).toMatchObject({ texto: "Volvió a sonar sola esta mañana", perfil: "CLIENTE_TIENDA" });
  });

  it("confirmar o reabrir un reporte de otra tienda o empresa no cambia nada", async () => {
    const antes = JSON.stringify(mundo().tickets);
    await expect(confirmarLocalAction("TKT-2031-0003")).resolves.toMatchObject({ ok: false });
    await expect(reabrirLocalAction("TKT-2031-0004", "no es mío pero lo reabro")).resolves.toMatchObject({ ok: false });
    expect(JSON.stringify(mundo().tickets)).toBe(antes);
  });

  it("si la base no responde, la acción avisa con un mensaje claro", async () => {
    base.fallar = () => new BaseNoDisponible(new Error("srv-ficticio"));
    const r = await comentarLocalAction("TKT-2031-0002", "hola, ¿hay novedades?");
    expect(r).toEqual({ ok: false, aviso: MENSAJE_BASE_NO_RESPONDE });
  });
});

// ── Reportar una falla ──────────────────────────────────────────────────────

type Campos = { sucursal?: string; equipo?: string; tipos?: string[]; urgencia?: string; desde?: string; descripcion?: string; nombre?: string; telefono?: string; anterior?: string };
function formulario(c: Campos = {}, archivos: [string, Uint8Array][] = [["antena.png", PNG]]) {
  const fd = new FormData();
  const v = { sucursal: "101", equipo: "A-EQ-1", tipos: ["falsa", "nodet"], urgencia: "alta", desde: "ayer", descripcion: "La antena suena cuando nadie pasa", nombre: "Tomás Tienda", telefono: "987654321", ...c };
  if (v.sucursal) fd.set("sucursal", v.sucursal);
  if (v.equipo !== undefined) fd.set("equipo", v.equipo);
  for (const t of v.tipos) fd.append("tipos", t);
  if (v.urgencia) fd.set("urgencia", v.urgencia);
  fd.set("desde", v.desde); fd.set("descripcion", v.descripcion); fd.set("nombre", v.nombre); fd.set("telefono", v.telefono);
  if (v.anterior) fd.set("anterior", v.anterior);
  for (const [n, d] of archivos) fd.append("archivos", new File([d as BlobPart], n, { type: "image/png" }));
  return fd;
}
const enviar = (fd: FormData, cabeceras: Record<string, string> = {}) =>
  crearReporte(new Request("http://localhost:3000/api/local/reportes", { method: "POST", body: fd, headers: cabeceras }));

describe("Reportar una falla", () => {
  it("crea el ticket de la tienda con sus fallas, prioridad, desde cuándo, contacto, adjuntos y evento; devuelve el folio real", async () => {
    const r = await enviar(formulario());
    expect(r.status).toBe(201);
    const j = await r.json();
    expect(j).toEqual({ ok: true, folio: "TKT-2031-0005" });
    const t = mundo().tickets.find((x) => x.folio === j.folio)!;
    expect(t).toMatchObject({
      sucursal_id: 101, serie: "A-EQ-1", tipo: "FALSA_ALARMA", prioridad: "ALTA", estado: "NUEVO", desde: "ayer",
      contacto_nombre: "Tomás Tienda", contacto_telefono: "987654321", descripcion: "La antena suena cuando nadie pasa",
      creado_por_cliente: TIENDA_A, perfil_autor: "CLIENTE_TIENDA", anterior: null,
    });
    expect(mundo().ticketTipos.filter((x) => x.ticket_id === t.id).map((x) => [x.tipo, x.orden])).toEqual([["FALSA_ALARMA", 1], ["NO_DETECTA", 2]]);
    expect(mundo().adjuntos.filter((a) => a.ticket_id === t.id)).toMatchObject([{ nombre: "antena.png", mime: "image/png", bytes: PNG.length }]);
    expect(mundo().eventos.at(-1)).toMatchObject({ tipo: "crea", ticket_id: t.id, usuario_cliente_id: TIENDA_A });
    // El archivo se guardó bajo cliente/tienda de la SESIÓN, y la base conoce su clave.
    const clave = mundo().adjuntos.at(-1)!.almacen_clave!;
    expect(clave).toMatch(/^c1\/s101\/[0-9a-f-]{36}\.png$/);
    expect(guardados.get(clave)).toEqual(PNG);
  });

  it("el ticket queda visible en el portal del cliente y en el de la tienda, marcado 'desde la tienda'", async () => {
    await enviar(formulario());
    const { datosDe } = await import("@/lib/dmc/servidor/datos");
    const { alcanceDeCuenta } = await import("../dobles/base-falsa");
    const oficina = await datosDe(alcanceDeCuenta(mundo(), OFICINA_A));
    const t = oficina.tickets.find((x) => x.id === "TKT-2031-0005")!;
    expect(t).toMatchObject({ creadoPor: "Tomás Tienda", desde: "ayer", tipos: ["falsa", "nodet"] });
    const tienda = await datosTienda();
    expect(!tienda.sinSucursal && tienda.datos.tickets.some((x) => x.id === "TKT-2031-0005")).toBe(true);
  });

  it("acepta un video y 'No estoy seguro' (equipo vacío)", async () => {
    const r = await enviar(formulario({ equipo: "" }, [["falla.mp4", MP4]]));
    expect(r.status).toBe(201);
    const t = mundo().tickets.find((x) => x.folio === "TKT-2031-0005")!;
    expect(t.serie).toBeNull();
    expect(mundo().adjuntos.at(-1)).toMatchObject({ mime: "video/mp4", nombre: "falla.mp4" });
  });

  it("'Volver a reportar': guarda el ticket anterior; un folio de otra tienda o empresa se ignora", async () => {
    await enviar(formulario({ anterior: "TKT-2031-0001" }));
    expect(mundo().tickets.find((x) => x.folio === "TKT-2031-0005")!.anterior).toBe("TKT-2031-0001");
    for (const ajeno of ["TKT-2031-0004", "TKT-2031-0003"]) {
      const r = await enviar(formulario({ anterior: ajeno }));
      const folio = (await r.json()).folio as string;
      expect(mundo().tickets.find((x) => x.folio === folio)!.anterior, ajeno).toBeNull();
    }
  });

  it.each([
    ["sin equipo elegido", { equipo: undefined as unknown as string }, "eq"],
    ["sin falla marcada", { tipos: [] }, "tipo"],
    ["con una falla inventada", { tipos: ["falsa", "hackeo"] }, "tipo"],
    ["sin urgencia", { urgencia: "" }, "urg"],
    ["con una urgencia inventada", { urgencia: "urgentisima" }, "urg"],
    ["con una descripción de menos de 10 caracteres", { descripcion: "corta" }, "det"],
    ["con una descripción de más de 600", { descripcion: "x".repeat(601) }, "det"],
    ["sin nombre de contacto", { nombre: " " }, "det"],
    ["con un teléfono de 8 dígitos", { telefono: "98765432" }, "det"],
    ["con un 'desde cuándo' inventado", { desde: "ayer-noche" }, "det"],
  ] as [string, Campos, string][])("rechaza un reporte %s", async (_n, campos, seccion) => {
    const r = await enviar(formulario(campos));
    expect(r.status).toBe(422);
    expect((await r.json()).errores[seccion]).toBeTruthy();
    expect(mundo().tickets).toHaveLength(4);
    expect(guardados.size).toBe(0);
  });

  it("exige al menos un archivo y no más de 6", async () => {
    const sin = await enviar(formulario({}, []));
    expect(sin.status).toBe(422);
    expect((await sin.json()).errores.ev).toBe("Sube al menos una foto o video.");
    const muchos = await enviar(formulario({}, Array.from({ length: 7 }, (_, i) => [`f${i}.png`, PNG] as [string, Uint8Array])));
    expect(muchos.status).toBe(422);
    expect((await muchos.json()).errores.ev).toMatch(/Máximo 6/);
    expect(mundo().tickets).toHaveLength(4);
  });

  it("valida el tipo REAL del archivo: un texto renombrado a .jpg, un SVG o un ejecutable no pasan", async () => {
    for (const [nombre, datos] of [["foto.jpg", TEXTO], ["dibujo.svg", new TextEncoder().encode("<svg onload=alert(1)></svg>")], ["a.png", Uint8Array.from([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0, 4, 0, 0, 0, 255, 255])]] as [string, Uint8Array][]) {
      const r = await enviar(formulario({}, [[nombre, datos]]));
      expect(r.status, nombre).toBe(422);
      expect((await r.json()).errores.ev).toMatch(/Solo fotos o videos/);
    }
    expect(guardados.size).toBe(0);
    expect(mundo().tickets).toHaveLength(4);
  });

  it("un archivo de más de 50 MB se rechaza sin guardarlo", async () => {
    const grande = new File([new Uint8Array(51 * 1024 * 1024)], "video.mp4");
    const fd = formulario({}, []);
    fd.append("archivos", grande);
    const r = await enviar(fd);
    expect(r.status).toBe(422);
    expect((await r.json()).errores.ev).toMatch(/50 MB/);
    expect(guardados.size).toBe(0);
  });

  it("una petición de más de 6 × 50 MB se corta antes de leerla", async () => {
    const r = await enviar(formulario(), { "content-length": String(400 * 1024 * 1024) });
    expect(r.status).toBe(413);
    expect(guardados.size).toBe(0);
  });

  it("la tienda del formulario debe ser una de la cuenta: no otra tienda del cliente ni de otra empresa", async () => {
    for (const sucursal of ["102", "201", "999", "abc"]) {
      const r = await enviar(formulario({ sucursal }));
      expect([403, 422], sucursal).toContain(r.status);
    }
    expect(mundo().tickets).toHaveLength(4);
    expect(guardados.size).toBe(0);
  });

  it("una cuenta con dos tiendas reporta en la que el formulario indica (si es suya)", async () => {
    cuentaId = MULTI_A;
    const r = await enviar(formulario({ sucursal: "102", equipo: "A-EQ-3" }));
    expect(r.status).toBe(201);
    expect(mundo().tickets.find((x) => x.folio === "TKT-2031-0005")!.sucursal_id).toBe(102);
  });

  it("un equipo de otra tienda no sirve: se rechaza y NO quedan archivos huérfanos", async () => {
    const r = await enviar(formulario({ equipo: "A-EQ-3" })); // equipo de la tienda 102, cuenta de la 101
    expect(r.status).toBe(422);
    expect((await r.json()).errores.eq).toBeTruthy();
    expect(mundo().tickets).toHaveLength(4);
    expect(guardados.size).toBe(0);
    expect(borrados).toHaveLength(1);
  });

  it("un equipo de otra empresa tampoco", async () => {
    const r = await enviar(formulario({ equipo: "B-EQ-1" }));
    expect(r.status).toBe(422);
    expect(mundo().tickets).toHaveLength(4);
  });

  it("solo cuentas de tienda: la oficina, el personal DMC y quien no tiene sesión reciben 401", async () => {
    cuentaId = OFICINA_A;
    expect((await enviar(formulario())).status).toBe(401);
    cuentaId = 0;
    expect((await enviar(formulario())).status).toBe(401);
    expect(mundo().tickets).toHaveLength(4);
  });

  it("rechaza una petición que viene de otro sitio", async () => {
    const r = await enviar(formulario(), { origin: "https://sitio-malo.example", host: "localhost:3000" });
    expect(r.status).toBe(403);
    expect(mundo().tickets).toHaveLength(4);
  });

  it("si la base no responde, avisa con un mensaje claro y borra lo guardado", async () => {
    vi.spyOn(base, "transaccion").mockRejectedValue(new BaseNoDisponible(new Error("srv-ficticio:1433")));
    const r = await enviar(formulario());
    expect(r.status).toBe(503);
    const j = await r.json();
    expect(j).toEqual({ ok: false, aviso: MENSAJE_BASE_NO_RESPONDE });
    expect(JSON.stringify(j)).not.toContain("srv-ficticio");
    expect(guardados.size).toBe(0);
  });

  it("el nombre de un archivo hostil no cambia dónde se guarda", async () => {
    await enviar(formulario({}, [["../../../etc/passwd.png", PNG]]));
    const clave = mundo().adjuntos.at(-1)!.almacen_clave!;
    expect(clave).toMatch(/^c1\/s101\/[0-9a-f-]{36}\.png$/);
    expect(mundo().adjuntos.at(-1)!.nombre).toBe("passwd.png");
  });
});

// ── Soporte ─────────────────────────────────────────────────────────────────

describe("Soporte", () => {
  it("cada tienda ve solo SU conversación", async () => {
    const t = await datosTienda();
    if (t.sinSucursal) throw new Error("x");
    expect(t.chat).toBe(true);
    expect(t.sinLeer).toBe(1);
    const { leerMensajes } = await import("@/lib/dmc/servidor/soporte");
    const m = await leerMensajes(t.alcance);
    expect(m.map((x) => x.txt)).toEqual(["Hola A Centro"]);
    expect(JSON.stringify(m)).not.toContain("privado");
  });

  it("escribir guarda el mensaje en la tienda elegida, con la cuenta como autora", async () => {
    await expect(enviarSoporteAction("   ")).resolves.toMatchObject({ ok: false });
    await expect(enviarSoporteAction("¿Cuándo viene el técnico? clave: 9999")).resolves.toMatchObject({ ok: true });
    expect(mundo().mensajes.at(-1)).toMatchObject({ sucursal_id: 101, origen: "TIENDA", autor_cliente_id: TIENDA_A, texto: "¿Cuándo viene el técnico? clave: ••••" });
  });

  it("una cuenta con dos tiendas escribe en la elegida", async () => {
    cuentaId = MULTI_A;
    cookieSucursal = "102";
    await enviarSoporteAction("Hola desde A Sur");
    expect(mundo().mensajes.at(-1)).toMatchObject({ sucursal_id: 102 });
  });

  it("abrir el chat marca como leídos los mensajes de DMC de esa tienda y de ninguna otra", async () => {
    await marcarSoporteLeidoAction();
    expect(mundo().mensajes.find((m) => m.id === 1)!.leido_en).not.toBeNull();
    expect(mundo().mensajes.find((m) => m.id === 2)!.leido_en).toBeNull(); // el de B sigue sin leer
  });

  it("si la tabla del script 007 no existe, no hay chat: no se lee ni se escribe y se avisa", async () => {
    mundo().hayTablaSoporte = false;
    const t = await datosTienda();
    expect(!t.sinSucursal && t.chat).toBe(false);
    expect(!t.sinSucursal && t.sinLeer).toBe(0);
    await expect(enviarSoporteAction("hola")).resolves.toMatchObject({ ok: false, aviso: expect.stringContaining("no está disponible") });
    expect(base.registro.map((r) => r.tag).filter((x) => x.startsWith("soporte.") && x !== "soporte.existe")).toEqual([]);
  });
});
