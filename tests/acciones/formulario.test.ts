import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Subida directa a R2 (firmas, claves ajenas, tipo falso, limpieza), descarga de adjuntos
// con su autorización, «Nueva solicitud» del portal del cliente y los avisos de la tienda.
// Base simulada (tests/dobles/base-falsa.ts) y R2 en memoria (tests/dobles/formulario.ts):
// nada sale a la red.

let cuentaId: number | null = 21;
let mundoActual: Mundo;
const DMC = -1;

const sesionActual = () => {
  if (cuentaId === null) return null;
  if (cuentaId === DMC) {
    return {
      usuario: { id: 7, idReal: 7, nombre: "Mesa DMC", cargo: "", rol: "Coordinador", tipo: "dmc" as const, roles: ["COORDINADOR" as const], clienteId: null, sucursales: [], iniciales: "MD", correo: "mesa@dmc.test", tel: "", activo: true },
      permisos: permisosDeRoles(["COORDINADOR"]), recordar: false,
    };
  }
  const c = mundoActual.cuentas.find((x) => x.id === cuentaId)!;
  return {
    usuario: {
      id: 1_000_000_000_000 + c.id, idReal: c.id, nombre: c.nombre, cargo: c.cargo ?? "", rol: "Cuenta", tipo: "cliente" as const,
      roles: [c.perfil as RolPortal], clienteId: c.cliente_id, sucursales: c.sucursales, iniciales: "XX", correo: c.email, tel: c.telefono ?? "", activo: true,
    },
    permisos: permisosDeRoles([c.perfil as RolPortal]), recordar: false,
  };
};
vi.mock("@/lib/auth", async (original) => {
  const real = await original<typeof import("@/lib/auth")>();
  return {
    ...real,
    getSesion: vi.fn(async () => sesionActual()),
    exigirSesion: vi.fn(async () => sesionActual()),
    exigirAdmin: vi.fn(async () => sesionActual()),
    exigirCliente: vi.fn(async () => {
      const s = sesionActual()!;
      return { ...s, clienteId: s.usuario.clienteId };
    }),
  };
});
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => ({ get: () => undefined, set: () => {}, delete: () => {} })), headers: vi.fn(async () => new Headers()) }));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); }),
  redirect: vi.fn((d: string) => { throw new Error(`NEXT_REDIRECT:${d}`); }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { GET as descargar } from "@/app/api/adjuntos/[id]/route";
import { POST as crearReporte } from "@/app/api/local/reportes/route";
import { POST as crearSolicitud } from "@/app/api/local/reportes/solicitud/route";
import { POST as firmar } from "@/app/api/local/reportes/subidas/route";
import { comentarLocalAction, confirmarLocalAction, reabrirLocalAction } from "@/app/actions/local";
import { comentarAction } from "@/app/actions/portal-tickets";
import { fijarAlmacen, type AlmacenAdjuntos } from "@/lib/adjuntos/almacen";
import { fijarEjecutor } from "@/lib/db/ejecutor";
import { BaseNoDisponible } from "@/lib/db/errores";
import { datosDe } from "@/lib/dmc/servidor/datos";
import { cierreAutomatico } from "@/lib/dmc/servidor/db";
import { olvidarObjetos } from "@/lib/dmc/servidor/objetos";
import { movimientos } from "@/lib/dmc/tickets";
import { permisosDeRoles } from "@/lib/permisos";
import type { RolPortal } from "@/lib/types";
import { BaseFalsa, alcanceDeCuenta, crearMundo, type FTicket, type Mundo } from "../dobles/base-falsa";
import { ORIGEN_R2, R2Falso, R2_PRUEBA, registrarFormulario } from "../dobles/formulario";

const TIENDA_A = 21, MULTI_A = 22, OFICINA_A = 11, OFICINA_B = 31, TIENDA_B = 32;
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8]);
const TEXTO = new TextEncoder().encode("esto es solo un texto que finge ser una foto");
const H = 3600e3;

let base: BaseFalsa;
let r2: R2Falso;
const mundo = () => base.mundo;

beforeEach(() => {
  mundoActual = crearMundo();
  base = registrarFormulario(new BaseFalsa(mundoActual));
  fijarEjecutor(base);
  olvidarObjetos();
  cuentaId = TIENDA_A;
  for (const v of ["R2_JURISDICTION", "ADJUNTOS_DIR"]) vi.stubEnv(v, "");
  for (const [k, v] of Object.entries(R2_PRUEBA)) vi.stubEnv(k, v);
  r2 = new R2Falso();
  vi.stubGlobal("fetch", vi.fn(r2.fetch));
  fijarAlmacen(null);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => { fijarEjecutor(null); fijarAlmacen(null); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const json = (url: string, cuerpo: object, cabeceras: Record<string, string> = {}) =>
  new Request(`http://localhost:3000${url}`, { method: "POST", body: JSON.stringify(cuerpo), headers: { "content-type": "application/json", ...cabeceras } });

type Subida = { clave: string; tipo: string; url: string };
async function pedirSubidas(archivos: { nombre: string; tipo: string; bytes: number }[], sucursal = 101) {
  const r = await firmar(json("/api/local/reportes/subidas", { sucursal, archivos }));
  return { r, j: (await r.json()) as { ok: boolean; subidas?: Subida[]; errores?: Record<string, string> } };
}
/** Firma y "sube" como lo haría el navegador. Devuelve las claves temporales. */
async function subir(datos: Uint8Array[] = [PNG], sucursal = 101): Promise<string[]> {
  const { j } = await pedirSubidas(datos.map((d, i) => ({ nombre: `foto${i}.png`, tipo: "image/png", bytes: d.byteLength })), sucursal);
  j.subidas!.forEach((s, i) => r2.subir(s.clave, datos[i]));
  return j.subidas!.map((s) => s.clave);
}
const campos = { sucursal: 101, equipo: "A-EQ-1", tipos: ["falsa"], urgencia: "alta", desde: "hoy", descripcion: "La antena suena sin motivo", nombre: "Tomás Tienda", telefono: "987654321" };
const reportar = (claves: string[], extra: object = {}) =>
  crearReporte(json("/api/local/reportes", { ...campos, ...extra, archivos: claves.map((clave, i) => ({ clave, nombre: `foto${i}.png` })) }));

// ── Firma ───────────────────────────────────────────────────────────────────

describe("firma de las subidas directas a R2", () => {
  it("una URL por archivo, PUT de 15 minutos, con tipo y tamaño firmados, bajo tmp/ y con el dueño de la SESIÓN; sin tocar la red", async () => {
    const { r, j } = await pedirSubidas([{ nombre: "IMG_1.HEIC", tipo: "", bytes: 2_000_000 }, { nombre: "v.mp4", tipo: "video/mp4", bytes: 10 }]);
    expect(r.status).toBe(200);
    expect(fetch).not.toHaveBeenCalled();
    const [a, b] = j.subidas!;
    expect(a.tipo).toBe("image/heic");
    expect(a.clave).toMatch(/^tmp\/c1\/s101\/u21\/[0-9a-f-]{36}\.heic$/);
    expect(b.clave).toMatch(/\.mp4$/);
    const u = new URL(a.url);
    expect(u.origin).toBe(ORIGEN_R2);
    expect(u.pathname).toBe(`/${R2_PRUEBA.R2_BUCKET}/${a.clave}`);
    expect(u.searchParams.get("X-Amz-Expires")).toBe("900");
    expect(u.searchParams.get("X-Amz-SignedHeaders")).toBe("content-length;content-type;host");
    expect(u.searchParams.get("X-Amz-Credential")).toMatch(/^clave-de-acceso-de-prueba\/\d{8}\/auto\/s3\/aws4_request$/);
    expect(u.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
    expect(a.url).not.toContain(R2_PRUEBA.R2_SECRET_ACCESS_KEY);
  });

  it("rechaza una tienda que no es de la cuenta, otro tipo de archivo, más de 50 MB y más de 6 archivos", async () => {
    expect((await pedirSubidas([{ nombre: "a.png", tipo: "image/png", bytes: 10 }], 102)).r.status).toBe(403);
    expect((await pedirSubidas([{ nombre: "a.png", tipo: "image/png", bytes: 10 }], 201)).r.status).toBe(403);
    expect((await pedirSubidas([{ nombre: "a.svg", tipo: "image/svg+xml", bytes: 10 }])).r.status).toBe(422);
    expect((await pedirSubidas([{ nombre: "a.mp4", tipo: "video/mp4", bytes: 50 * 1024 * 1024 + 1 }])).j.errores?.ev).toMatch(/50 MB/);
    expect((await pedirSubidas(Array.from({ length: 7 }, () => ({ nombre: "a.png", tipo: "image/png", bytes: 10 })))).r.status).toBe(400);
  });

  it("sin sesión, 401; desde otro sitio, 403", async () => {
    cuentaId = null;
    expect((await pedirSubidas([{ nombre: "a.png", tipo: "image/png", bytes: 10 }])).r.status).toBe(401);
    cuentaId = TIENDA_A;
    const r = await firmar(json("/api/local/reportes/subidas", { sucursal: 101, archivos: [] }, { origin: "https://malo.test" }));
    expect(r.status).toBe(403);
  });
});

// ── Crear el reporte con lo subido ──────────────────────────────────────────

describe("reporte con archivos subidos a R2", () => {
  it("copia cada archivo a su clave definitiva con su tipo real, crea el ticket, avisa a la empresa y borra lo temporal", async () => {
    const [tmp] = await subir();
    const r = await reportar([tmp]);
    expect(r.status).toBe(201);
    const { folio } = await r.json();
    const t = mundo().tickets.find((x) => x.folio === folio)!;
    const adj = mundo().adjuntos.filter((a) => a.ticket_id === t.id);
    expect(adj).toMatchObject([{ nombre: "foto0.png", mime: "image/png", bytes: PNG.length }]);
    const uuid = tmp.split("/").pop()!.replace(/\.png$/, "");
    expect(adj[0].almacen_clave).toMatch(new RegExp(`^c1/s101/${uuid}-[0-9a-f]{8}\\.png$`));
    const final = r2.objetos.get(adj[0].almacen_clave!)!;
    expect(final.tipo).toBe("image/png");
    expect(final.disposicion).toMatch(/^inline; filename="foto0\.png"/);
    expect(r2.objetos.has(tmp)).toBe(false);
    // El tipo se leyó con un GET de los primeros bytes.
    expect(r2.peticiones.some((p) => p.metodo === "GET" && p.clave === tmp)).toBe(true);
    expect(mundo().avisos).toMatchObject([{ cliente_id: 1, ticket_id: t.id, regla: "local", usuario_cliente_id: null, texto: `Tomás Tienda reportó ${folio} desde el portal del local` }]);
  });

  it("el mismo envío repetido (se perdió la respuesta) devuelve el mismo folio y no crea otro ticket", async () => {
    const claves = await subir([PNG, PNG]);
    const a = await (await reportar(claves)).json();
    const r = await reportar(claves);
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, folio: a.folio });
    expect(mundo().tickets).toHaveLength(5);
  });

  it("no acepta claves de otra cuenta, otra tienda u otra empresa, y no las borra", async () => {
    const ajenas = [
      "tmp/c1/s101/u22/0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0e.png",
      "tmp/c2/s201/u32/0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e0f.png",
      "tmp/c1/s102/u21/0e0e0e0e-0e0e-4e0e-8e0e-0e0e0e0e0e10.png",
      "c2/s201/x.jpg",
      "../c2/s201/x.jpg",
    ];
    for (const k of ajenas) {
      r2.subir(k, PNG);
      const r = await reportar([k]);
      expect(r.status, k).toBe(422);
      expect(await r.json(), k).toMatchObject({ motivo: "ajeno", resubir: true });
      expect(r2.objetos.has(k), k).toBe(true);
    }
    expect(mundo().tickets).toHaveLength(4);
  });

  it("no deja reutilizar la subida de un ticket ya creado para otro reporte distinto", async () => {
    const [k1] = await subir();
    await reportar([k1]);
    const [k2] = await subir();
    const r = await reportar([k1, k2]);
    expect(r.status).toBe(422);
    expect(mundo().tickets).toHaveLength(5);
    // La subida nueva se borró; lo del ticket ya creado sigue intacto.
    expect(r2.objetos.has(k2)).toBe(false);
    expect(mundo().adjuntos.filter((a) => a.ticket_id === 5).every((a) => r2.objetos.has(a.almacen_clave!))).toBe(true);
  });

  it("un archivo que no es foto ni video se rechaza por sus primeros bytes y no queda nada", async () => {
    const [k] = await subir([TEXTO]);
    const r = await reportar([k]);
    expect(r.status).toBe(422);
    expect(await r.json()).toMatchObject({ motivo: "tipo", resubir: true, errores: { ev: expect.stringMatching(/Solo fotos o videos/) } });
    expect(r2.objetos.size).toBe(0);
    expect(mundo().tickets).toHaveLength(4);
  });

  it("si el objeto no está (venció o no se subió) pide volver a subir", async () => {
    const { j } = await pedirSubidas([{ nombre: "a.png", tipo: "image/png", bytes: PNG.length }]);
    const r = await reportar([j.subidas![0].clave]);
    expect(r.status).toBe(422);
    expect(await r.json()).toMatchObject({ motivo: "falta", resubir: true });
  });

  it("si falla la copia, borra lo copiado y lo temporal", async () => {
    const claves = await subir([PNG, PNG]);
    r2.fallarCopia = true;
    const r = await reportar(claves);
    expect(r.status).toBe(502);
    expect(await r.json()).toMatchObject({ resubir: true });
    expect(r2.objetos.size).toBe(0);
  });

  it("si la transacción falla, no queda ni el ticket ni los archivos", async () => {
    const claves = await subir([PNG, PNG]);
    vi.spyOn(base, "transaccion").mockRejectedValue(new BaseNoDisponible(new Error("srv-ficticio")));
    const r = await reportar(claves);
    expect(r.status).toBe(503);
    expect(mundo().tickets).toHaveLength(4);
    expect(r2.objetos.size).toBe(0);
  });

  it("si la base no deja comprobar si el reporte se guardó, no borra nada (mejor un huérfano que un ticket sin evidencia)", async () => {
    const claves = await subir();
    vi.spyOn(base, "transaccion").mockRejectedValue(new BaseNoDisponible(new Error("corte")));
    const leer = base.leer.bind(base);
    vi.spyOn(base, "leer").mockImplementation(async (texto, p, o) => {
      if (texto.includes("q:adjunto.usado") && base.registro.some((x) => x.tag === "adjunto.usado")) throw new BaseNoDisponible(new Error("corte"));
      return leer(texto, p, o);
    });
    const r = await reportar(claves);
    expect(r.status).toBe(503);
    expect([...r2.objetos.keys()].some((k) => k.startsWith("c1/s101/"))).toBe(true);
  });
});

// ── Descarga ────────────────────────────────────────────────────────────────

const pedirAdjunto = (id: number | string, cabeceras: Record<string, string> = {}) =>
  descargar(new Request(`http://localhost:3000/api/adjuntos/${id}`, { headers: cabeceras }), { params: Promise.resolve({ id: String(id) }) });

describe("GET /api/adjuntos/{id}", () => {
  beforeEach(() => {
    // Un adjunto de una nota INTERNA (comentario 2, ticket 1 de la empresa A).
    mundo().adjuntos.push({ id: 2, ticket_id: 1, nombre: "interno.jpg", mime: "image/jpeg", bytes: 10, almacen_clave: "c1/s101/interno.jpg", comentario_id: 2 });
    // Uno de la tienda 102 de A.
    mundo().adjuntos.push({ id: 3, ticket_id: 3, nombre: "sur.png", mime: "image/png", bytes: 10, almacen_clave: "c1/s102/sur.png", comentario_id: null });
  });

  it("la empresa dueña lo ve (redirige a una URL firmada de 5 minutos); la otra empresa recibe 404", async () => {
    cuentaId = OFICINA_B;
    const r = await pedirAdjunto(1);
    expect(r.status).toBe(302);
    const u = new URL(r.headers.get("location")!);
    expect(u.pathname).toBe(`/${R2_PRUEBA.R2_BUCKET}/c2/s201/x.jpg`);
    expect(u.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(r.headers.get("cache-control")).toMatch(/no-store/);
    cuentaId = TIENDA_B;
    expect((await pedirAdjunto(1)).status).toBe(302);
    for (const c of [OFICINA_A, TIENDA_A]) {
      cuentaId = c;
      const n = await pedirAdjunto(1);
      expect(n.status, String(c)).toBe(404);
      expect(n.headers.get("location")).toBeNull();
    }
  });

  it("el encargado solo ve los de su tienda", async () => {
    cuentaId = TIENDA_A;
    expect((await pedirAdjunto(3)).status).toBe(404);
    cuentaId = MULTI_A;
    expect((await pedirAdjunto(3)).status).toBe(302);
  });

  it("un adjunto de nota interna nunca lo descarga una cuenta de cliente; la mesa de DMC sí, leyendo como admin", async () => {
    for (const c of [OFICINA_A, TIENDA_A, MULTI_A]) {
      cuentaId = c;
      expect((await pedirAdjunto(2)).status, String(c)).toBe(404);
    }
    cuentaId = DMC;
    expect((await pedirAdjunto(2)).status).toBe(302);
    expect(base.registro.find((x) => x.tag === "descarga.mesa")).toMatchObject({ admin: true });
  });

  it("sin sesión 401; un id que no es número, 404 sin consultar", async () => {
    cuentaId = null;
    expect((await pedirAdjunto(1)).status).toBe(401);
    cuentaId = OFICINA_B;
    base.registro = [];
    expect((await pedirAdjunto("1;DROP")).status).toBe(404);
    expect(base.registro).toHaveLength(0);
  });

  it("con la carpeta del servidor transmite el archivo con cabeceras seguras y admite rangos", async () => {
    const datos = new Uint8Array(100).map((_, i) => i);
    const disco: AlmacenAdjuntos = {
      guardar: async () => {}, eliminar: async () => {},
      archivo: {
        tamano: async (k) => (k === "c2/s201/x.jpg" ? datos.length : null),
        leer: (_k, rango) => new Blob([datos.slice(rango?.desde ?? 0, (rango?.hasta ?? datos.length - 1) + 1)]).stream(),
      },
    };
    fijarAlmacen(disco);
    cuentaId = OFICINA_B;
    const r = await pedirAdjunto(1);
    expect(r.status).toBe(200);
    expect(r.headers.get("content-type")).toBe("image/jpeg");
    expect(r.headers.get("x-content-type-options")).toBe("nosniff");
    expect(r.headers.get("content-disposition")).toMatch(/^inline; filename="foto-de-b\.jpg"/);
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(datos);
    const p = await pedirAdjunto(1, { range: "bytes=10-19" });
    expect(p.status).toBe(206);
    expect(p.headers.get("content-range")).toBe("bytes 10-19/100");
    expect(new Uint8Array(await p.arrayBuffer())).toEqual(datos.slice(10, 20));
    expect((await pedirAdjunto(1, { range: "bytes=200-" })).status).toBe(416);
  });
});

// ── Nueva solicitud ─────────────────────────────────────────────────────────

const solicitud = { sucursal: 101, tipos: ["nodet", "falsa"], urgencia: "critica", descripcion: "No detecta etiquetas en el acceso", nombre: "Paula Caja", telefono: "9 1234 5678" };

describe("Nueva solicitud del portal del cliente", () => {
  it("la oficina la crea sin archivos en una tienda suya, con sus fallas y sin aviso a la empresa", async () => {
    cuentaId = OFICINA_A;
    const r = await crearSolicitud(json("/api/local/reportes/solicitud", solicitud));
    expect(r.status).toBe(201);
    const { folio } = await r.json();
    const t = mundo().tickets.find((x) => x.folio === folio)!;
    expect(t).toMatchObject({ sucursal_id: 101, serie: null, prioridad: "CRITICA", contacto_nombre: "Paula Caja", contacto_telefono: "912345678", creado_por_cliente: OFICINA_A });
    expect(mundo().ticketTipos.filter((x) => x.ticket_id === t.id).map((x) => x.tipo)).toEqual(["NO_DETECTA", "FALSA_ALARMA"]);
    expect(base.registro.find((x) => x.tag === "crear.ticket")!.params.desde).toBeNull();
    expect(mundo().eventos.at(-1)).toMatchObject({ tipo: "crea", titulo: "Solicitud ingresada por Ana Oficina" });
    expect(mundo().avisos ?? []).toHaveLength(0);
  });

  it("con fotos subidas a R2 bajo la cuenta de la oficina", async () => {
    cuentaId = OFICINA_A;
    const [k] = await subir([PNG], 102);
    expect(k).toMatch(/^tmp\/c1\/s102\/u11\//);
    const r = await crearSolicitud(json("/api/local/reportes/solicitud", { ...solicitud, sucursal: 102, archivos: [{ clave: k, nombre: "foto.png" }] }));
    expect(r.status).toBe(201);
    expect(mundo().adjuntos.at(-1)!.almacen_clave).toMatch(/^c1\/s102\//);
  });

  it("'Crear solicitud similar' guarda el ticket anterior", async () => {
    cuentaId = OFICINA_A;
    const r = await crearSolicitud(json("/api/local/reportes/solicitud", { ...solicitud, anterior: "TKT-2031-0001" }));
    expect(mundo().tickets.find((x) => x.folio === "TKT-2031-0005")!.anterior).toBe("TKT-2031-0001");
    expect(r.status).toBe(201);
  });

  it("no en una tienda de otra empresa; no la usa un encargado de tienda; valida cada campo", async () => {
    cuentaId = OFICINA_A;
    expect((await crearSolicitud(json("/api/local/reportes/solicitud", { ...solicitud, sucursal: 201 }))).status).toBe(403);
    const v = await crearSolicitud(json("/api/local/reportes/solicitud", { ...solicitud, tipos: [], telefono: "12" }));
    expect(v.status).toBe(422);
    expect((await v.json()).errores).toEqual({ tipo: "Elige al menos un tipo de falla.", tel: "El teléfono debe tener 9 dígitos." });
    cuentaId = TIENDA_A;
    expect((await crearSolicitud(json("/api/local/reportes/solicitud", solicitud))).status).toBe(401);
    cuentaId = OFICINA_A;
    expect((await reportar([])).status).toBe(401);
    expect(mundo().tickets).toHaveLength(4);
  });

  it("también funciona en multipart (carpeta del servidor)", async () => {
    const guardados = new Map<string, Uint8Array>();
    fijarAlmacen({ guardar: async (k, d) => { guardados.set(k, d); }, eliminar: async (k) => { guardados.delete(k); } });
    cuentaId = OFICINA_A;
    const fd = new FormData();
    for (const [k, v] of Object.entries(solicitud)) for (const x of [v].flat()) fd.append(k, String(x));
    fd.append("archivos", new File([PNG as BlobPart], "a.png", { type: "image/png" }));
    const r = await crearSolicitud(new Request("http://localhost:3000/api/local/reportes/solicitud", { method: "POST", body: fd }));
    expect(r.status).toBe(201);
    expect([...guardados.keys()]).toEqual([expect.stringMatching(/^c1\/s101\/[0-9a-f-]{36}\.png$/)]);
  });
});

// ── Avisos de lo que hace la tienda ─────────────────────────────────────────

describe("avisos de la tienda (regla «local»)", () => {
  it("comentar, confirmar y reabrir desde la tienda avisan a la empresa; desde el portal del cliente, no", async () => {
    cuentaId = TIENDA_A;
    await expect(comentarLocalAction("TKT-2031-0001", "Sigue sonando a veces")).resolves.toMatchObject({ ok: true });
    await expect(reabrirLocalAction("TKT-2031-0001", "Volvió a sonar sola")).resolves.toMatchObject({ ok: true });
    expect(mundo().avisos!.map((a) => [a.regla, a.texto])).toEqual([
      ["local", "Tomás Tienda escribió en TKT-2031-0001 desde la tienda"],
      ["local", "Tomás Tienda reabrió TKT-2031-0001 desde la tienda"],
    ]);
    const t = mundo().tickets.find((x) => x.id === 1)!;
    Object.assign(t, { estado: "RESUELTO", resuelto_en: new Date(mundo().ahora.getTime() - 2 * H) });
    await expect(confirmarLocalAction("TKT-2031-0001")).resolves.toMatchObject({ ok: true });
    expect(mundo().avisos!.at(-1)).toMatchObject({ regla: "local", texto: "Tomás Tienda confirmó la solución de TKT-2031-0001 desde la tienda" });
    const antes = mundo().avisos!.length;
    cuentaId = OFICINA_A;
    const r = await comentarAction("TKT-2031-0002", "Un comentario de la oficina");
    expect(r).toMatchObject({ ok: true });
    expect(mundo().avisos!).toHaveLength(antes);
  });
});

// ── Correcciones pedidas por la mesa ────────────────────────────────────────

describe("lecturas del portal tras los cambios de la mesa", () => {
  it("la visita que cuenta es la más reciente (MAX), no la primera", async () => {
    await datosDe(alcanceDeCuenta(mundo(), OFICINA_A));
    const texto = base.registro.find((x) => x.tag === "tickets")!.texto;
    expect(texto).toMatch(/SELECT MAX\(ev\.creado_en\) FROM \S+ ev WHERE ev\.ticket_id = t\.id AND ev\.tipo = 'visita'\) AS visita_en/);
    expect(texto).not.toMatch(/MIN\(ev\.creado_en\)/);
  });

  it("un cierre automático guardado por la mesa se ve como automático, no como 'Cerrado por DMC'", async () => {
    const ahora = mundo().ahora.getTime();
    const resuelto = new Date(ahora - 100 * H);
    const auto = mundo().tickets.find((x) => x.id === 2)! as FTicket & { cierre_autor?: string };
    Object.assign(auto, { estado: "CERRADO", resuelto_en: resuelto, cerrado_en: new Date(resuelto.getTime() + 72 * H), cierre_autor: "Sistema" });
    const dmc = mundo().tickets.find((x) => x.id === 3)!;
    Object.assign(dmc, { estado: "CERRADO", tecnico: "Técnico Uno", asignado_en: new Date(ahora - 25 * H), resuelto_en: new Date(ahora - 20 * H), cerrado_en: new Date(ahora - 15 * H) });
    const d = await datosDe(alcanceDeCuenta(mundo(), OFICINA_A));
    const a = d.tickets.find((x) => x.id === "TKT-2031-0002")!;
    const b = d.tickets.find((x) => x.id === "TKT-2031-0003")!;
    expect(a.cierreAuto).toBe(true);
    expect(movimientos(a, ahora, "Ana").at(-1)).toMatchObject({ txt: "Cerrado automáticamente a las 72 h" });
    expect(movimientos(b, ahora, "Ana").at(-1)).toMatchObject({ txt: "Cerrado por DMC" });
  });

  it("sin el evento, la fecha exacta de las 72 h basta; un cierre confirmado por alguien nunca es automático", () => {
    const resuelto_en = new Date(Date.UTC(2031, 0, 1));
    const cerrado_en = new Date(resuelto_en.getTime() + 72 * H);
    expect(cierreAutomatico({ cerrado_por: null, cierre_autor: null, resuelto_en, cerrado_en })).toBe(true);
    expect(cierreAutomatico({ cerrado_por: "Ana", cierre_autor: "Ana", resuelto_en, cerrado_en })).toBe(false);
    expect(cierreAutomatico({ cerrado_por: null, cierre_autor: "Coordinación", resuelto_en, cerrado_en })).toBe(false);
    expect(cierreAutomatico({ cerrado_por: null, cierre_autor: null, resuelto_en, cerrado_en: null })).toBe(false);
  });
});
