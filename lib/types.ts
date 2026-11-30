// Tipos del dominio del portal de tickets. Sin dependencias de servidor: los usan
// tanto los adaptadores de datos (lib/data/*) como los componentes de cliente.

import type { ESTADOS, PRIORIDADES } from "@/lib/catalogos";

export type Estado = (typeof ESTADOS)[number];
export type Prioridad = (typeof PRIORIDADES)[number];

// ── Locales y equipos ───────────────────────────────────────────────────────

export type Equipo = { s: string; m: string; u: string; on: boolean; sig: string; inst: string; mant: string };

export type Tienda = {
  id: string; n: string; dir: string; com: string; cont: string; cargo: string; tel: string; hor: string;
  inc: number[]; eq: Equipo[];
};

// ── Tickets ─────────────────────────────────────────────────────────────────

export type Evento = { t: string; a: string; d: string; k: "crea" | "asig" | "nota" | "visita" | "est" | "res" | "cierre" };
export type Comentario = { a: string; r: "Cliente" | "Soporte DMC"; d: string; x: string; adj?: string[] };

export type Ticket = {
  id: string; ti: string; eq: string; tipo: string; prio: Prioridad; est: Estado; cre: string; hrs: number;
  act: string; tec: string; desc: string; adj: number; tl?: Evento[]; co?: Comentario[]; valoracion?: number;
};

/** Ticket con su tienda y su equipo ya resueltos, listo para pintar. */
export type TicketRow = Ticket & {
  tienda: Tienda; equipo: Equipo | null; modelo: string; ubic: string; antig: string; tiendaN: string;
};

export type EquipoRow = Equipo & { tienda: string; tid: string; com: string; abiertos: number };

/** Lo que llega del formulario "Nueva solicitud", ya validado. */
export type NuevoTicket = {
  tienda: Tienda; equipo: string; tipo: string; prio: Prioridad; desc: string; adj: string[]; contexto: string[]; contacto: string;
};

// ── Cuentas, roles y permisos ───────────────────────────────────────────────

/**
 * Roles que reconoce el portal. ADMIN y COORDINADOR existen en la BD
 * (seguridad.usuario_rol). Los de CLIENTE_* son PROVISIONALES: hoy no existe un
 * rol de cliente en la base (ver docs/DATOS_PENDIENTES.md) y solo los usa el
 * adaptador mock.
 */
export type RolPortal = "ADMIN" | "COORDINADOR" | "CLIENTE_ADMIN" | "CLIENTE_TIENDA" | "CLIENTE_OPERACIONES";

export type Usuario = {
  id: number;
  nombre: string;
  iniciales: string;
  cargo: string;
  /** Texto bajo el nombre en la barra superior. */
  rol: string;
  correo: string;
  tel: string;
  roles: RolPortal[];
  activo: boolean;
  /** "dmc": seguridad.usuario (personal DMC). "cliente": seguridad.usuario_cliente. */
  tipo: "dmc" | "cliente";
  /**
   * Id en su propia tabla. `id` es el que viaja en el token y, para las cuentas
   * de cliente, lleva sumada BASE_ID_CLIENTE (los ids de ambas tablas chocan).
   * Las escrituras (ticket_evento.usuario_cliente_id, etc.) usan este.
   */
  idReal: number;
  /** clientes.cliente.id de la cuenta. null para el personal DMC. */
  clienteId: number | null;
  /**
   * clientes.sucursal.id asignadas en tickets.usuario_perfil → usuario_sucursal.
   * Vacío = todas las del cliente (CLIENTE_ADMIN) o ninguna (personal DMC).
   * Para el encargado de tienda (CLIENTE_TIENDA) es su tienda.
   */
  sucursales: number[];
};

/** Lo que necesita el login: el usuario más su hash y la versión de sesión. */
export type Credencial = {
  usuario: Usuario;
  passwordHash: string;
  /** Va dentro del token; si no coincide, la sesión ya no vale. */
  sesionVersion: number;
};

/**
 * Una cuenta de seguridad.usuario vista desde el panel de administración. Nunca
 * lleva el hash de la contraseña. `roles` son los de la base, tal cual (incluye
 * los que el portal no reconoce, como TECNICO); `accesoPortal` dice si alguno
 * deja entrar al portal.
 */
export type UsuarioPortal = {
  id: number; nombre: string; correo: string; roles: string[]; accesoPortal: boolean; activo: boolean;
};

export type UsuarioCuenta = { n: string; c: string; perfil: string; acento: boolean; tiendas: string; ult: string };
export type Notificacion = { t: string; d: string; c: string };

// ── Estadísticas (dashboard y reportes) ─────────────────────────────────────

export type Estadisticas = {
  /** Marca de "actualizado a" que muestran el dashboard y el PDF. */
  actualizado: string;
  meses: string[];
  creados: number[];
  resueltos: number[];
  /** Horas promedio de resolución por semana. */
  semanas: number[];
  /** [tipo de falla, cantidad, color] */
  tiposFalla: [string, number, string][];
  /** [tienda, tickets] de mayor a menor. */
  ranking: [string, number][];
  /** Por tienda, en el orden de `ranking`. */
  cumplimiento: number[];
  tiempoPromedio: string[];
};

// ── Dominio que hoy no tiene tablas en la BD (ver docs/DATOS_PENDIENTES.md) ──

export type Visita = {
  folio: string; tiendaId: string; tienda: string; tecnico: string; estado: string;
  fecha: string; hora: string | null; motivo: string; trabajoSolicitado: string;
};
export type TrabajoPlanificado = { id: string; tiendaId: string; tienda: string; titulo: string; fecha: string; estado: string };
export type Cotizacion = { id: string; tiendaId: string; tienda: string; fecha: string; monto: number; estado: string; ticketId?: string };
export type Despacho = { id: string; tiendaId: string; tienda: string; fecha: string; estado: string; guia: string; ticketId?: string };
/** Nunca incluye el valor del secreto: solo cuál existe y para qué. */
export type CredencialLocal = { id: string; tiendaId: string; tienda: string; sistema: string; usuario: string; actualizada: string };
