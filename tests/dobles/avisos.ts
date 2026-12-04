// Doble de las consultas de la campanita (lib/dmc/servidor/avisos.ts) sobre la base
// falsa. Como en base-falsa, cada filtro se aplica SOLO si el texto SQL lo pide: si
// una consulta olvidara el de cuenta o el de tiendas, aquí se filtraría el dato ajeno
// y la prueba fallaría.

import { exigirEscrituraAcotada } from "@/lib/db/guardias";
import type { BaseFalsa, FAviso, FTicket, Mundo } from "./base-falsa";

const H = 3600e3;
const TABLAS = ["tickets.notificacion", "tickets.notificacion_lectura", "tickets.notificacion_preferencia", "tickets.notificacion_leida"];

export type MundoAvisos = Mundo & {
  avisos: FAviso[];
  leidas: { cuenta: number; aviso: number }[];
  lecturas: Record<number, number>;
  preferencias: Record<number, Record<string, unknown>>;
  /** false: sql/006 sin correr. */
  hayAvisos: boolean;
  /** Simula que otra petición insertó el aviso de plazo en el mismo instante. */
  carrera: boolean;
};

export const mundoDe = (base: BaseFalsa) => base.mundo as MundoAvisos;

export function aviso(base: BaseFalsa, a: Partial<FAviso> & { cliente_id: number; texto: string }): FAviso {
  const m = mundoDe(base);
  const fila: FAviso = {
    id: Math.max(0, ...m.avisos.map((x) => x.id)) + 1, usuario_cliente_id: null, ticket_id: null, tipo: "sistema", regla: null,
    creado_en: new Date(m.ahora.getTime() - H), ...a,
  };
  m.avisos.push(fila);
  return fila;
}

type P = Record<string, unknown>;

function ticketsVisibles(m: Mundo, p: P, texto: string): Map<number, FTicket> {
  const asignadas = texto.includes("@sucursales") ? new Set<number>(JSON.parse(String(p.sucursales))) : null;
  const tiendas = new Set(m.sucursales.filter((s) => s.cliente_id === Number(p.cliente) && (!asignadas || asignadas.has(s.id))).map((s) => s.id));
  return new Map(m.tickets.filter((t) => tiendas.has(t.sucursal_id)).map((t) => [t.id, t]));
}

const columnas = (m: Mundo, t: FTicket | undefined) => ({
  ticket_id: t?.id ?? null, folio: t?.folio ?? null, tienda: t ? m.sucursales.find((s) => s.id === t.sucursal_id)!.nombre : null,
  tipo: t?.tipo ?? null, tipos: null, descripcion: t?.descripcion ?? null,
});

function avisosVisibles(m: MundoAvisos, p: P, texto: string): FAviso[] {
  const tickets = ticketsVisibles(m, p, texto);
  const porCuenta = texto.includes("n.usuario_cliente_id = @cuenta");
  return m.avisos.filter((n) =>
    n.cliente_id === Number(p.cliente) &&
    (!porCuenta || n.usuario_cliente_id === null || n.usuario_cliente_id === Number(p.cuenta)) &&
    (n.ticket_id === null || tickets.has(n.ticket_id)));
}

const cuentaPropia = (m: Mundo, p: P) => m.cuentas.some((c) => c.id === Number(p.cuenta) && c.cliente_id === Number(p.cliente));

type ReglaPlazo = "riesgo" | "sla";

function sinAviso(m: MundoAvisos, p: P, texto: string, regla: ReglaPlazo): FTicket[] {
  const desde = m.ahora.getTime() - Number(p[`v_${regla}`]) * H;
  const hasta = m.ahora.getTime() - Number(p[`h_${regla}`]) * H;
  return [...ticketsVisibles(m, p, texto).values()].filter((t) => {
    if (["RESUELTO", "CERRADO"].includes(t.estado) || t.resuelto_en) return false;
    if (t.creado_en.getTime() > hasta || t.creado_en.getTime() <= desde) return false;
    return !m.avisos.some((n) => n.ticket_id === t.id && n.regla === regla);
  });
}

function crearPlazo(regla: ReglaPlazo) {
  return {
    fn(p: P, mundo: Mundo, texto: string) {
      exigirEscrituraAcotada(texto);
      const m = mundo as MundoAvisos;
      if (m.carrera) throw Object.assign(new Error("Cannot insert duplicate key row (uq_notificacion_plazo)"), { number: 2601 });
      for (const t of sinAviso(m, p, texto, regla)) {
        m.avisos.push({
          id: Math.max(0, ...m.avisos.map((x) => x.id)) + 1, cliente_id: Number(p.cliente), usuario_cliente_id: null, ticket_id: t.id,
          tipo: "sistema", regla, texto: `${p.antes}${t.folio}${p.despues}`, creado_en: new Date(t.creado_en.getTime() + Number(p[`h_${regla}`]) * H),
        });
      }
      return [];
    },
  };
}

export function conAvisos(base: BaseFalsa): BaseFalsa {
  Object.assign(base.mundo, { avisos: [], leidas: [], lecturas: {}, preferencias: {}, hayAvisos: true, carrera: false });
  return base.registrar({
    "objeto.existe": {
      ambito: "libre",
      fn(p, mundo) {
        const m = mundo as MundoAvisos;
        const nombre = String(p.nombre);
        const existe = TABLAS.includes(nombre) ? m.hayAvisos
          : nombre === "tickets.soporte_mensaje" ? m.hayTablaSoporte : nombre === "tickets.cliente_logo" ? m.hayTablaLogo : false;
        return [{ id: existe ? 1 : null }];
      },
    },
    "avisos.prefs": {
      fn(p, mundo) {
        const m = mundo as MundoAvisos;
        const f = cuentaPropia(m, p) ? m.preferencias[Number(p.cuenta)] : undefined;
        return f ? [f] : [];
      },
    },
    "avisos.lista": {
      fn(p, mundo, texto) {
        const m = mundo as MundoAvisos;
        return avisosVisibles(m, p, texto)
          .filter((n) => n.creado_en.getTime() >= m.ahora.getTime() - 30 * 24 * H)
          .sort((a, b) => b.creado_en.getTime() - a.creado_en.getTime() || b.id - a.id)
          .map((n) => {
            const t = n.ticket_id == null ? undefined : m.tickets.find((x) => x.id === n.ticket_id);
            return {
              id: n.id, regla: n.regla, texto: n.texto, creado_en: n.creado_en, ...columnas(m, t), tecnico: t?.tecnico ?? null, autor: t?.autor ?? null,
              ticket_creado: t?.creado_en ?? null, solucion: t?.solucion ?? null, resuelto_en: t?.resuelto_en ?? null,
              leida_en: m.leidas.some((l) => l.cuenta === Number(p.cuenta) && l.aviso === n.id) ? m.ahora : null,
              leido_hasta: m.lecturas[Number(p.cuenta)] ?? null,
            };
          });
      },
    },
    "avisos.propios": {
      fn(p, mundo, texto) {
        const tickets = ticketsVisibles(mundo, p, texto);
        const porCuenta = texto.includes("ev.usuario_cliente_id = @cuenta");
        return mundo.eventos
          .filter((e) => tickets.has(e.ticket_id) && ["crea", "est", "cierre"].includes(e.tipo) && (!porCuenta || e.usuario_cliente_id === Number(p.cuenta)))
          .map((e) => ({ id: e.id, tipo_evento: e.tipo, titulo: e.titulo, creado_en: e.creado_en, ...columnas(mundo, tickets.get(e.ticket_id)) }));
      },
    },
    "avisos.comentarios": {
      fn(p, mundo, texto) {
        const tickets = ticketsVisibles(mundo, p, texto);
        const publico = texto.includes("v_ticket_comentario_cliente");
        return mundo.comentarios
          .filter((c) => tickets.has(c.ticket_id) && (!publico || !c.interno))
          .map((c) => ({
            id: c.id, origen: c.origen, autor_nombre: c.autor_nombre, texto: c.texto, creado_en: c.creado_en, autor_id: c.autor_cliente_id,
            ...columnas(mundo, tickets.get(c.ticket_id)),
          }));
      },
    },
    "avisos.plazo.pendientes": {
      fn(p, mundo, texto) {
        const m = mundo as MundoAvisos;
        return (["riesgo", "sla"] as const).map((regla) => ({ regla, n: sinAviso(m, p, texto, regla).length }));
      },
    },
    "avisos.plazo.riesgo": crearPlazo("riesgo"),
    "avisos.plazo.sla": crearPlazo("sla"),
    "avisos.leer.uno": {
      fn(p, mundo, texto) {
        exigirEscrituraAcotada(texto);
        const m = mundo as MundoAvisos;
        const cuenta = Number(p.cuenta);
        const visible = avisosVisibles(m, p, texto).some((n) => n.id === Number(p.aviso));
        if (visible && !m.leidas.some((l) => l.cuenta === cuenta && l.aviso === Number(p.aviso))) m.leidas.push({ cuenta, aviso: Number(p.aviso) });
        return [];
      },
    },
    "avisos.leer.todo": {
      fn(p, mundo, texto) {
        exigirEscrituraAcotada(texto);
        const m = mundo as MundoAvisos;
        const ids = avisosVisibles(m, p, texto).map((n) => n.id).filter((id) => id <= Number(p.hasta));
        if (ids.length && cuentaPropia(m, p)) m.lecturas[Number(p.cuenta)] = Math.max(m.lecturas[Number(p.cuenta)] ?? 0, ...ids);
        return [];
      },
    },
    "avisos.prefs.guardar": {
      fn(p, mundo, texto) {
        exigirEscrituraAcotada(texto);
        const m = mundo as MundoAvisos;
        if (cuentaPropia(m, p)) {
          m.preferencias[Number(p.cuenta)] = Object.fromEntries(Object.entries(p).filter(([k]) => k.startsWith("p_")).map(([k, v]) => [k.slice(2), v]));
        }
        return [];
      },
    },
  });
}
