import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Mesa de ayuda DMC (/mesa), con la base simulada (tests/dobles/base-falsa.ts +
// tests/dobles/mesa.ts): dos clientes ficticios (A: tiendas 101 y 102; B: 201) y tres
// técnicos de prueba. La sesión la fija cada prueba.

const DMC = 5;
let sesionActual: "dmc" | number | null = "dmc";
let mundoActual: Mundo;
let diferidas: (() => Promise<unknown>)[] = [];

vi.mock("@/lib/auth", async (original) => {
  const real = await original<typeof import("@/lib/auth")>();
  const { permisosDeRoles, tiene } = await import("@/lib/permisos");
  const { redirect } = await import("next/navigation");
  const sesion = () => {
    if (sesionActual === null) return null;
    if (sesionActual === "dmc") {
      const roles = ["COORDINADOR" as const];
      return {
        usuario: {
          id: DMC, idReal: DMC, nombre: "Coordinadora Prueba", cargo: "", rol: "Coordinador DMC", tipo: "dmc" as const, roles,
          clienteId: null, sucursales: [], iniciales: "CP", correo: "coordinadora@dmc.test", tel: "", activo: true,
        },
        permisos: permisosDeRoles(roles), recordar: false,
      };
    }
    const c = mundoActual.cuentas.find((x) => x.id === sesionActual)!;
    const roles = [c.perfil as "CLIENTE_ADMIN" | "CLIENTE_TIENDA"];
    return {
      usuario: {
        id: 1_000_000_000_000 + c.id, idReal: c.id, nombre: c.nombre, cargo: c.cargo ?? "", rol: "Cuenta", tipo: "cliente" as const, roles,
        clienteId: c.cliente_id, sucursales: c.sucursales, iniciales: "XX", correo: c.email, tel: c.telefono ?? "", activo: true,
      },
      permisos: permisosDeRoles(roles), recordar: false,
    };
  };
  const exigirSesion = async () => sesion() ?? redirect("/login");
  return {
    ...real,
    getSesion: vi.fn(async () => sesion()),
    exigirSesion: vi.fn(exigirSesion),
    // La misma regla que lib/auth.ts: sin el permiso, cada cuenta vuelve a su inicio.
    exigirAdmin: vi.fn(async (permiso = "admin.ver") => {
      const s = await exigirSesion();
      if (!tiene(s.permisos, permiso)) redirect(real.inicioDe(s.usuario));
      return s;
    }),
  };
});
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => ({ get: () => undefined, set: () => {}, delete: () => {} })), headers: vi.fn(async () => new Headers()) }));
vi.mock("next/navigation", () => ({
  notFound: vi.fn(() => { throw new Error("NEXT_NOT_FOUND"); }),
  redirect: vi.fn((d: string) => { throw new Error(`NEXT_REDIRECT:${d}`); }),
  unstable_rethrow: vi.fn(),
  useRouter: vi.fn(),
  usePathname: vi.fn(),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn((fn: () => Promise<unknown>) => { diferidas.push(fn); }) }));

import {
  asignarAction, escribirAction, leerSoporteAction, llegadaAction, prioridadAction, reabrirMesaAction, resolverAction, responderSoporteAction,
} from "@/app/actions/mesa";
import PaginaBandeja from "@/app/(dmc)/mesa/page";
import PaginaClientes from "@/app/(dmc)/mesa/clientes/page";
import PaginaSoporte from "@/app/(dmc)/mesa/soporte/page";
import PaginaTecnicos from "@/app/(dmc)/mesa/tecnicos/page";
import { fijarEjecutor } from "@/lib/db/ejecutor";
import { BaseNoDisponible } from "@/lib/db/errores";
import { exigirEscrituraAcotada, exigirSoloLectura } from "@/lib/db/guardias";
import { FILTROS_MESA, aQueryMesa, leerFiltrosMesa, type VistaBandeja } from "@/lib/dmc/mesa";
import { firmaDmc, validarMensaje, validarSolucion } from "@/lib/dmc/mesa-reglas";
import type { FichaPedida } from "@/lib/dmc/mesa-ficha";
import { leerDetalleTicket } from "@/lib/dmc/servidor/db";
import { cerrarVencidos } from "@/lib/dmc/servidor/mesa-cierre";
import { olvidarObjetos } from "@/lib/dmc/servidor/objetos";
import { BaseFalsa, alcanceDeCuenta, crearMundo, type Mundo } from "../dobles/base-falsa";
import { mundoMesa, prepararMesa, type ComentarioMesa, type EventoMesa, type MensajeMesa } from "../dobles/mesa";

const H = 3600e3;
const OFICINA_A = 11;
const TIENDA_A = 21;
let base: BaseFalsa;

const m = () => mundoMesa(base);
const ticket = (folio: string) => m().tickets.find((t) => t.folio === folio)!;
const eventos = (id: number) => (m().eventos as EventoMesa[]).filter((e) => e.ticket_id === id);
const avisos = () => m().avisos ?? [];
const sp = (q: Record<string, string> = {}) => Promise.resolve(q);
type Props<T> = { props: T };

beforeEach(() => {
  mundoActual = crearMundo();
  base = prepararMesa(new BaseFalsa(mundoActual));
  mundoActual = base.mundo;
  fijarEjecutor(base);
  olvidarObjetos();
  sesionActual = "dmc";
  diferidas = [];
});
afterEach(() => fijarEjecutor(null));

describe("solo personal DMC", () => {
  const acciones: [string, () => Promise<unknown>][] = [
    ["asignar", () => asignarAction("TKT-2031-0003", 501)],
    ["llegada", () => llegadaAction("TKT-2031-0002")],
    ["resolver", () => resolverAction("TKT-2031-0002", "Se cambió la antena completa.")],
    ["reabrir", () => reabrirMesaAction("TKT-2031-0001")],
    ["prioridad", () => prioridadAction("TKT-2031-0002", "alta")],
    ["mensaje", () => escribirAction("TKT-2031-0002", "Hola desde fuera", false)],
    ["nota", () => escribirAction("TKT-2031-0002", "Nota desde fuera", true)],
    ["soporte", () => responderSoporteAction(101, "Hola")],
    ["leer soporte", () => leerSoporteAction(101, 9)],
  ];
  it.each(acciones)("la acción %s rechaza cuentas de cliente y de tienda sin tocar la base", async (_n, accion) => {
    for (const [cuenta, destino] of [[OFICINA_A, "/portal"], [TIENDA_A, "/local"]] as const) {
      sesionActual = cuenta;
      await expect(accion()).rejects.toThrow(`NEXT_REDIRECT:${destino}`);
    }
    sesionActual = null;
    await expect(accion()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(base.registro.filter((r) => r.tag.startsWith("mesa."))).toEqual([]);
    expect(avisos()).toEqual([]);
  });

  it.each([
    ["bandeja", () => PaginaBandeja({ searchParams: sp() })],
    ["técnicos", () => PaginaTecnicos({ searchParams: sp() })],
    ["clientes", () => PaginaClientes()],
    ["soporte", () => PaginaSoporte({ searchParams: sp() })],
  ])("la página %s redirige a las cuentas de cliente y de tienda", async (_n, pagina) => {
    sesionActual = OFICINA_A;
    await expect(pagina()).rejects.toThrow("NEXT_REDIRECT:/portal");
    sesionActual = TIENDA_A;
    await expect(pagina()).rejects.toThrow("NEXT_REDIRECT:/local");
    expect(base.registro.filter((r) => r.tag.startsWith("mesa."))).toEqual([]);
    expect(diferidas).toEqual([]);
  });
});

describe("bandeja", () => {
  it("lee todos los clientes como admin, filtra por la URL y programa el cierre", async () => {
    const el = (await PaginaBandeja({ searchParams: sp({ tab: "todos" }) })) as unknown as Props<{ vista: VistaBandeja; ficha: FichaPedida | null }>;
    const { vista, ficha } = el.props;
    expect(vista.filas.map((f) => f.id).sort()).toEqual(["TKT-2031-0001", "TKT-2031-0002", "TKT-2031-0003", "TKT-2031-0004"]);
    expect(ficha).toBeNull();
    const mesa = base.registro.filter((r) => r.tag.startsWith("mesa."));
    expect(mesa.length).toBeGreaterThan(0);
    expect(mesa.every((r) => r.admin)).toBe(true);
    expect(diferidas).toHaveLength(1);

    const solo = (await PaginaBandeja({ searchParams: sp({ cli: "2", tab: "todos" }) })) as unknown as Props<{ vista: VistaBandeja }>;
    expect(solo.props.vista.filas.map((f) => f.id)).toEqual(["TKT-2031-0004"]);
    expect(solo.props.vista.chips).toEqual([["cli", "Cliente: Empresa B"]]);
  });

  it("los indicadores y las pestañas cuentan desde la base; sin asignar va en rojo", async () => {
    const el = (await PaginaBandeja({ searchParams: sp() })) as unknown as Props<{ vista: VistaBandeja }>;
    const { vista } = el.props;
    const k = Object.fromEntries(vista.indicadores.map((x) => [x.k, x.valor]));
    expect(k).toMatchObject({ ingresado: "1", resuelto: "1", en_visita: "0" });
    expect(vista.pestanas.find((p) => p.k === "ingresado")).toMatchObject({ cuenta: 1, alerta: true });
    expect(vista.opciones.map((o) => o.nombre)).not.toContain("Técnico Retirado");
  });

  it("la ficha se abre con ?ticket=FOLIO y trae las notas internas (solo en la mesa)", async () => {
    const el = (await PaginaBandeja({ searchParams: sp({ ticket: "TKT-2031-0001" }) })) as unknown as Props<{ ficha: FichaPedida }>;
    const chat = el.props.ficha.vista!.chat.filter((x) => x.k === "msg");
    expect(chat.some((x) => x.k === "msg" && x.nota && x.txt.includes("revisar costos"))).toBe(true);
    const otro = (await PaginaBandeja({ searchParams: sp({ ticket: "TKT-2031-9999" }) })) as unknown as Props<{ ficha: FichaPedida }>;
    expect(otro.props.ficha).toEqual({ folio: "TKT-2031-9999", vista: null });
  });

  it("si la base no responde muestra SinConexion sin romper", async () => {
    base.fallar = () => new BaseNoDisponible("sin red");
    const el = (await PaginaBandeja({ searchParams: sp() })) as unknown as { type: { name: string } };
    expect(el.type.name).toBe("SinConexion");
    expect(diferidas).toEqual([]);
  });

  it("los filtros de la URL descartan valores desconocidos", () => {
    expect(leerFiltrosMesa({ tab: "x", prio: "urgente", sit: "otro", cli: "1;DROP", tec: "abc", lim: "-3" })).toEqual(FILTROS_MESA);
    const f = leerFiltrosMesa({ tab: "cerrado", cli: "2", prio: "alta", lim: "80" });
    expect(aQueryMesa(f)).toBe("?tab=cerrado&cli=2&prio=alta&lim=80");
  });

  it("técnicos y clientes salen de la base", async () => {
    const t = (await PaginaTecnicos({ searchParams: sp() })) as unknown as Props<{ vista: { tarjetas: { nombre: string; carga: number }[] } }>;
    expect(t.props.vista.tarjetas.map((x) => [x.nombre, x.carga])).toEqual([["Técnico Uno", 2], ["Técnico Dos", 0]]);
    const c = (await PaginaClientes()) as unknown as Props<{ filas: { nombre: string; sinTecnico: number }[] }>;
    expect(c.props.filas.map((x) => [x.nombre, x.sinTecnico])).toEqual([["Empresa A", 1], ["Empresa B", 0]]);
  });
});

describe("transiciones de estado", () => {
  it("asigna un ticket nuevo: ASIGNADO, evento con el usuario DMC, mensaje al cliente y aviso", async () => {
    const r = await asignarAction("TKT-2031-0003", 502);
    expect(r).toMatchObject({ ok: true, aviso: "TKT-2031-0003 asignado a Técnico Dos" });
    const t = ticket("TKT-2031-0003");
    expect(t).toMatchObject({ estado: "ASIGNADO", tecnico: "Técnico Dos" });
    expect(eventos(3)).toEqual([expect.objectContaining({ tipo: "asig", titulo: "Asignado a Técnico Dos", usuario_id: DMC, usuario_cliente_id: null })]);
    const auto = m().comentarios.filter((c) => c.ticket_id === 3);
    expect(auto).toEqual([expect.objectContaining({ origen: "SOPORTE_DMC", interno: false, texto: "Asignamos a Técnico Dos. Coordinamos la visita con Contacto Prueba." })]);
    expect(avisos()).toEqual([expect.objectContaining({ cliente_id: 1, ticket_id: 3, regla: "asig" })]);
  });

  it("reasigna con evento 'est' y rechaza el mismo técnico o uno inactivo", async () => {
    expect(await asignarAction("TKT-2031-0002", 501)).toMatchObject({ ok: false, aviso: "El ticket ya estaba así." });
    expect(await asignarAction("TKT-2031-0002", 503)).toMatchObject({ ok: false, aviso: "Ese técnico no está disponible." });
    expect(eventos(2)).toEqual([]);
    expect(await asignarAction("TKT-2031-0002", 502)).toMatchObject({ ok: true, aviso: "TKT-2031-0002 reasignado a Técnico Dos" });
    expect(eventos(2)[0]).toMatchObject({ tipo: "est", titulo: "Reasignado a Técnico Dos (antes Técnico Uno)" });
    // No se reasigna un ticket resuelto.
    expect(await asignarAction("TKT-2031-0001", 502)).toMatchObject({ ok: false, recargar: true });
  });

  it("técnico en tienda, resuelto con 'Qué se hizo' y reabrir", async () => {
    expect(await llegadaAction("TKT-2031-0003")).toMatchObject({ ok: false, aviso: "El ticket cambió de estado. Revísalo de nuevo." });
    expect(await resolverAction("TKT-2031-0002", "Se cambió la antena completa.")).toMatchObject({ ok: false });
    expect(ticket("TKT-2031-0002").estado).toBe("ASIGNADO");

    expect(await llegadaAction("TKT-2031-0002")).toMatchObject({ ok: true });
    expect(ticket("TKT-2031-0002").estado).toBe("EN_TERRENO");
    expect(eventos(2).at(-1)).toMatchObject({ tipo: "visita", usuario_id: DMC });

    expect(await resolverAction("TKT-2031-0002", "  corto  ")).toMatchObject({ ok: false, error: "Cuenta qué se hizo (mínimo 10 caracteres). El cliente lo ve." });
    expect(await resolverAction("TKT-2031-0002", "x".repeat(601))).toMatchObject({ ok: false });
    expect(await resolverAction("TKT-2031-0002", "Se cambió la antena. clave: 4455 del panel")).toMatchObject({ ok: true });
    const t = ticket("TKT-2031-0002");
    expect(t.estado).toBe("RESUELTO");
    expect(t.solucion).not.toContain("4455");
    expect(avisos().map((a) => a.regla)).toEqual(["visita", "res"]);

    expect(await reabrirMesaAction("TKT-2031-0003")).toMatchObject({ ok: false });
    expect(await reabrirMesaAction("TKT-2031-0002")).toMatchObject({ ok: true, aviso: "TKT-2031-0002 reabierto" });
    expect(ticket("TKT-2031-0002")).toMatchObject({ estado: "ASIGNADO", solucion: null, resuelto_en: null });
  });

  it("cambia la prioridad con evento y rechaza la misma o una desconocida", async () => {
    expect(await prioridadAction("TKT-2031-0002", "media")).toMatchObject({ ok: false });
    expect(await prioridadAction("TKT-2031-0002", "urgente" as "alta")).toMatchObject({ ok: false, aviso: "Prioridad desconocida." });
    expect(await prioridadAction("TKT-2031-0002", "critica")).toMatchObject({ ok: true });
    expect(ticket("TKT-2031-0002").prioridad).toBe("CRITICA");
    expect(eventos(2).at(-1)).toMatchObject({ tipo: "est", titulo: "Prioridad cambiada de Media a Crítica por Coordinadora Prueba" });
  });

  it("un folio con otro formato no llega a la base", async () => {
    expect(await asignarAction("1 OR 1=1", 501)).toMatchObject({ ok: false, aviso: "No encontramos ese ticket." });
    expect(await asignarAction("TKT-2031-0003", -1)).toMatchObject({ ok: false });
    expect(base.registro.filter((r) => r.tag.startsWith("mesa."))).toEqual([]);
  });

  it("si una escritura falla a mitad, la transacción se revierte entera", async () => {
    const original = base.registrar.bind(base);
    original({ "mesa.comentario": { ambito: "admin", fn: () => { throw new Error("falla simulada"); } } });
    expect(await asignarAction("TKT-2031-0003", 502)).toMatchObject({ ok: false });
    expect(ticket("TKT-2031-0003")).toMatchObject({ estado: "NUEVO", tecnico: null });
    expect(eventos(3)).toEqual([]);
    expect(avisos()).toEqual([]);
  });
});

describe("mensajes y notas internas", () => {
  it("la nota interna se guarda con interno = 1, no avisa y el portal del cliente nunca la ve", async () => {
    expect(await escribirAction("TKT-2031-0002", "Ojo: el cliente debe una factura", true)).toMatchObject({ ok: true, aviso: "Nota interna guardada" });
    const nota = (m().comentarios as ComentarioMesa[]).find((c) => c.texto.includes("factura"))!;
    expect(nota).toMatchObject({ interno: true, origen: "SOPORTE_DMC", autor_usuario_id: DMC, autor_cliente_id: null });
    expect(eventos(2).at(-1)).toMatchObject({ tipo: "nota" });
    expect(avisos()).toEqual([]);

    const portal = await leerDetalleTicket(alcanceDeCuenta(m(), OFICINA_A), "TKT-2031-0002");
    expect(JSON.stringify(portal)).not.toContain("factura");
    expect(JSON.stringify(portal)).not.toContain("Nota interna");
  });

  it("el mensaje al cliente lo ve el portal y avisa; las claves se ocultan", async () => {
    expect(await escribirAction("TKT-2031-0002", "Mañana pasa el técnico. contraseña: abc123", false)).toMatchObject({ ok: true, aviso: "Mensaje enviado a Empresa A" });
    const msg = m().comentarios.at(-1)!;
    expect(msg).toMatchObject({ interno: false, autor_nombre: "Coordinadora Prueba" });
    expect(msg.texto).not.toContain("abc123");
    expect(avisos()).toEqual([expect.objectContaining({ cliente_id: 1, regla: "msg" })]);
    const portal = await leerDetalleTicket(alcanceDeCuenta(m(), OFICINA_A), "TKT-2031-0002");
    expect(JSON.stringify(portal)).toContain("Mañana pasa el técnico");
  });

  it("valida el texto y el modo, y no escribe en tickets cerrados", async () => {
    expect(await escribirAction("TKT-2031-0002", " ", false)).toMatchObject({ ok: false, error: "Escribe un mensaje." });
    expect(await escribirAction("TKT-2031-0002", "Hola", "si" as unknown as boolean)).toMatchObject({ ok: false });
    ticket("TKT-2031-0001").resuelto_en = new Date(m().ahora.getTime() - 80 * H);
    expect(await escribirAction("TKT-2031-0001", "Hola de nuevo", false)).toMatchObject({ ok: false, aviso: "El ticket está cerrado." });
    expect(m().comentarios.filter((c) => c.texto.includes("Hola"))).toEqual([]);
  });
});

describe("cierre automático a las 72 h", () => {
  it("cierra en la base los resueltos vencidos, una sola vez, con evento y aviso 'cierre'", async () => {
    const t = ticket("TKT-2031-0001");
    t.resuelto_en = new Date(m().ahora.getTime() - 80 * H);
    expect(await cerrarVencidos()).toBe(1);
    expect(t.estado).toBe("CERRADO");
    expect(t.cerrado_en!.getTime()).toBe(t.resuelto_en.getTime() + 72 * H);
    expect(eventos(1)).toEqual([expect.objectContaining({ tipo: "cierre", autor: "Sistema", usuario_id: null, usuario_cliente_id: null })]);
    expect(avisos()).toEqual([expect.objectContaining({ cliente_id: 1, regla: "cierre", ticket_id: 1 })]);
    // Idempotente: la segunda pasada no encuentra nada.
    expect(await cerrarVencidos()).toBe(0);
    expect(eventos(1)).toHaveLength(1);
    expect(base.registro.filter((r) => r.tag.startsWith("mesa.cierre")).every((r) => r.admin)).toBe(true);
  });

  it("no toca los resueltos dentro de plazo; la bandeja lo programa con after()", async () => {
    await PaginaBandeja({ searchParams: sp() });
    expect(diferidas).toHaveLength(1);
    await diferidas[0]();
    expect(ticket("TKT-2031-0001").estado).toBe("RESUELTO");
    ticket("TKT-2031-0001").resuelto_en = new Date(m().ahora.getTime() - 73 * H);
    await diferidas[0]();
    expect(ticket("TKT-2031-0001").estado).toBe("CERRADO");
  });
});

describe("soporte", () => {
  beforeEach(() => {
    m().mensajes.push(
      { id: 3, sucursal_id: 101, origen: "TIENDA", autor_cliente_id: 21, autor_nombre: "Tomás Tienda", texto: "La antena suena", creado_en: new Date(m().ahora.getTime() - H), leido_en: null },
      { id: 4, sucursal_id: 101, origen: "TIENDA", autor_cliente_id: 21, autor_nombre: "Tomás Tienda", texto: "¿Vienen hoy?", creado_en: m().ahora, leido_en: null },
    );
  });

  it("lista las conversaciones con no leídos y abre una con ?tienda=", async () => {
    const el = (await PaginaSoporte({ searchParams: sp({ tienda: "101" }) })) as unknown as Props<{ items: { sucursalId: number; sinLeer: number }[]; abierta: { ultimoId: number; lineas: unknown[] } }>;
    expect(el.props.items[0]).toMatchObject({ sucursalId: 101, sinLeer: 2 });
    expect(el.props.abierta.ultimoId).toBe(4);
  });

  it("marca leído solo hasta el último mensaje mostrado", async () => {
    expect(await leerSoporteAction(101, 3)).toMatchObject({ ok: true });
    expect(m().mensajes.filter((x) => x.origen === "TIENDA").map((x) => !!x.leido_en)).toEqual([true, false]);
  });

  it("responde como DMC y da por leído lo de la tienda; no abre conversaciones nuevas", async () => {
    expect(await responderSoporteAction(101, "Sí, a las 15:00")).toMatchObject({ ok: true });
    const r = m().mensajes.at(-1) as MensajeMesa;
    expect(r).toMatchObject({ origen: "SOPORTE_DMC", autor_usuario_id: DMC, autor_nombre: "Coordinadora Prueba", sucursal_id: 101 });
    expect(m().mensajes.filter((x) => x.origen === "TIENDA").every((x) => x.leido_en)).toBe(true);
    expect(await responderSoporteAction(102, "Hola")).toMatchObject({ ok: false, aviso: "No encontramos esa conversación." });
    expect(await responderSoporteAction(101, "   ")).toMatchObject({ ok: false, error: "Escribe un mensaje." });
  });

  it("sin la tabla (sql/007) la pantalla lo dice y las acciones no fallan", async () => {
    m().hayTablaSoporte = false;
    const el = await PaginaSoporte({ searchParams: sp() });
    expect(JSON.stringify(el)).toContain("soporte_mensaje");
    expect(await responderSoporteAction(101, "Hola")).toMatchObject({ ok: false, aviso: "El chat de soporte no está disponible en la base." });
  });
});

describe("reglas y guardias", () => {
  it("toda lectura de la mesa es un único SELECT y toda escritura pasa la guardia", async () => {
    await PaginaBandeja({ searchParams: sp({ ticket: "TKT-2031-0001" }) });
    await PaginaSoporte({ searchParams: sp({ tienda: "101" }) });
    await asignarAction("TKT-2031-0003", 502);
    await escribirAction("TKT-2031-0003", "Hola", false);
    await responderSoporteAction(101, "Hola");
    ticket("TKT-2031-0001").resuelto_en = new Date(m().ahora.getTime() - 80 * H);
    await cerrarVencidos();
    const LECTURAS = /^mesa\.(ahora|tickets|tecnicos|clientes|ticket\.|soporte\.(sinleer|conversaciones|mensajes)|cierre\.pendientes)/;
    const mesa = base.registro.filter((r) => r.tag.startsWith("mesa."));
    for (const r of mesa) {
      if (LECTURAS.test(r.tag)) expect(() => exigirSoloLectura(r.texto), r.tag).not.toThrow();
      else expect(() => exigirEscrituraAcotada(r.texto), r.tag).not.toThrow();
    }
    expect(new Set(mesa.map((r) => r.tag)).size).toBeGreaterThan(15);
  });

  it("validaciones puras", () => {
    expect(validarSolucion("123456789")).toMatchObject({ ok: false });
    expect(validarSolucion("1234567890")).toEqual({ ok: true, txt: "1234567890" });
    expect(validarMensaje("a")).toMatchObject({ ok: false });
    expect(firmaDmc("persona@dmc.cl")).toBe("Coordinación DMC");
    expect(firmaDmc("Harold")).toBe("Harold");
  });
});
