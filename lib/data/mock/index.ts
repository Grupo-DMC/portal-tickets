import "server-only";
import { dur } from "@/lib/format";
import { hashearPasswordDemo } from "@/lib/password";
import { comentariosDe, lineaTiempoDe } from "@/lib/ticket";
import type { Credencial, Equipo, Estado, Estadisticas, Ticket, TicketRow, Tienda, Usuario } from "@/lib/types";
import type { Repositorio } from "../repositorio";
import { CUENTA_DEMO, CUENTA_DEMO_ADMIN } from "./cuenta";
import {
  AHORA, AHORA_ACCION, CREADOS, CUMPLIMIENTO_TIENDA, MESES, NOTIFICACIONES, RANKING, RESUELTOS, SEMANAS, TECNICOS,
  TICKETS_INICIALES, TIEMPO_PROMEDIO_TIENDA, TIENDAS, TIPOS_FALLA_CONTEO, USUARIO, USUARIOS_CUENTA,
} from "./semilla";

// Adaptador de demostración: datos en memoria, sin tocar ninguna base.
// Los tickets viven en `globalThis` para sobrevivir a la recarga en caliente.

const g = globalThis as unknown as { __tickets?: Ticket[]; __firma?: string };
const FIRMA = TICKETS_INICIALES.map((t) => `${t.id}:${t.ti}:${t.eq}`).join("|");
/* La firma descarta el caché en memoria si cambian los datos semilla (recarga en caliente en dev). */
const store = () => {
  if (g.__firma !== FIRMA) { g.__tickets = structuredClone(TICKETS_INICIALES); g.__firma = FIRMA; }
  return g.__tickets!;
};

const tiendaPorId = (id: string): Tienda => TIENDAS.find((t) => t.id === id) ?? TIENDAS[0];
function equipoPorSerie(serie: string): Equipo | null {
  for (const t of TIENDAS) { const e = t.eq.find((x) => x.s === serie); if (e) return e; }
  return null;
}

const enriquecer = (t: Ticket): TicketRow => {
  const tienda = tiendaPorId(t.ti);
  const equipo = equipoPorSerie(t.eq);
  return { ...t, tienda, tiendaN: tienda.n, equipo, modelo: equipo?.m ?? "—", ubic: equipo?.u ?? "—", antig: dur(t.hrs) };
};

const usuarioDemo: Usuario = {
  id: CUENTA_DEMO.id, nombre: USUARIO.nombre, iniciales: USUARIO.iniciales, cargo: USUARIO.cargo, rol: USUARIO.rol,
  correo: USUARIO.correo, tel: USUARIO.tel, roles: ["CLIENTE_ADMIN"], activo: true,
  tipo: "cliente", idReal: CUENTA_DEMO.id, clienteId: CUENTA_DEMO.clienteId, sucursales: [],
};

const adminDemo: Usuario = {
  id: CUENTA_DEMO_ADMIN.id, nombre: CUENTA_DEMO_ADMIN.nombre, iniciales: "AD", cargo: "Administración del portal", rol: "Administrador DMC",
  correo: CUENTA_DEMO_ADMIN.correo, tel: "", roles: ["ADMIN"], activo: true,
  tipo: "dmc", idReal: CUENTA_DEMO_ADMIN.id, clienteId: null, sucursales: [],
};

// El hash se calcula una sola vez, al primer login (bcrypt tarda unas decenas de ms).
let hashDemo: string | null = null;
let hashAdminDemo: string | null = null;

export const repoMock: Repositorio = {
  fuente: "mock",

  async tiendas() { return TIENDAS; },
  async tecnicos() { return TECNICOS; },
  async tickets() { return store().map(enriquecer); },
  async usuariosCuenta() { return USUARIOS_CUENTA; },
  async notificaciones() { return NOTIFICACIONES; },
  async estadisticas(): Promise<Estadisticas> {
    return {
      actualizado: AHORA, meses: MESES, creados: CREADOS, resueltos: RESUELTOS, semanas: SEMANAS,
      tiposFalla: TIPOS_FALLA_CONTEO, ranking: RANKING, cumplimiento: CUMPLIMIENTO_TIENDA, tiempoPromedio: TIEMPO_PROMEDIO_TIENDA,
    };
  },
  // Sin datos de demostración para estos dominios: la UI aún no los muestra.
  async visitas() { return []; },
  async trabajosPlanificados() { return []; },
  async cotizaciones() { return []; },
  async despachos() { return []; },
  async credencialesLocales() { return []; },

  async usuariosPortal() {
    return [adminDemo, usuarioDemo].map((u) => ({
      id: u.id, nombre: u.nombre, correo: u.correo, roles: [...u.roles], accesoPortal: true, activo: u.activo,
    }));
  },
  async usuarioPorId(id) {
    if (id === CUENTA_DEMO.id) return { usuario: usuarioDemo, sesionVersion: 0 };
    if (id === CUENTA_DEMO_ADMIN.id) return { usuario: adminDemo, sesionVersion: 0 };
    return null;
  },
  async credencialPorCorreo(correo): Promise<Credencial | null> {
    if (correo === CUENTA_DEMO.correo) {
      hashDemo ??= hashearPasswordDemo(CUENTA_DEMO.password);
      return { usuario: usuarioDemo, passwordHash: hashDemo, sesionVersion: 0 };
    }
    if (correo === CUENTA_DEMO_ADMIN.correo) {
      hashAdminDemo ??= hashearPasswordDemo(CUENTA_DEMO_ADMIN.password);
      return { usuario: adminDemo, passwordHash: hashAdminDemo, sesionVersion: 0 };
    }
    return null;
  },

  async agregarComentario(id, autor, texto, adj) {
    const t = store().find((x) => x.id === id);
    if (!t) return false;
    t.co = [...comentariosDe(enriquecer(t)), { a: autor, r: "Cliente", d: AHORA_ACCION, x: texto, ...(adj.length ? { adj } : {}) }];
    t.act = AHORA_ACCION;
    return true;
  },
  async cambiarEstado(id, est: Estado, autor) {
    const t = store().find((x) => x.id === id);
    if (!t) return false;
    t.tl = [...lineaTiempoDe(enriquecer(t)), { t: `Estado cambiado a ${est}`, a: autor, d: AHORA_ACCION, k: "est" }];
    t.est = est;
    t.act = AHORA_ACCION;
    return true;
  },
  async valorarTicket(id, n) {
    const t = store().find((x) => x.id === id);
    if (!t) return false;
    t.valoracion = n;
    return true;
  },
  async crearTicket(d, autor) {
    const s = store();
    const id = `TKT-2026-${String(Math.max(0, ...s.map((t) => Number(t.id.slice(-4)))) + 1).padStart(4, "0")}`;
    const quien = d.contacto || autor;
    s.unshift({
      id, ti: d.tienda.id, eq: d.equipo, tipo: d.tipo, prio: d.prio, est: "Nuevo", cre: AHORA_ACCION, hrs: 0, act: AHORA_ACCION,
      tec: "Por asignar", desc: d.desc, adj: d.adj.length,
      tl: [{ t: "Solicitud ingresada", a: `${quien} · ${d.tienda.n}`, d: AHORA_ACCION, k: "crea" }],
      co: [{ a: quien, r: "Cliente", d: AHORA_ACCION, x: d.desc + (d.contexto.length ? `\n\nContexto: ${d.contexto.join(" · ")}` : ""), adj: d.adj }],
    });
    return id;
  },
};
