// Doble de DMC_Core para las pruebas: un ejecutor SQL en memoria. NUNCA abre una
// conexión (tests/setup/seguridad.ts además rechaza el pool real).
//
// No interpreta SQL: reconoce cada consulta por su etiqueta `/* q:nombre */` y la
// responde desde los datos de la prueba, aplicando los MISMOS filtros que el texto
// pide (cliente de la sesión, tiendas asignadas a la cuenta, tienda elegida).
// Para que un olvido del filtro no pase inadvertido, antes de responder exige que
// el texto SQL de toda consulta con datos de un cliente lleve `cliente_id = @cliente`
// (o `c.id = @cliente`) y que reciba ese parámetro: si falta, la prueba falla.

import type { ContextoTransaccion, Ejecutor, OpcionesLectura, Parametro } from "@/lib/db/ejecutor";

export type Fecha = Date;
type Params = Record<string, unknown>;

export interface FSucursal { id: number; cliente_id: number; nombre: string; mall: string | null; region: string; activo: boolean }
export interface FEquipo { id: number; sucursal_id: number; serie: string; modelo: string; ubicacion: string; activo: boolean }
export interface FTicket {
  id: number; folio: string; sucursal_id: number; serie: string | null; tipo: string; tipos: string | null; prioridad: string; estado: string;
  descripcion: string; contacto_nombre: string | null; contacto_telefono: string | null; tecnico: string | null;
  creado_en: Fecha; actualizado_en: Fecha; asignado_en: Fecha | null; resuelto_en: Fecha | null; cerrado_en: Fecha | null;
  visita_en: Fecha | null; solucion: string | null; anterior: string | null; autor: string | null; perfil_autor: string | null;
  cerrado_por: string | null; desde: string | null; creado_por_cliente: number | null;
}
export interface FComentario {
  id: number; ticket_id: number; origen: "CLIENTE" | "SOPORTE_DMC"; autor_nombre: string; texto: string; creado_en: Fecha;
  interno: boolean; autor_cliente_id: number | null; perfil: string | null;
}
export interface FAdjunto { id: number; ticket_id: number; nombre: string; mime: string; bytes: number; almacen_clave: string | null; comentario_id: number | null }
export interface FEvento { id: number; ticket_id: number; tipo: string; titulo: string; creado_en: Fecha; autor: string; usuario_cliente_id: number | null }
export interface FVisita { folio: string; cliente_id: number; sucursal_id: number; fecha: string; hora: string | null; estado: string; motivo: string; trabajo: string; tecnico: string; ticket: string | null }
export interface FCuenta {
  id: number; cliente_id: number; email: string; password_hash: string; nombre: string; activo: boolean; sesion_version: number;
  perfil: string; cargo: string | null; telefono: string | null; sucursales: number[];
  /** portal.cuenta.usuario: con él entran las cuentas de local (sin @). */
  usuario?: string;
  /** La empresa de la cuenta está inactiva (clientes.cliente.activo = 0). */
  clienteInactivo?: boolean;
  /** Nunca entró y tiene una invitación sin usar (cuenta «invitada» de sys_clientes). */
  invitada?: boolean;
}
export interface FMensaje { id: number; sucursal_id: number; origen: "TIENDA" | "SOPORTE_DMC"; autor_cliente_id: number | null; autor_nombre: string; texto: string; creado_en: Fecha; leido_en: Fecha | null }

export interface Mundo {
  ahora: Date;
  clientes: { id: number; nombre: string; razon: string; rut: string }[];
  sucursales: FSucursal[];
  equipos: FEquipo[];
  tickets: FTicket[];
  ticketTipos: { ticket_id: number; tipo: string; orden: number }[];
  comentarios: FComentario[];
  adjuntos: FAdjunto[];
  eventos: FEvento[];
  visitas: FVisita[];
  cuentas: FCuenta[];
  usuariosDmc: { id: number; email: string; password_hash: string; nombre: string; activo: boolean; sesion_version: number; roles: string }[];
  mensajes: FMensaje[];
  /** Si la tabla de soporte (sql/007) existe. */
  hayTablaSoporte: boolean;
  /** Si la tabla de logos (sql/010) existe. */
  hayTablaLogo: boolean;
  logos: Record<number, { mime: string; contenido: Buffer }>;
  contadorFolio: number;
  /** tickets.notificacion */
  avisos?: FAviso[];
}

export interface Registro { tag: string; texto: string; params: Params; admin: boolean }
export interface FAviso { id: number; cliente_id: number; usuario_cliente_id: number | null; ticket_id: number | null; tipo: string; regla: string | null; texto: string; creado_en: Fecha }

/**
 * Consulta que una prueba agrega al doble (cada módulo trae las suyas en su propio archivo
 * de tests/dobles). `ambito`: "admin" exige que la consulta se haga como mesa de ayuda;
 * "cliente" (por defecto) exige el filtro por @cliente; "libre" no exige ninguno (solo
 * para sentencias sobre una fila que la misma operación ya verificó).
 */
export interface Manejador {
  ambito?: "admin" | "cliente" | "libre";
  fn(p: Record<string, unknown>, mundo: Mundo, texto: string): Record<string, unknown>[];
}

/** El código de rol de sys_clientes (portal.rol.codigo) que corresponde al perfil de la cuenta de prueba. */
export const rolPortalDe = (perfil: string | null): string | null =>
  perfil === "CLIENTE_ADMIN" ? "r-adm" : perfil === "CLIENTE_TIENDA" ? "r-local" : perfil ? "r-zona" : null;

export class BaseFalsa implements Ejecutor {
  registro: Registro[] = [];
  /** Hace fallar la próxima consulta (corte de conexión, etc.). */
  fallar: (() => unknown) | null = null;
  private extras = new Map<string, Manejador>();
  constructor(public mundo: Mundo) {}

  registrar(manejadores: Record<string, Manejador>): this {
    for (const [tag, m] of Object.entries(manejadores)) this.extras.set(tag, m);
    return this;
  }

  private sucursalesVisibles(texto: string, p: Params): Set<number> {
    const cliente = Number(p.cliente);
    let s = this.mundo.sucursales.filter((x) => x.cliente_id === cliente);
    // El filtro de tiendas va como lista JSON (@sucursales): las tiendas del alcance de la cuenta.
    if (texto.includes("@sucursales")) {
      const asignadas = new Set<number>(JSON.parse(String(p.sucursales)));
      s = s.filter((x) => asignadas.has(x.id));
    }
    if (/s\.id\s*=\s*@sucursal/.test(texto)) s = s.filter((x) => x.id === Number(p.sucursal));
    return new Set(s.map((x) => x.id));
  }

  private guardiaDeCliente(tag: string, texto: string, p: Params) {
    // Estas no buscan por cliente: la hora, la existencia de una tabla y las inserciones que operan sobre
    // un ticket que la misma transacción ya encontró con `escribir.bloquear` / `crear.sucursal`.
    const sinFiltro = [
      "ahora", "objeto.existe", "escribir.comentario", "escribir.evento", "escribir.confirmar", "escribir.reabrir",
      "crear.folio", "crear.tipo", "crear.adjunto", "crear.evento",
    ];
    if (sinFiltro.includes(tag)) return;
    if (!/(\bcliente_id|\bc\.id)\s*=\s*@cliente\b/.test(texto) || p.cliente === undefined) {
      throw new Error(`La consulta "${tag}" no filtra por el cliente de la sesión (@cliente).`);
    }
  }

  private async responder(texto: string, lista: Parametro[], tx: boolean, admin: boolean): Promise<Record<string, unknown>[]> {
    const p: Params = Object.fromEntries(lista.map(([n, , v]) => [n, v]));
    const tag = /\/\*\s*q:([\w.]+)\s*\*\//.exec(texto)?.[1] ?? "";
    this.registro.push({ tag, texto, params: p, admin });
    if (this.fallar) { const e = this.fallar; this.fallar = null; throw e(); }
    const m = this.mundo;

    // Cuentas (login): se reconocen por su texto, no por etiqueta.
    if (!tag) {
      // Paso 1 de las cuentas de cliente: quién es y de qué cliente.
      if (/^SELECT u\.id, u\.cliente_id FROM seguridad\.usuario_cliente u/.test(texto)) {
        const f = texto.includes("u.email = @id") ? m.cuentas.filter((c) => c.email === p.id)
          : texto.includes("pc.usuario = @id") ? m.cuentas.filter((c) => c.usuario === p.id)
          : m.cuentas.filter((c) => c.id === Number(p.id));
        return f.map((c) => ({ id: c.id, cliente_id: c.cliente_id }));
      }
      // Paso 2: rol y tiendas, ya acotado a su cliente.
      if (/FROM seguridad\.usuario_cliente u/.test(texto) && texto.includes("portal.cuenta pc")) {
        // Cuentas como las define sys_clientes (portal.cuenta + portal.rol): lib/data/db/cuentas-portal.ts.
        const f = m.cuentas.filter((c) => c.id === Number(p.id) && c.cliente_id === Number(p.cliente));
        return f.map((c) => {
          const rol = c.perfil === "CLIENTE_ADMIN" ? "r-adm" : c.perfil === "CLIENTE_TIENDA" ? "r-local" : "r-zona";
          const todas = m.sucursales.filter((x) => x.cliente_id === c.cliente_id && x.activo).map((x) => x.id).join(",") || null;
          return {
            id: c.id, cliente_id: c.cliente_id, email: c.email, nombre: c.nombre, password_hash: c.password_hash, activo: c.activo,
            sesion_version: c.sesion_version, ultimo_acceso: c.invitada ? null : "2026-11-01T10:00:00", cliente_activo: !c.clienteInactivo,
            alcance_tipo: c.perfil === "CLIENTE_ADMIN" ? "todo" : "sucursales", cargo: c.cargo, telefono: c.telefono, rol_codigo: rol,
            permisos: "dash,suc,vis,pdf,tk,cot", invitaciones: c.invitada ? 1 : 0,
            suc_todo: c.perfil === "CLIENTE_ADMIN" ? todas : null, suc_regiones: null,
            suc_asignadas: c.perfil === "CLIENTE_ADMIN" ? null : c.sucursales.join(",") || null,
          };
        });
      }
      if (/FROM seguridad\.usuario_cliente u/.test(texto)) {
        const f = texto.includes("u.email = @email") ? m.cuentas.filter((c) => c.email === p.email) : m.cuentas.filter((c) => c.id === Number(p.id));
        return f.map((c) => ({ ...c, sucursales: c.sucursales.join(",") || null }));
      }
      if (/FROM seguridad\.usuario u/.test(texto)) {
        const f = texto.includes("u.email = @email") ? m.usuariosDmc.filter((c) => c.email === p.email) : m.usuariosDmc.filter((c) => c.id === Number(p.id));
        return f.map((c) => ({ ...c, telefono: null }));
      }
      if (/SELECT 1 AS conexion/.test(texto)) return [{ conexion: 1 }];
      throw new Error(`Consulta sin etiqueta que el doble no conoce: ${texto.slice(0, 80)}`);
    }

    const extra = this.extras.get(tag);
    if (extra) {
      if (extra.ambito === "admin") {
        if (!admin) throw new Error(`La consulta "${tag}" es de la mesa de ayuda y no se hizo como admin.`);
      } else {
        if (admin) throw new Error(`La consulta "${tag}" no debe hacerse como admin.`);
        if (extra.ambito !== "libre") this.guardiaDeCliente(tag, texto, p);
      }
      return extra.fn(p, m, texto);
    }
    if (tag === "aviso.crear") {
      (m.avisos ??= []).push({
        id: m.avisos.length + 1, cliente_id: Number(p.cliente), usuario_cliente_id: p.paraCuenta == null ? null : Number(p.paraCuenta),
        ticket_id: p.ticket == null ? null : Number(p.ticket), tipo: String(p.tipo), regla: p.regla == null ? null : String(p.regla), texto: String(p.texto), creado_en: m.ahora,
      });
      return [];
    }

    this.guardiaDeCliente(tag, texto, p);
    const cliente = Number(p.cliente);
    const vis = tag === "ahora" || tag === "soporte.existe" ? new Set<number>() : this.sucursalesVisibles(texto, p);
    const folioDe = (id: number | null) => (id == null ? null : m.tickets.find((t) => t.id === id)?.folio ?? null);

    switch (tag) {
      case "ahora": return [{ ahora: m.ahora }];
      case "empresa": return m.clientes.filter((c) => c.id === cliente).map(({ nombre, razon, rut }) => ({ nombre, razon, rut }));
      case "tiendas": return m.sucursales.filter((s) => vis.has(s.id)).map((s) => ({ id: s.id, nombre: s.nombre, mall: s.mall, zona: s.region, activo: s.activo }));
      case "equipos": return m.equipos.filter((e) => vis.has(e.sucursal_id) && e.activo).map((e) => ({ sucursal_id: e.sucursal_id, serie: e.serie, modelo: e.modelo, ubicacion: e.ubicacion }));
      case "tickets": return m.tickets.filter((t) => vis.has(t.sucursal_id)).map((t) => {
        const orden = m.ticketTipos.filter((x) => x.ticket_id === t.id).sort((a, b) => a.orden - b.orden).map((x) => x.tipo).join(",");
        return { ...t, tipos: orden || t.tipos, rol_autor: rolPortalDe(t.perfil_autor) };
      });
      case "visitas": return m.visitas.filter((v) => v.cliente_id === cliente && vis.has(v.sucursal_id)).map((v) => ({ ...v }));
      case "encargados": {
        const sal: Record<string, unknown>[] = [];
        for (const c of m.cuentas.filter((x) => x.cliente_id === cliente && x.activo && x.perfil === "CLIENTE_TIENDA")) {
          for (const s of c.sucursales) if (vis.has(s)) sal.push({ sucursal_id: s, nombre: c.nombre, telefono: c.telefono });
        }
        return sal;
      }
      case "ticket.id": {
        const t = m.tickets.find((x) => x.folio === p.folio && vis.has(x.sucursal_id));
        return t ? [{ id: t.id }] : [];
      }
      case "ticket.comentarios":
        return m.comentarios.filter((c) => c.ticket_id === Number(p.ticket) && !c.interno)
          .sort((a, b) => a.creado_en.getTime() - b.creado_en.getTime() || a.id - b.id)
          .map((c) => ({ origen: c.origen, autor_nombre: c.autor_nombre, texto: c.texto, creado_en: c.creado_en, autor_id: c.autor_cliente_id, rol_autor: rolPortalDe(c.perfil) }));
      case "ticket.eventos": return m.eventos.filter((e) => e.ticket_id === Number(p.ticket) && e.tipo === "est").map((e) => ({ tipo: e.tipo, titulo: e.titulo, creado_en: e.creado_en }));
      case "ticket.adjuntos": return m.adjuntos.filter((a) => a.ticket_id === Number(p.ticket) && a.comentario_id === null).map((a) => ({ nombre: a.nombre }));

      // ── Escrituras de tickets ───────────────────────────────────────────
      case "escribir.bloquear": {
        const t = m.tickets.find((x) => x.folio === p.folio && vis.has(x.sucursal_id));
        return t ? [{ id: t.id, estado: t.estado }] : [];
      }
      case "escribir.comentario": {
        const t = m.tickets.find((x) => x.id === Number(p.ticket))!;
        m.comentarios.push({
          id: m.comentarios.length + 1, ticket_id: t.id, origen: "CLIENTE", autor_nombre: String(p.autor), texto: String(p.texto), creado_en: m.ahora,
          interno: false, autor_cliente_id: Number(p.cuenta), perfil: m.cuentas.find((c) => c.id === Number(p.cuenta))?.perfil ?? null,
        });
        return [];
      }
      case "escribir.evento":
        m.eventos.push({ id: m.eventos.length + 1, ticket_id: Number(p.ticket), tipo: String(p.tipo), titulo: String(p.titulo), creado_en: m.ahora, autor: String(p.autor), usuario_cliente_id: Number(p.cuenta) });
        return [];
      case "escribir.confirmar": { const t = m.tickets.find((x) => x.id === Number(p.id))!; if (t.estado === "RESUELTO") { t.estado = "CERRADO"; t.cerrado_en = m.ahora; } return []; }
      case "escribir.reabrir": {
        const t = m.tickets.find((x) => x.id === Number(p.id))!;
        if (t.estado === "RESUELTO") { t.estado = t.tecnico ? "ASIGNADO" : "NUEVO"; t.solucion = null; t.resuelto_en = null; t.cerrado_en = null; }
        return [];
      }

      // ── Portal de tienda ────────────────────────────────────────────────
      case "local.sucursales": return m.sucursales.filter((s) => vis.has(s.id) && s.activo).map((s) => ({ id: s.id, nombre: s.nombre }));
      case "objeto.existe": {
        const existe = p.nombre === "tickets.soporte_mensaje" ? m.hayTablaSoporte : p.nombre === "tickets.cliente_logo" ? m.hayTablaLogo : false;
        return [{ id: existe ? 12345 : null }];
      }
      case "logo.hay": return m.logos[cliente] ? [{ hay: 1 }] : [];
      case "logo.leer": { const l = m.logos[cliente]; return l ? [{ mime: l.mime, contenido: l.contenido }] : []; }
      case "soporte.mensajes":
        return m.mensajes.filter((x) => vis.has(x.sucursal_id)).sort((a, b) => a.id - b.id)
          .map((x) => ({ id: x.id, origen: x.origen, autor_nombre: x.autor_nombre, texto: x.texto, creado_en: x.creado_en, autor_id: x.autor_cliente_id, leido_en: x.leido_en }));
      case "soporte.sinleer": return [{ n: m.mensajes.filter((x) => vis.has(x.sucursal_id) && x.origen === "SOPORTE_DMC" && !x.leido_en).length }];
      case "soporte.leer":
        for (const x of m.mensajes) if (vis.has(x.sucursal_id) && x.origen === "SOPORTE_DMC" && !x.leido_en) x.leido_en = m.ahora;
        return [];
      case "soporte.enviar": {
        const ok = vis.has(Number(p.sucursal));
        if (ok) m.mensajes.push({ id: m.mensajes.length + 1, sucursal_id: Number(p.sucursal), origen: "TIENDA", autor_cliente_id: Number(p.cuenta), autor_nombre: String(p.autor), texto: String(p.texto), creado_en: m.ahora, leido_en: null });
        return [{ n: ok ? 1 : 0 }];
      }
      case "crear.sucursal": return vis.has(Number(p.sucursal)) ? [{ id: Number(p.sucursal) }] : [];
      case "crear.equipo": {
        const e = m.equipos.find((x) => x.serie === p.serie && x.sucursal_id === Number(p.sucursal) && x.activo);
        return e ? [{ id: e.id }] : [];
      }
      case "crear.anterior": {
        const t = m.tickets.find((x) => x.folio === p.anterior && x.sucursal_id === Number(p.sucursal));
        return t ? [{ id: t.id }] : [];
      }
      case "crear.folio": { m.contadorFolio += 1; return [{ folio: `TKT-${m.ahora.getUTCFullYear()}-${String(m.contadorFolio).padStart(4, "0")}` }]; }
      case "crear.ticket": {
        if (!vis.has(Number(p.sucursal))) return [{ id: null }];
        const id = Math.max(0, ...m.tickets.map((t) => t.id)) + 1;
        const cuenta = m.cuentas.find((c) => c.id === Number(p.cuenta))!;
        const equipo = p.equipo == null ? null : m.equipos.find((e) => e.id === Number(p.equipo)) ?? null;
        m.tickets.push({
          id, folio: String(p.folio), sucursal_id: Number(p.sucursal), serie: equipo?.serie ?? null, tipo: String(p.tipo), tipos: null, prioridad: String(p.prioridad),
          estado: "NUEVO", descripcion: String(p.descripcion), contacto_nombre: String(p.contacto), contacto_telefono: String(p.telefono), tecnico: null,
          creado_en: m.ahora, actualizado_en: m.ahora, asignado_en: null, resuelto_en: null, cerrado_en: null, visita_en: null, solucion: null,
          anterior: p.anteriorId == null ? null : folioDe(Number(p.anteriorId)), autor: cuenta.nombre, perfil_autor: cuenta.perfil, cerrado_por: null,
          desde: String(p.desde), creado_por_cliente: cuenta.id,
        });
        return [{ id }];
      }
      case "crear.tipo": m.ticketTipos.push({ ticket_id: Number(p.ticket), tipo: String(p.tipo), orden: Number(p.orden) }); return [];
      case "crear.adjunto":
        m.adjuntos.push({ id: m.adjuntos.length + 1, ticket_id: Number(p.ticket), nombre: String(p.nombre), mime: String(p.mime), bytes: Number(p.bytes), almacen_clave: String(p.clave), comentario_id: null });
        return [];
      case "crear.evento":
        m.eventos.push({ id: m.eventos.length + 1, ticket_id: Number(p.ticket), tipo: String(p.tipo), titulo: String(p.titulo), creado_en: m.ahora, autor: String(p.autor), usuario_cliente_id: Number(p.cuenta) });
        return [];
      default:
        void tx;
        throw new Error(`El doble no conoce la consulta "${tag}".`);
    }
  }

  async leer<T>(texto: string, params: Parametro[] = [], opciones: OpcionesLectura = {}): Promise<T[]> {
    return (await this.responder(texto, params, false, !!opciones.admin)) as T[];
  }

  async transaccion<R>(fn: (tx: ContextoTransaccion) => Promise<R>, opciones: Pick<OpcionesLectura, "admin"> = {}): Promise<R> {
    // Una transacción que falla se revierte: se restaura una copia de los datos.
    const copia = structuredClone(this.mundo);
    try {
      return await fn({ consultar: async <T>(texto: string, params: Parametro[] = []) => (await this.responder(texto, params, true, !!opciones.admin)) as T[] });
    } catch (err) {
      this.mundo = copia;
      throw err;
    }
  }
}

// ── Dos clientes ficticios, A y B ───────────────────────────────────────────

const H = 3600e3;

/**
 * Cliente A (id 1): dos tiendas (101 y 102). Cliente B (id 2): una tienda (201).
 * Ningún dato de A debe aparecer jamás para una cuenta de B, ni al revés.
 */
export function crearMundo(): Mundo {
  const ahora = new Date(Date.UTC(2031, 2, 14, 10, 0, 0));
  const hace = (h: number) => new Date(ahora.getTime() - h * H);
  const ticket = (id: number, folio: string, sucursal_id: number, o: Partial<FTicket> = {}): FTicket => ({
    id, folio, sucursal_id, serie: null, tipo: "FALSA_ALARMA", tipos: null, prioridad: "MEDIA", estado: "ASIGNADO", descripcion: `Falla de la antena ${folio}`,
    contacto_nombre: "Contacto Prueba", contacto_telefono: "912345678", tecnico: "Técnico Uno", creado_en: hace(30), actualizado_en: hace(2), asignado_en: hace(28),
    resuelto_en: null, cerrado_en: null, visita_en: null, solucion: null, anterior: null, autor: "Ana Oficina", perfil_autor: "CLIENTE_ADMIN", cerrado_por: null,
    desde: null, creado_por_cliente: 11, ...o,
  });
  const cuenta = (id: number, cliente_id: number, email: string, nombre: string, perfil: string, sucursales: number[], extra: Partial<FCuenta> = {}): FCuenta => ({
    id, cliente_id, email, password_hash: "$2b$10$hashficticiohashficticiohashficticiohashficticiohashfic", nombre, activo: true, sesion_version: 0,
    perfil, cargo: null, telefono: "911112222", sucursales, ...extra,
  });
  return {
    ahora,
    clientes: [
      { id: 1, nombre: "Empresa A", razon: "Empresa A SpA", rut: "11.111.111-1" },
      { id: 2, nombre: "Empresa B", razon: "Empresa B Ltda.", rut: "22.222.222-2" },
    ],
    sucursales: [
      { id: 101, cliente_id: 1, nombre: "A Centro", mall: "Mall A", region: "Zona Norte", activo: true },
      { id: 102, cliente_id: 1, nombre: "A Sur", mall: null, region: "Zona Sur", activo: true },
      { id: 201, cliente_id: 2, nombre: "B Única", mall: "Mall B", region: "Zona Oriente", activo: true },
    ],
    equipos: [
      { id: 1001, sucursal_id: 101, serie: "A-EQ-1", modelo: "SD-8088", ubicacion: "Entrada principal", activo: true },
      { id: 1002, sucursal_id: 101, serie: "A-EQ-2", modelo: "SD-601", ubicacion: "Caja 1", activo: true },
      { id: 1003, sucursal_id: 102, serie: "A-EQ-3", modelo: "SD-8088", ubicacion: "Entrada sur", activo: true },
      { id: 2001, sucursal_id: 201, serie: "B-EQ-1", modelo: "SD-8088", ubicacion: "Pórtico B", activo: true },
    ],
    tickets: [
      ticket(1, "TKT-2031-0001", 101, { serie: "A-EQ-1", estado: "RESUELTO", creado_en: hace(50), resuelto_en: hace(10), solucion: "Se recalibró la antena de A.", creado_por_cliente: 21, perfil_autor: "CLIENTE_TIENDA", autor: "Tienda A Centro" }),
      ticket(2, "TKT-2031-0002", 101, { estado: "ASIGNADO" }),
      ticket(3, "TKT-2031-0003", 102, { estado: "NUEVO", tecnico: null, asignado_en: null }),
      ticket(4, "TKT-2031-0004", 201, { descripcion: "Secreto de B: no debe verlo A", autor: "Beatriz B", creado_por_cliente: 31 }),
    ],
    ticketTipos: [
      { ticket_id: 1, tipo: "FALSA_ALARMA", orden: 1 },
      { ticket_id: 4, tipo: "FALSA_ALARMA", orden: 1 },
    ],
    comentarios: [
      { id: 1, ticket_id: 1, origen: "SOPORTE_DMC", autor_nombre: "Mesa DMC", texto: "Visita coordinada", creado_en: hace(20), interno: false, autor_cliente_id: null, perfil: null },
      { id: 2, ticket_id: 1, origen: "SOPORTE_DMC", autor_nombre: "Mesa DMC", texto: "NOTA INTERNA: revisar costos", creado_en: hace(19), interno: true, autor_cliente_id: null, perfil: null },
      { id: 3, ticket_id: 4, origen: "SOPORTE_DMC", autor_nombre: "Mesa DMC", texto: "Mensaje privado de B", creado_en: hace(5), interno: false, autor_cliente_id: null, perfil: null },
    ],
    adjuntos: [{ id: 1, ticket_id: 4, nombre: "foto-de-b.jpg", mime: "image/jpeg", bytes: 1000, almacen_clave: "c2/s201/x.jpg", comentario_id: null }],
    eventos: [],
    visitas: [
      { folio: "V-2031-00001", cliente_id: 1, sucursal_id: 101, fecha: "2031-03-20", hora: "10:00", estado: "PROGRAMADA", motivo: "Mantención", trabajo: "Revisión", tecnico: "Técnico Uno", ticket: null },
      { folio: "V-2031-00002", cliente_id: 2, sucursal_id: 201, fecha: "2031-03-21", hora: "11:00", estado: "PROGRAMADA", motivo: "Mantención", trabajo: "Visita de B", tecnico: "Técnico Dos", ticket: null },
    ],
    cuentas: [
      cuenta(11, 1, "admin.a@a.test", "Ana Oficina", "CLIENTE_ADMIN", []),
      cuenta(21, 1, "tienda.a@a.test", "Tomás Tienda", "CLIENTE_TIENDA", [101], { cargo: "Encargado", telefono: "987654321" }),
      cuenta(22, 1, "multi.a@a.test", "Marta Multi", "CLIENTE_TIENDA", [101, 102]),
      cuenta(31, 2, "admin.b@b.test", "Beatriz B", "CLIENTE_ADMIN", []),
      cuenta(32, 2, "tienda.b@b.test", "Bruno Tienda", "CLIENTE_TIENDA", [201]),
    ],
    usuariosDmc: [],
    mensajes: [
      { id: 1, sucursal_id: 101, origen: "SOPORTE_DMC", autor_cliente_id: null, autor_nombre: "Mesa de ayuda DMC", texto: "Hola A Centro", creado_en: hace(3), leido_en: null },
      { id: 2, sucursal_id: 201, origen: "SOPORTE_DMC", autor_cliente_id: null, autor_nombre: "Mesa de ayuda DMC", texto: "Hola B, mensaje privado", creado_en: hace(3), leido_en: null },
    ],
    hayTablaSoporte: true,
    hayTablaLogo: true,
    logos: {},
    contadorFolio: 4,
  };
}

/** Alcance de una cuenta, como lo arma la sesión. */
export const alcanceDeCuenta = (m: Mundo, id: number, sucursalId?: number) => {
  const c = m.cuentas.find((x) => x.id === id)!;
  return {
    clienteId: c.cliente_id,
    sucursales: c.perfil === "CLIENTE_ADMIN" ? null : c.sucursales,
    cuentaId: c.id,
    nombre: c.nombre,
    cargo: c.cargo ?? "",
    ...(sucursalId === undefined ? {} : { sucursalId }),
  };
};
