// Doble de las consultas de la mesa de ayuda DMC (lib/dmc/servidor/mesa*.ts) sobre la
// base falsa. Todas son de ámbito "admin": si alguna se hiciera sin { admin: true }, la
// base falsa lanza y la prueba falla. Las escrituras repiten las condiciones de estado
// del texto SQL (WHERE ... estado_codigo IN (...)), como lo haría SQL Server.

import { rolPortalDe, type BaseFalsa, type FComentario, type FEvento, type FMensaje, type FTicket, type Mundo } from "./base-falsa";

const H = 3600e3;
const CIERRE_H = 72;

export type FTecnico = { id: number; nombre: string; activo: boolean };
export type EventoMesa = FEvento & { usuario_id?: number | null };
export type ComentarioMesa = FComentario & { autor_usuario_id?: number | null };
export type MensajeMesa = FMensaje & { autor_usuario_id?: number | null };
export type MundoMesa = Mundo & { tecnicos: FTecnico[] };

export const mundoMesa = (base: BaseFalsa) => base.mundo as MundoMesa;

/** Técnicos de prueba: los dos del mundo base y uno inactivo. */
export function prepararMesa(base: BaseFalsa): BaseFalsa {
  const m = mundoMesa(base);
  m.tecnicos = [
    { id: 501, nombre: "Técnico Uno", activo: true },
    { id: 502, nombre: "Técnico Dos", activo: true },
    { id: 503, nombre: "Técnico Retirado", activo: false },
  ];
  return base.registrar(manejadores);
}

type P = Record<string, unknown>;
const clienteDe = (m: Mundo, sucursalId: number) => m.sucursales.find((s) => s.id === sucursalId)!.cliente_id;
const tecnicoId = (m: MundoMesa, nombre: string | null) => (nombre ? (m.tecnicos.find((t) => t.nombre === nombre)?.id ?? null) : null);
const porId = (m: Mundo, p: P) => m.tickets.find((t) => t.id === Number(p.id));
const vencido = (m: Mundo, t: FTicket) => t.estado === "RESUELTO" && !!t.resuelto_en && t.resuelto_en.getTime() < m.ahora.getTime() - CIERRE_H * H;

const filaTicket = (m: MundoMesa, t: FTicket) => {
  const s = m.sucursales.find((x) => x.id === t.sucursal_id)!;
  const c = m.clientes.find((x) => x.id === s.cliente_id)!;
  const eq = m.equipos.find((e) => e.serie === t.serie);
  const visitas = (m.eventos as EventoMesa[]).filter((e) => e.ticket_id === t.id && e.tipo === "visita").map((e) => e.creado_en.getTime());
  const tipos = m.ticketTipos.filter((x) => x.ticket_id === t.id).sort((a, b) => a.orden - b.orden).map((x) => x.tipo).join(",");
  return {
    id: t.id, folio: t.folio, cliente_id: c.id, cliente: c.nombre, razon: c.razon, sucursal_id: s.id, sucursal: s.nombre, mall: s.mall, zona: s.region,
    serie: t.serie, modelo: eq?.modelo ?? null, ubicacion: eq?.ubicacion ?? null, tipo: t.tipo, tipos: tipos || t.tipos, prioridad: t.prioridad,
    estado: t.estado, descripcion: t.descripcion, contacto_nombre: t.contacto_nombre, contacto_telefono: t.contacto_telefono,
    tecnico_id: tecnicoId(m, t.tecnico), tecnico: t.tecnico, creado_en: t.creado_en, actualizado_en: t.actualizado_en, asignado_en: t.asignado_en,
    resuelto_en: t.resuelto_en, cerrado_en: t.cerrado_en, visita_en: visitas.length ? new Date(Math.max(...visitas)) : t.visita_en,
    solucion: t.solucion, autor: t.autor, rol_autor: rolPortalDe(t.perfil_autor), autor_dmc: null, cerrado_por: t.cerrado_por,
  };
};

const evento = (m: Mundo, e: Omit<EventoMesa, "id">) => { m.eventos.push({ id: m.eventos.length + 1, ...e } as EventoMesa); return []; };

const manejadores: Parameters<BaseFalsa["registrar"]>[0] = {
  // ── Lecturas ──
  "mesa.ahora": { ambito: "admin", fn: (_p, m) => [{ ahora: m.ahora }] },
  "mesa.tickets": { ambito: "admin", fn: (_p, m) => m.tickets.map((t) => filaTicket(m as MundoMesa, t)) },
  "mesa.tecnicos": {
    ambito: "admin",
    fn: (_p, m) => (m as MundoMesa).tecnicos.filter((t) => t.activo || m.tickets.some((k) => k.tecnico === t.nombre)).map((t) => ({ ...t })),
  },
  "mesa.clientes": {
    ambito: "admin",
    fn: (_p, m) => m.clientes.map((c) => ({
      id: c.id, nombre: c.nombre, razon: c.razon, activo: true,
      tiendas: m.sucursales.filter((s) => s.cliente_id === c.id && s.activo).length,
      contacto: m.cuentas.find((x) => x.cliente_id === c.id && x.perfil === "CLIENTE_ADMIN" && x.activo)?.nombre ?? null,
    })),
  },
  "mesa.ticket.comentarios": {
    ambito: "admin",
    fn: (p, m) => m.comentarios.filter((c) => c.ticket_id === Number(p.ticket)).map((c) => ({
      id: c.id, origen: c.origen, autor_nombre: c.autor_nombre, texto: c.texto, interno: c.interno, creado_en: c.creado_en, rol_autor: rolPortalDe(c.perfil),
    })),
  },
  "mesa.ticket.eventos": {
    ambito: "admin",
    fn: (p, m) => m.eventos.filter((e) => e.ticket_id === Number(p.ticket) && e.tipo !== "nota").map((e) => ({ tipo: e.tipo, titulo: e.titulo, creado_en: e.creado_en })),
  },
  "mesa.ticket.adjuntos": {
    ambito: "admin",
    fn: (p, m) => m.adjuntos.filter((a) => a.ticket_id === Number(p.ticket) && a.almacen_clave).map((a) => ({ id: a.id, nombre: a.nombre, mime: a.mime, comentario_id: a.comentario_id })),
  },

  // ── Escrituras sobre tickets ──
  "mesa.bloquear": {
    ambito: "admin",
    fn: (p, m) => {
      const t = m.tickets.find((x) => x.folio === p.folio);
      if (!t) return [];
      const c = m.clientes.find((x) => x.id === clienteDe(m, t.sucursal_id))!;
      return [{
        id: t.id, folio: t.folio, estado: t.estado, prioridad: t.prioridad, tecnico_id: tecnicoId(m as MundoMesa, t.tecnico), tecnico: t.tecnico,
        resuelto_en: t.resuelto_en, contacto_nombre: t.contacto_nombre, cliente_id: c.id, cliente: c.nombre, ahora: m.ahora,
      }];
    },
  },
  "mesa.tecnico": {
    ambito: "admin",
    fn: (p, m) => (m as MundoMesa).tecnicos.filter((t) => t.id === Number(p.tecnico) && t.activo).map((t) => ({ nombre: t.nombre })),
  },
  "mesa.asignar": {
    ambito: "admin",
    fn: (p, m) => {
      const t = porId(m, p);
      const tec = (m as MundoMesa).tecnicos.find((x) => x.id === Number(p.tecnico));
      if (t && tec && ["NUEVO", "ASIGNADO", "EN_ESPERA_CLIENTE"].includes(t.estado)) {
        t.tecnico = tec.nombre;
        if (t.estado === "NUEVO") t.estado = "ASIGNADO";
        t.asignado_en ??= m.ahora;
      }
      return [];
    },
  },
  "mesa.llegada": {
    ambito: "admin",
    fn: (p, m) => {
      const t = porId(m, p);
      if (t && t.tecnico && ["NUEVO", "ASIGNADO", "EN_ESPERA_CLIENTE"].includes(t.estado)) t.estado = "EN_TERRENO";
      return [];
    },
  },
  "mesa.resolver": {
    ambito: "admin",
    fn: (p, m) => {
      const t = porId(m, p);
      if (t && t.estado === "EN_TERRENO") { t.estado = "RESUELTO"; t.solucion = String(p.solucion); t.resuelto_en ??= m.ahora; }
      return [];
    },
  },
  "mesa.reabrir": {
    ambito: "admin",
    fn: (p, m) => {
      const t = porId(m, p);
      if (t && (t.estado === "RESUELTO" || t.estado === "CERRADO")) {
        t.estado = t.tecnico ? "ASIGNADO" : "NUEVO"; t.solucion = null; t.resuelto_en = null; t.cerrado_en = null;
      }
      return [];
    },
  },
  "mesa.prioridad": { ambito: "admin", fn: (p, m) => { porId(m, p)!.prioridad = String(p.prioridad); return []; } },
  "mesa.evento": {
    ambito: "admin",
    fn: (p, m) => evento(m, {
      ticket_id: Number(p.ticket), tipo: String(p.tipo), titulo: String(p.titulo), creado_en: m.ahora, autor: String(p.autor),
      usuario_cliente_id: null, usuario_id: Number(p.usuario),
    }),
  },
  "mesa.comentario": {
    ambito: "admin",
    fn: (p, m) => {
      m.comentarios.push({
        id: Math.max(0, ...m.comentarios.map((c) => c.id)) + 1, ticket_id: Number(p.ticket), origen: "SOPORTE_DMC", autor_nombre: String(p.autor),
        texto: String(p.texto), creado_en: m.ahora, interno: Boolean(p.interno), autor_cliente_id: null, perfil: null, autor_usuario_id: Number(p.usuario),
      } as ComentarioMesa);
      return [];
    },
  },

  // ── Cierre automático ──
  "mesa.cierre.pendientes": { ambito: "admin", fn: (_p, m) => m.tickets.filter((t) => vencido(m, t)).map((t) => ({ id: t.id })) },
  "mesa.cierre.bloquear": {
    ambito: "admin",
    fn: (p, m) => { const t = porId(m, p); return t && vencido(m, t) ? [{ folio: t.folio, cliente_id: clienteDe(m, t.sucursal_id) }] : []; },
  },
  "mesa.cierre.cerrar": {
    ambito: "admin",
    fn: (p, m) => {
      const t = porId(m, p);
      if (t && t.estado === "RESUELTO") { t.estado = "CERRADO"; t.cerrado_en = new Date(t.resuelto_en!.getTime() + Number(p.horas) * H); }
      return [];
    },
  },
  "mesa.cierre.evento": {
    ambito: "admin",
    fn: (p, m) => evento(m, {
      ticket_id: Number(p.id), tipo: "cierre", titulo: String(p.titulo), creado_en: porId(m, p)!.cerrado_en!, autor: String(p.autor),
      usuario_cliente_id: null, usuario_id: null,
    }),
  },

  // ── Soporte ──
  "mesa.soporte.sinleer": { ambito: "admin", fn: (_p, m) => [{ n: m.mensajes.filter((x) => x.origen === "TIENDA" && !x.leido_en).length }] },
  "mesa.soporte.conversaciones": {
    ambito: "admin",
    fn: (_p, m) => m.sucursales.flatMap((s) => {
      const suyos = m.mensajes.filter((x) => x.sucursal_id === s.id).sort((a, b) => b.id - a.id);
      if (!suyos.length) return [];
      const u = suyos[0];
      return [{
        sucursal_id: s.id, tienda: s.nombre, cliente: m.clientes.find((c) => c.id === s.cliente_id)!.nombre,
        origen: u.origen, autor_nombre: u.autor_nombre, texto: u.texto, creado_en: u.creado_en,
        sin_leer: suyos.filter((x) => x.origen === "TIENDA" && !x.leido_en).length,
      }];
    }),
  },
  "mesa.soporte.mensajes": {
    ambito: "admin",
    fn: (p, m) => (m.mensajes as MensajeMesa[]).filter((x) => x.sucursal_id === Number(p.sucursal)).sort((a, b) => b.id - a.id)
      .map((x) => ({ id: x.id, origen: x.origen, autor_nombre: x.autor_nombre, texto: x.texto, creado_en: x.creado_en, autor_usuario_id: x.autor_usuario_id ?? null })),
  },
  "mesa.soporte.responder": {
    ambito: "admin",
    fn: (p, m) => {
      const s = Number(p.sucursal);
      if (!m.sucursales.some((x) => x.id === s) || !m.mensajes.some((x) => x.sucursal_id === s)) return [{ n: 0 }];
      m.mensajes.push({
        id: Math.max(0, ...m.mensajes.map((x) => x.id)) + 1, sucursal_id: s, origen: "SOPORTE_DMC", autor_cliente_id: null,
        autor_nombre: String(p.autor), texto: String(p.texto), creado_en: m.ahora, leido_en: null, autor_usuario_id: Number(p.usuario),
      } as MensajeMesa);
      return [{ n: 1 }];
    },
  },
  "mesa.soporte.leer": {
    ambito: "admin",
    fn: (p, m) => { for (const x of m.mensajes) if (x.sucursal_id === Number(p.sucursal) && x.origen === "TIENDA" && !x.leido_en) x.leido_en = m.ahora; return []; },
  },
  "mesa.soporte.leerhasta": {
    ambito: "admin",
    fn: (p, m) => {
      for (const x of m.mensajes) {
        if (x.sucursal_id === Number(p.sucursal) && x.id <= Number(p.hasta) && x.origen === "TIENDA" && !x.leido_en) x.leido_en = m.ahora;
      }
      return [];
    },
  },
};
