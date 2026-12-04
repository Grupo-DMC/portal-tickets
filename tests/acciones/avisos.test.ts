import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// La campanita del portal del cliente, con la base simulada y los dos clientes ficticios
// A (tiendas 101 y 102) y B (tienda 201). La sesión la fija cada prueba.
let cuentaId = 11;
let mundoSesion: Mundo;

const sesionDe = (id: number) => {
  const c = mundoSesion.cuentas.find((x) => x.id === id)!;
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
  return {
    ...real,
    getSesion: vi.fn(async () => (cuentaId ? sesionDe(cuentaId) : null)),
    exigirCliente: vi.fn(async () => {
      if (!cuentaId) throw new Error("NEXT_REDIRECT:/login");
      const s = sesionDe(cuentaId);
      if (s.usuario.roles.includes("CLIENTE_TIENDA")) throw new Error("NEXT_REDIRECT:/local");
      return { ...s, clienteId: s.usuario.clienteId };
    }),
  };
});

import { guardarPreferenciasAvisosAction, marcarAvisoLeidoAction, marcarTodoLeidoAction } from "@/app/actions/avisos";
import { POST } from "@/app/api/avisos/route";
import { fijarEjecutor } from "@/lib/db/ejecutor";
import {
  conLeidos, cuando, esAviso, grupoDia, pestanas, recienLlegados, recomendadas, sinLeer, textoPlano, validarPreferencias, type VistaAvisos,
} from "@/lib/dmc/avisos";
import { trozos } from "@/lib/dmc/avisos-armar";
import { generarPlazos, leerVistaAvisos, ponerAlDia } from "@/lib/dmc/servidor/avisos";
import { olvidarObjetos } from "@/lib/dmc/servidor/objetos";
import { aviso, conAvisos, mundoDe } from "../dobles/avisos";
import { BaseFalsa, alcanceDeCuenta, crearMundo, type Mundo } from "../dobles/base-falsa";

const OFICINA_A = 11;
const ZONA_SUR_A = 41; // ve solo la tienda 102
const TIENDA_A = 21;
const OFICINA_B = 31;
const H = 3600e3;
let base: BaseFalsa;

beforeEach(() => {
  const m = crearMundo();
  m.cuentas.push({ ...m.cuentas[0], id: ZONA_SUR_A, email: "sur.a@a.test", nombre: "Sandra Sur", perfil: "CLIENTE_OPERACIONES", sucursales: [102] });
  base = conAvisos(new BaseFalsa(m));
  mundoSesion = base.mundo;
  cuentaId = OFICINA_A;
  fijarEjecutor(base);
  olvidarObjetos();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => fijarEjecutor(null));

const alcance = (id: number) => alcanceDeCuenta(base.mundo, id);
const vista = (id: number) => leerVistaAvisos(alcance(id));
const textos = (v: VistaAvisos) => v.lista.filter((n) => !n.mio).map((n) => textoPlano(n.texto)).sort();
const hace = (h: number) => new Date(base.mundo.ahora.getTime() - h * H);
const escrituras = () => base.registro.filter((r) => /\b(INSERT|UPDATE)\b/.test(r.texto));

function sembrar() {
  const todos = aviso(base, { cliente_id: 1, ticket_id: 2, regla: "asig", texto: "Coordinación DMC asignó a Técnico Uno en TKT-2031-0002" });
  const sur = aviso(base, { cliente_id: 1, ticket_id: 3, regla: "res", texto: "Técnico Uno resolvió TKT-2031-0003" });
  const soloOficina = aviso(base, { cliente_id: 1, usuario_cliente_id: OFICINA_A, texto: "Aviso solo para la oficina" });
  const soloSur = aviso(base, { cliente_id: 1, usuario_cliente_id: ZONA_SUR_A, texto: "Aviso solo para el sur" });
  const deB = aviso(base, { cliente_id: 2, ticket_id: 4, regla: "msg", texto: "Secreto de B en TKT-2031-0004" });
  return { todos, sur, soloOficina, soloSur, deB };
}

describe("alcance de los avisos", () => {
  it("cada cuenta ve solo los de su cliente, los suyos y los de sus tiendas", async () => {
    sembrar();
    expect(textos(await vista(OFICINA_A))).toEqual([
      "Aviso solo para la oficina", "Coordinación DMC asignó a Técnico Uno en TKT-2031-0002", "Técnico Uno resolvió TKT-2031-0003",
    ]);
    expect(textos(await vista(ZONA_SUR_A))).toEqual(["Aviso solo para el sur", "Técnico Uno resolvió TKT-2031-0003"]);
    expect(textos(await vista(OFICINA_B))).toEqual(["Secreto de B en TKT-2031-0004"]);
  });

  it("ninguna lectura se hace como mesa de ayuda y todas llevan el cliente de la sesión", async () => {
    sembrar();
    await ponerAlDia(alcance(ZONA_SUR_A));
    const mias = base.registro.filter((r) => r.tag.startsWith("avisos."));
    expect(mias.length).toBeGreaterThan(3);
    expect(mias.every((r) => !r.admin && r.params.cliente === 1 && r.params.cuenta === ZONA_SUR_A)).toBe(true);
    // Todas, salvo la de preferencias (no toca tiendas), se acotan a las tiendas de la cuenta.
    expect(mias.filter((r) => r.tag !== "avisos.prefs" && !r.texto.includes("@sucursales")).map((r) => r.tag)).toEqual([]);
  });

  it("nunca sale una nota interna, y las claves escritas van ocultas", async () => {
    const c = base.mundo.comentarios[0];
    base.mundo.comentarios.push({ ...c, id: 90, ticket_id: 2, texto: "NOTA INTERNA secreta", interno: true, creado_en: hace(1) });
    base.mundo.comentarios.push({ ...c, id: 91, ticket_id: 2, texto: "La clave: 4471 es del tablero", creado_en: hace(1) });
    aviso(base, { cliente_id: 1, ticket_id: 2, regla: "msg", texto: "Mesa DMC te escribió en TKT-2031-0002", creado_en: hace(1) });
    const v = await vista(OFICINA_A);
    const n = v.lista.find((x) => x.regla === "msg")!;
    expect(n.cita).toBe("La clave: •••• es del tablero");
    expect(n).toMatchObject({ av: "DMC", clase: "msg", etiqueta: "Mensaje", folio: "TKT-2031-0002", sub: "A Centro" });
    expect(n.texto.filter((x) => x.b).map((x) => x.t)).toEqual(["Mesa DMC", "TKT-2031-0002"]);
    expect(JSON.stringify(v)).not.toMatch(/NOTA INTERNA|4471|Secreto de B|Mensaje privado de B/);
  });
});

describe("Mis cambios y lo que hizo la propia cuenta", () => {
  const reportoLaOficina = () => {
    base.mundo.eventos.push({ id: 1, ticket_id: 2, tipo: "crea", titulo: "Solicitud ingresada", creado_en: hace(2), autor: "Ana Oficina", usuario_cliente_id: OFICINA_A });
    aviso(base, { cliente_id: 1, ticket_id: 2, regla: "local", texto: "Ana Oficina reportó TKT-2031-0002", creado_en: hace(2) });
  };

  it("a quien lo hizo no se le avisa: queda en Mis cambios; a las demás cuentas sí", async () => {
    reportoLaOficina();
    const propia = await vista(OFICINA_A);
    expect(textos(propia)).toEqual([]);
    expect(propia.lista.map((n) => [textoPlano(n.texto), n.etiqueta, n.mio, n.leido])).toEqual([["Tú ingresaste TKT-2031-0002", "Ticket nuevo", true, true]]);
    expect(sinLeer(propia.lista, propia.prefs)).toBe(0);

    base.mundo.cuentas.find((c) => c.id === ZONA_SUR_A)!.sucursales = [101];
    const otra = await vista(ZONA_SUR_A);
    expect(textos(otra)).toEqual(["Ana Oficina reportó TKT-2031-0002"]);
    expect(otra.lista.some((n) => n.mio)).toBe(false);
  });

  it("reabrir se muestra una sola vez, con el motivo", async () => {
    base.mundo.eventos.push({ id: 1, ticket_id: 1, tipo: "est", titulo: "Reabierto por Ana Oficina", creado_en: hace(1), autor: "Ana Oficina", usuario_cliente_id: OFICINA_A });
    base.mundo.comentarios.push({ id: 90, ticket_id: 1, origen: "CLIENTE", autor_nombre: "Ana Oficina", texto: "Sigue sonando sola", creado_en: hace(1), interno: false, autor_cliente_id: OFICINA_A, perfil: "CLIENTE_ADMIN" });
    const v = await vista(OFICINA_A);
    expect(v.lista.map((n) => [textoPlano(n.texto), n.etiqueta, n.cita])).toEqual([["Tú reabriste TKT-2031-0001", "Reapertura", "Sigue sonando sola"]]);
  });

  it("con «propios» apagado salen de Todo pero siguen en Mis cambios", async () => {
    reportoLaOficina();
    const v = await vista(OFICINA_A);
    const p = { ...v.prefs, propios: false };
    expect(pestanas(v.lista, p)).toMatchObject({ todo: [], avisos: [] });
    expect(pestanas(v.lista, p).mios).toHaveLength(1);
  });
});

describe("reglas de «Qué quiero ver»", () => {
  it("solo «avisar» suma al número; «ocultar» saca de la lista", async () => {
    sembrar();
    aviso(base, { cliente_id: 1, ticket_id: 2, regla: "visita", texto: "Técnico Uno llegó por TKT-2031-0002" });
    const v = await vista(OFICINA_A);
    // asig y res avisan; visita y el aviso sin regla solo se muestran.
    expect(sinLeer(v.lista, v.prefs)).toBe(2);
    expect(pestanas(v.lista, v.prefs).todo).toHaveLength(4);
    const p = { ...v.prefs, reglas: { ...v.prefs.reglas, asig: "ocultar" as const, visita: "avisar" as const } };
    expect(sinLeer(v.lista, p)).toBe(2);
    expect(pestanas(v.lista, p).todo).toHaveLength(3);
    expect(recienLlegados(v, v.hasta - 1).every((n) => esAviso(n, v.prefs))).toBe(true);
  });

  it("lo que no está bien formado no se acepta", () => {
    expect(validarPreferencias(recomendadas())).toEqual(recomendadas());
    expect(validarPreferencias({ ...recomendadas(), propios: "si" })).toBeNull();
    expect(validarPreferencias({ ...recomendadas(), reglas: { ...recomendadas().reglas, sla: "borrar" } })).toBeNull();
    expect(validarPreferencias({ ...recomendadas(), reglas: {} })).toBeNull();
    expect(validarPreferencias(null)).toBeNull();
  });

  it("fechas y negritas como el prototipo", () => {
    const ahora = Date.UTC(2031, 2, 14, 10, 0);
    expect(cuando(ahora - 60e3, ahora)).toBe("recién");
    expect(cuando(ahora - H, ahora)).toBe("hoy 09:00");
    expect(cuando(ahora - 20 * H, ahora)).toBe("ayer 14:00");
    expect(cuando(ahora - 72 * H, ahora)).toBe("11 mar 10:00");
    expect([grupoDia(ahora, ahora), grupoDia(ahora - 20 * H, ahora), grupoDia(ahora - 72 * H, ahora)]).toEqual(["Hoy", "Ayer", "Antes"]);
    expect(trozos("El sistema: TKT-2031-0002 venció", ["El sistema"])).toEqual([
      { t: "El sistema", b: true }, { t: ": " }, { t: "TKT-2031-0002", b: true }, { t: " venció" },
    ]);
  });
});

describe("leídos y preferencias: solo sobre la propia cuenta", () => {
  it("marcar uno afecta solo a esta cuenta", async () => {
    const s = sembrar();
    await expect(marcarAvisoLeidoAction(s.todos.id)).resolves.toMatchObject({ ok: true });
    await marcarAvisoLeidoAction(s.todos.id);
    expect(mundoDe(base).leidas).toEqual([{ cuenta: OFICINA_A, aviso: s.todos.id }]);
    expect((await vista(OFICINA_A)).lista.find((n) => n.id === s.todos.id)!.leido).toBe(true);
    base.mundo.cuentas.find((c) => c.id === ZONA_SUR_A)!.sucursales = [101, 102];
    expect((await vista(ZONA_SUR_A)).lista.find((n) => n.id === s.todos.id)!.leido).toBe(false);
  });

  it("no se puede marcar un aviso de otro cliente, de otra cuenta ni de una tienda que no ve", async () => {
    const s = sembrar();
    for (const ajeno of [s.deB.id, s.soloSur.id]) await marcarAvisoLeidoAction(ajeno);
    cuentaId = ZONA_SUR_A;
    for (const ajeno of [s.todos.id, s.soloOficina.id, s.deB.id]) await marcarAvisoLeidoAction(ajeno);
    expect(mundoDe(base).leidas).toEqual([]);
  });

  it("marcar todo llega hasta el último aviso propio y nunca retrocede", async () => {
    const s = sembrar();
    await marcarTodoLeidoAction(999_999);
    expect(mundoDe(base).lecturas).toEqual({ [OFICINA_A]: s.soloOficina.id });
    await marcarTodoLeidoAction(s.todos.id);
    expect(mundoDe(base).lecturas[OFICINA_A]).toBe(s.soloOficina.id);
    const v = await vista(OFICINA_A);
    expect(sinLeer(v.lista, v.prefs)).toBe(0);
    const b = await vista(OFICINA_B);
    expect(sinLeer(b.lista, b.prefs)).toBe(1);
  });

  it("una lectura atrasada no devuelve a «nuevo» lo ya marcado", async () => {
    const s = sembrar();
    const v = await vista(OFICINA_A);
    expect(conLeidos(v, new Set([s.todos.id]), 0).lista.find((n) => n.id === s.todos.id)!.leido).toBe(true);
    expect(conLeidos(v, new Set(), v.hasta).lista.every((n) => n.leido)).toBe(true);
  });

  it("guarda las preferencias de la cuenta de la sesión y las vuelve a leer", async () => {
    const p = { ...recomendadas(), propios: false, sonido: true, reglas: { ...recomendadas().reglas, local: "ocultar" as const } };
    await expect(guardarPreferenciasAvisosAction({ ...p, cuentaId: OFICINA_B })).resolves.toEqual({ ok: true, aviso: "Preferencias guardadas" });
    expect(Object.keys(mundoDe(base).preferencias)).toEqual([String(OFICINA_A)]);
    expect((await vista(OFICINA_A)).prefs).toEqual(p);
    expect((await vista(OFICINA_B)).prefs).toEqual(recomendadas());
  });

  it("entradas inválidas no escriben nada", async () => {
    for (const malo of [0, -1, 1.5, Number.NaN, "1" as unknown as number]) {
      await expect(marcarAvisoLeidoAction(malo)).resolves.toMatchObject({ ok: false });
      await expect(marcarTodoLeidoAction(malo)).resolves.toMatchObject({ ok: false });
    }
    await expect(guardarPreferenciasAvisosAction({ propios: true })).resolves.toMatchObject({ ok: false });
    expect(base.registro).toEqual([]);
  });

  it("sin sesión o desde una cuenta de tienda no se escribe", async () => {
    sembrar();
    cuentaId = 0;
    await expect(marcarAvisoLeidoAction(1)).rejects.toThrow("NEXT_REDIRECT:/login");
    cuentaId = TIENDA_A;
    await expect(marcarTodoLeidoAction(1)).rejects.toThrow("NEXT_REDIRECT:/local");
    expect(escrituras()).toEqual([]);
  });
});

describe("avisos de plazo", () => {
  beforeEach(() => {
    const t = (id: number) => base.mundo.tickets.find((x) => x.id === id)!;
    t(1).creado_en = hace(60); //  ya resuelto: no vence
    t(2).creado_en = hace(40); //  por vencer
    t(3).creado_en = hace(50); //  vencido (tienda 102)
    t(4).creado_en = hace(50); //  vencido, pero de B
  });
  const plazos = () => mundoDe(base).avisos.map((n) => `${n.ticket_id}:${n.regla}`).sort();

  it("se generan una sola vez por ticket y regla, y solo de la empresa de la sesión", async () => {
    await generarPlazos(alcance(OFICINA_A));
    expect(plazos()).toEqual(["2:riesgo", "3:riesgo", "3:sla"]);
    const antes = escrituras().length;
    await generarPlazos(alcance(OFICINA_A));
    await Promise.all([generarPlazos(alcance(OFICINA_A)), generarPlazos(alcance(ZONA_SUR_A))]);
    expect(plazos()).toEqual(["2:riesgo", "3:riesgo", "3:sla"]);
    expect(escrituras()).toHaveLength(antes); // sin nada pendiente ni siquiera se abre una escritura
    expect(mundoDe(base).avisos.find((n) => n.regla === "sla")!.creado_en).toEqual(hace(2));
  });

  it("una cuenta con tiendas asignadas solo genera los de sus tiendas", async () => {
    await generarPlazos(alcance(ZONA_SUR_A));
    expect(plazos()).toEqual(["3:riesgo", "3:sla"]);
  });

  it("un plazo cruzado hace mucho ya no se avisa", async () => {
    base.mundo.tickets.find((x) => x.id === 3)!.creado_en = hace(500);
    await generarPlazos(alcance(OFICINA_A));
    expect(plazos()).toEqual(["2:riesgo"]);
  });

  it("si otra petición ganó la carrera, el duplicado no es un error", async () => {
    mundoDe(base).carrera = true;
    await expect(ponerAlDia(alcance(OFICINA_A))).resolves.toMatchObject({ disponible: true });
    expect(console.error).not.toHaveBeenCalled();
  });

  it("salen con los textos del prototipo", async () => {
    const v = await ponerAlDia(alcance(ZONA_SUR_A));
    expect(v.lista.map((n) => [textoPlano(n.texto), n.sub, n.etiqueta, n.av])).toEqual([
      ["El sistema: TKT-2031-0003 venció el plazo de 48 h", "A Sur", "Plazo vencido", "ST"],
      ["TKT-2031-0003 está por vencer: quedan 12h de plazo", "A Sur · sin técnico", "Por vencer", "ST"],
    ]);
    expect(sinLeer(v.lista, v.prefs)).toBe(2);
  });
});

describe("sin las tablas de avisos", () => {
  it("la campanita queda vacía y no se escribe ni se consulta nada de avisos", async () => {
    mundoDe(base).hayAvisos = false;
    await expect(ponerAlDia(alcance(OFICINA_A))).resolves.toMatchObject({ disponible: false, lista: [], hasta: 0 });
    await expect(marcarTodoLeidoAction(5)).resolves.toMatchObject({ ok: false });
    expect(base.registro.filter((r) => r.tag.startsWith("avisos."))).toEqual([]);
  });
});

describe("POST /api/avisos", () => {
  const pedir = (cabeceras: Record<string, string> = {}) => POST(new Request("http://portal.test/api/avisos", { method: "POST", headers: cabeceras }));

  it("entrega la campanita de la sesión, sin caché", async () => {
    sembrar();
    const r = await pedir({ origin: "http://portal.test", host: "portal.test" });
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    const d = (await r.json()) as { ok: boolean; vista: VistaAvisos };
    expect(d.ok).toBe(true);
    expect(JSON.stringify(d)).not.toContain("Secreto de B");
  });

  it("rechaza sin sesión, a una cuenta de tienda y desde otro sitio, sin tocar la base", async () => {
    cuentaId = 0;
    expect((await pedir()).status).toBe(401);
    cuentaId = TIENDA_A;
    expect((await pedir()).status).toBe(401);
    cuentaId = OFICINA_A;
    expect((await pedir({ origin: "http://otro.test", host: "portal.test" })).status).toBe(403);
    expect(base.registro).toEqual([]);
  });

  it("si la base no responde, 503 sin detalles", async () => {
    base.fallar = () => Object.assign(new Error("connection lost en servidor-secreto"), { code: "ESOCKET" });
    const r = await pedir();
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ ok: false });
  });
});
