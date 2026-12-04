import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// «Ver como cliente / tienda» de la mesa de ayuda (lib/dmc/servidor/vista.ts), con la
// sesión REAL de lib/auth (cookie firmada) y la base simulada: dos clientes ficticios
// (A: tiendas 101 y 102; B: 201), una coordinadora DMC (id 5) y las cuentas del mundo base.

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (n: string) => (jar.has(n) ? { value: jar.get(n)! } : undefined),
    set: (n: string, v: string, o?: { maxAge?: number }) => { if (o?.maxAge === 0) jar.delete(n); else jar.set(n, v); },
    delete: (n: string) => { jar.delete(n); },
  })),
  headers: vi.fn(async () => new Headers()),
}));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); }),
  redirect: vi.fn((d: string) => { throw new Error(`NEXT_REDIRECT:${d}`); }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { comentarAction, confirmarAction, reabrirAction } from "@/app/actions/portal-tickets";
import {
  comentarLocalAction, confirmarLocalAction, elegirSucursalAction, enviarSoporteAction, marcarSoporteLeidoAction, reabrirLocalAction,
} from "@/app/actions/local";
import { cambiarClaveAction, cerrarOtrasSesionesAction, guardarDatosAction, quitarFotoAction } from "@/app/actions/cuenta";
import { guardarPreferenciasAvisosAction, marcarAvisoLeidoAction, marcarTodoLeidoAction } from "@/app/actions/avisos";
import { entrarVista, salirVista } from "@/app/actions/vista";
import { GET as buscador } from "@/app/api/buscador/route";
import { POST as crearReporte } from "@/app/api/local/reportes/route";
import { POST as crearSolicitud } from "@/app/api/local/reportes/solicitud/route";
import { BASE_ID_CLIENTE } from "@/lib/data/db/usuarios";
import { fijarEjecutor } from "@/lib/db/ejecutor";
import { datosPortalVista } from "@/lib/dmc/servidor/datos";
import { olvidarObjetos } from "@/lib/dmc/servidor/objetos";
import { datosTiendaVista } from "@/lib/dmc/servidor/tienda";
import {
  COOKIE_VISTA, VIGENCIA_VISTA, firmarVista, leerVista, sucursalesParaVista, verificarVista, type CargaVista,
} from "@/lib/dmc/servidor/vista";
import { COOKIE_SESION, firmarToken } from "@/lib/session";
import { BaseFalsa, crearMundo } from "../dobles/base-falsa";
import { prepararMesa } from "../dobles/mesa";

const ADMIN = 5;
const SIN_ROL = 6;
let base: BaseFalsa;

const entrarComo = async (uid: number) => jar.set(COOKIE_SESION, await firmarToken(uid, 0, false));
const cliente = (idReal: number) => BASE_ID_CLIENTE + idReal;
const vista = (c: Omit<CargaVista, "exp">, ahora?: number) => jar.set(COOKIE_VISTA, firmarVista(c, ahora));
const VISTA_B: Omit<CargaVista, "exp"> = { uid: ADMIN, cli: 2, modo: "cliente", suc: null };
const VISTA_A_CENTRO: Omit<CargaVista, "exp"> = { uid: ADMIN, cli: 1, modo: "tienda", suc: 101 };

beforeEach(() => {
  jar.clear();
  const mundo = crearMundo();
  mundo.usuariosDmc.push(
    { id: ADMIN, email: "coord@dmc.test", password_hash: "$2b$10$x", nombre: "Coordinadora DMC", activo: true, sesion_version: 0, roles: "COORDINADOR" },
    { id: SIN_ROL, email: "sinrol@dmc.test", password_hash: "$2b$10$x", nombre: "Sin Rol", activo: true, sesion_version: 0, roles: "" },
  );
  base = prepararMesa(new BaseFalsa(mundo)).registrar({
    "vista.sucursales": {
      ambito: "admin",
      fn: (_p, m) => m.sucursales.filter((s) => s.activo).map((s) => ({ id: s.id, cliente_id: s.cliente_id, nombre: s.nombre })),
    },
  });
  fijarEjecutor(base);
  olvidarObjetos();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => fijarEjecutor(null));

describe("la cookie de vista", () => {
  it("con firma válida devuelve lo que se firmó", () => {
    const ahora = Date.UTC(2031, 2, 1);
    const c = verificarVista(firmarVista(VISTA_A_CENTRO, ahora), ahora + 1000);
    expect(c).toEqual({ ...VISTA_A_CENTRO, exp: Math.floor(ahora / 1000) + VIGENCIA_VISTA });
  });

  it("vence a las 2 horas", () => {
    const ahora = Date.UTC(2031, 2, 1);
    const token = firmarVista(VISTA_B, ahora);
    expect(verificarVista(token, ahora + (VIGENCIA_VISTA - 1) * 1000)).not.toBeNull();
    expect(verificarVista(token, ahora + VIGENCIA_VISTA * 1000)).toBeNull();
  });

  it("una cookie manipulada, recortada o inventada no vale", () => {
    const token = firmarVista(VISTA_B);
    const [cuerpo, firma] = token.split(".");
    const otroCuerpo = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(cuerpo, "base64url").toString()), cli: 1 })).toString("base64url");
    const firmaMala = `${firma.slice(0, -2)}${firma.endsWith("AA") ? "BB" : "AA"}`;
    for (const malo of [`${otroCuerpo}.${firma}`, `${cuerpo}.${firmaMala}`, cuerpo, `.${firma}`, "", "x.y", `${cuerpo}.`, "a".repeat(5000)]) {
      expect(verificarVista(malo), malo.slice(0, 30)).toBeNull();
    }
    expect(verificarVista(undefined)).toBeNull();
  });

  it("un token de sesión no sirve como vista", async () => {
    expect(verificarVista(await firmarToken(ADMIN, 0, false))).toBeNull();
  });

  it("una vista de tienda sin tienda, o de cliente con tienda, no vale", () => {
    expect(verificarVista(firmarVista({ uid: ADMIN, cli: 1, modo: "tienda", suc: null }))).toBeNull();
    // firmarVista descarta la tienda en modo cliente.
    expect(verificarVista(firmarVista({ uid: ADMIN, cli: 1, modo: "cliente", suc: 101 }))?.suc).toBeNull();
  });
});

describe("leerVista: se vuelve a validar contra la sesión de cada petición", () => {
  it("el admin que la firmó la ve", async () => {
    await entrarComo(ADMIN);
    vista(VISTA_B);
    await expect(leerVista()).resolves.toMatchObject({ carga: { cli: 2, modo: "cliente" }, sesion: { usuario: { id: ADMIN } } });
  });

  it("sin sesión, con otro uid, sin permiso de admin o vencida, se ignora", async () => {
    vista(VISTA_B);
    await expect(leerVista()).resolves.toBeNull();

    await entrarComo(ADMIN);
    vista({ ...VISTA_B, uid: 99 });
    await expect(leerVista()).resolves.toBeNull();

    // Una cuenta de cliente con una vista a su nombre: no tiene admin.ver.
    await entrarComo(cliente(11));
    vista({ ...VISTA_B, uid: cliente(11) });
    await expect(leerVista()).resolves.toBeNull();

    // Personal DMC sin rol (sin admin.ver).
    await entrarComo(SIN_ROL);
    vista({ ...VISTA_B, uid: SIN_ROL });
    await expect(leerVista()).resolves.toBeNull();

    await entrarComo(ADMIN);
    vista(VISTA_B, Date.now() - (VIGENCIA_VISTA + 5) * 1000);
    await expect(leerVista()).resolves.toBeNull();
  });
});

describe("lecturas del portal con vista", () => {
  it("«Ver como cliente» lee SOLO ese cliente, con todas sus tiendas, declarado como cliente y sin permisos de escribir", async () => {
    await entrarComo(ADMIN);
    vista(VISTA_B);
    const r = await datosPortalVista();
    expect(r.vista).toEqual({ modo: "cliente", nombreCliente: "Empresa B" });
    expect(r.datos.tiendas.map((t) => t.nombre)).toEqual(["B Única"]);
    expect(r.datos.tickets.map((t) => t.id)).toEqual(["TKT-2031-0004"]);
    expect(JSON.stringify(r.datos)).not.toMatch(/A Centro|A Sur|TKT-2031-000[123]/);
    expect(r.sesion.permisos.every((p) => p.endsWith(".ver"))).toBe(true);
    expect(r.sesion.permisos).not.toContain("tickets.crear");
    expect(r.sesion.usuario.idReal).toBe(0);
    for (const q of base.registro.filter((x) => x.tag && x.tag !== "ahora")) {
      expect(q.admin, q.tag).toBe(false);
      expect(q.params.cliente, q.tag).toBe(2);
    }
  });

  it("«Ver como tienda» lee SOLO esa tienda", async () => {
    await entrarComo(ADMIN);
    vista(VISTA_A_CENTRO);
    const t = await datosTiendaVista();
    if (t.sinSucursal) throw new Error("debía tener tienda");
    expect(t.vista).toEqual({ modo: "tienda", nombreCliente: "Empresa A", nombreSucursal: "A Centro" });
    expect(t.tiendas).toEqual([{ id: 101, nombre: "A Centro" }]);
    expect(t.datos.tickets.map((x) => x.id).sort()).toEqual(["TKT-2031-0001", "TKT-2031-0002"]);
    expect(JSON.stringify(t.datos)).not.toMatch(/A Sur|B Única|TKT-2031-000[34]/);
    expect(t.sesion.permisos).not.toContain("tickets.crear");
  });

  it("una tienda que no es de ese cliente no muestra nada", async () => {
    await entrarComo(ADMIN);
    vista({ uid: ADMIN, cli: 1, modo: "tienda", suc: 201 });
    const t = await datosTiendaVista();
    expect(t.sinSucursal).toBe(true);
    expect(JSON.stringify(t)).not.toMatch(/Secreto de B|TKT-2031-0004/);
  });

  it("sin vista todo sigue como antes: el admin vuelve a /mesa y el cliente ve lo suyo", async () => {
    await entrarComo(ADMIN);
    await expect(datosPortalVista()).rejects.toThrow("NEXT_REDIRECT:/mesa");
    await expect(datosTiendaVista()).rejects.toThrow("NEXT_REDIRECT:/mesa");
    await entrarComo(cliente(11));
    vista({ ...VISTA_B, uid: cliente(11) }); // una vista a su nombre no le sirve
    const r = await datosPortalVista();
    expect(r.vista).toBeNull();
    expect(r.datos.empresa.nombre).toBe("Empresa A");
  });

  it("una vista de un modo que abre el otro portal vuelve al suyo", async () => {
    await entrarComo(ADMIN);
    vista(VISTA_A_CENTRO);
    await expect(datosPortalVista()).rejects.toThrow("NEXT_REDIRECT:/local");
    vista(VISTA_B);
    await expect(datosTiendaVista()).rejects.toThrow("NEXT_REDIRECT:/portal");
  });

  it("el buscador entrega el índice del cliente de la vista, y nada con una vista de tienda", async () => {
    await entrarComo(ADMIN);
    vista(VISTA_B);
    const r = await buscador();
    expect(r.status).toBe(200);
    const { indice } = (await r.json()) as { indice: { tickets: { id: string }[] } };
    expect(indice.tickets.map((t) => t.id)).toEqual(["TKT-2031-0004"]);
    vista(VISTA_A_CENTRO);
    expect((await buscador()).status).toBe(401);
  });
});

/** Rechazada: o redirige (exigirCliente / exigirTienda) o responde ok: false. Nunca toca datos de cliente. */
async function rechazada(nombre: string, accion: () => Promise<unknown>) {
  base.registro = [];
  let r: unknown;
  try {
    r = await accion();
  } catch (err) {
    expect(String(err), nombre).toMatch(/NEXT_REDIRECT:\/(mesa|login)/);
    r = { ok: false };
  }
  if (r instanceof Response) expect(r.status, nombre).toBeGreaterThanOrEqual(400);
  else expect((r as { ok: boolean }).ok, nombre).toBe(false);
  // Solo se leyó la sesión (consultas sin etiqueta): ninguna lectura ni escritura del portal.
  expect(base.registro.filter((q) => q.tag).map((q) => q.tag), nombre).toEqual([]);
}

describe("un admin con vista no puede escribir nada", () => {
  const PNG = new Blob([Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])], { type: "image/png" });
  const formulario = () => {
    const fd = new FormData();
    fd.set("sucursal", "101"); fd.set("tipos", "FALSA_ALARMA"); fd.set("urg", "media"); fd.set("desc", "La antena suena sola todo el día");
    fd.set("nombre", "Admin"); fd.set("tel", "912345678"); fd.append("archivos", PNG, "foto.png");
    return fd;
  };

  it("en el portal del cliente: comentar, confirmar, reabrir, Mi cuenta, avisos y nueva solicitud", async () => {
    await entrarComo(ADMIN);
    vista({ uid: ADMIN, cli: 1, modo: "cliente", suc: null });
    await rechazada("comentar", () => comentarAction("TKT-2031-0002", "hola desde la vista"));
    await rechazada("confirmar", () => confirmarAction("TKT-2031-0001"));
    await rechazada("reabrir", () => reabrirAction("TKT-2031-0001", "sigue fallando la antena"));
    await rechazada("datos", () => guardarDatosAction({ nombre: "Otro", correo: "x@x.test", telefono: "912345678" }));
    await rechazada("clave", () => cambiarClaveAction({ actual: "x", nueva: "Nueva-clave-123", repetida: "Nueva-clave-123" }));
    await rechazada("sesiones", () => cerrarOtrasSesionesAction());
    await rechazada("foto", () => quitarFotoAction());
    await rechazada("aviso", () => marcarAvisoLeidoAction(1));
    await rechazada("avisos", () => marcarTodoLeidoAction(Date.now()));
    await rechazada("prefs", () => guardarPreferenciasAvisosAction({}));
    await rechazada("solicitud", () => crearSolicitud(new Request("http://x.test/api/local/reportes/solicitud", { method: "POST", body: formulario() })));
    const t = base.mundo.tickets.find((x) => x.folio === "TKT-2031-0001")!;
    expect(t.estado).toBe("RESUELTO");
    expect(base.mundo.tickets).toHaveLength(4);
  });

  it("en el portal de tienda: comentar, confirmar, reabrir, chat, marcar leído, cambiar de tienda y reportar", async () => {
    await entrarComo(ADMIN);
    vista(VISTA_A_CENTRO);
    const mensajes = base.mundo.mensajes.length;
    await rechazada("comentar", () => comentarLocalAction("TKT-2031-0002", "hola desde la vista"));
    await rechazada("confirmar", () => confirmarLocalAction("TKT-2031-0001"));
    await rechazada("reabrir", () => reabrirLocalAction("TKT-2031-0001", "sigue fallando la antena"));
    await rechazada("chat", () => enviarSoporteAction("hola"));
    await rechazada("leído", () => marcarSoporteLeidoAction());
    await rechazada("tienda", () => elegirSucursalAction(102));
    await rechazada("reporte", () => crearReporte(new Request("http://x.test/api/local/reportes", { method: "POST", body: formulario() })));
    expect(base.mundo.mensajes).toHaveLength(mensajes);
    expect(base.mundo.mensajes.every((m) => m.id !== 1 || m.leido_en === null)).toBe(true);
    expect(base.mundo.tickets).toHaveLength(4);
    expect(jar.has("dmc_tk_sucursal")).toBe(false);
  });
});

describe("entrar y salir", () => {
  it("el admin entra como cliente o como una tienda de ese cliente", async () => {
    await entrarComo(ADMIN);
    await expect(entrarVista(2)).rejects.toThrow("NEXT_REDIRECT:/portal");
    expect(verificarVista(jar.get(COOKIE_VISTA))).toMatchObject({ uid: ADMIN, cli: 2, modo: "cliente", suc: null });
    await expect(entrarVista(1, 102)).rejects.toThrow("NEXT_REDIRECT:/local");
    expect(verificarVista(jar.get(COOKIE_VISTA))).toMatchObject({ uid: ADMIN, cli: 1, modo: "tienda", suc: 102 });
  });

  it("una tienda de otro cliente, un cliente que no existe o ids inválidos no dejan cookie", async () => {
    await entrarComo(ADMIN);
    await expect(entrarVista(1, 201)).resolves.toMatchObject({ ok: false });
    await expect(entrarVista(99)).resolves.toMatchObject({ ok: false });
    for (const malo of [0, -1, 1.5, Number.NaN]) await expect(entrarVista(malo)).resolves.toMatchObject({ ok: false });
    await expect(entrarVista(1, 0)).resolves.toMatchObject({ ok: false });
    expect(jar.has(COOKIE_VISTA)).toBe(false);
  });

  it("una cuenta de cliente o sin sesión no puede entrar", async () => {
    await entrarComo(cliente(11));
    await expect(entrarVista(2)).rejects.toThrow("NEXT_REDIRECT:/portal");
    jar.delete(COOKIE_SESION);
    await expect(entrarVista(2)).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(jar.has(COOKIE_VISTA)).toBe(false);
  });

  it("salir borra la cookie y vuelve a la lista de clientes", async () => {
    await entrarComo(ADMIN);
    vista(VISTA_B);
    await expect(salirVista()).rejects.toThrow("NEXT_REDIRECT:/mesa/clientes");
    expect(jar.has(COOKIE_VISTA)).toBe(false);
  });

  it("la mesa lista las tiendas activas de cada cliente, leyendo como admin", async () => {
    await entrarComo(ADMIN);
    await expect(sucursalesParaVista()).resolves.toEqual({
      1: [{ id: 101, nombre: "A Centro" }, { id: 102, nombre: "A Sur" }],
      2: [{ id: 201, nombre: "B Única" }],
    });
    await entrarComo(cliente(11));
    await expect(sucursalesParaVista()).rejects.toThrow("NEXT_REDIRECT:/portal");
  });
});
