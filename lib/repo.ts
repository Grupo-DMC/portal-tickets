import "server-only";
import { abierto, dur } from "./format";
import { repo } from "./data";
import type {
  Cotizacion, CredencialLocal, Despacho, Equipo, EquipoRow, Estado, Estadisticas, NuevoTicket, Notificacion,
  Ticket, TicketRow, Tienda, TrabajoPlanificado, UsuarioCuenta, UsuarioPortal, Visita,
} from "./types";


export type { EquipoRow, TicketRow } from "./types";
export { DatoPendienteError, SoloLecturaError } from "./data";

/* Fachada de acceso a datos que usan las páginas y las acciones.
   Delega en el adaptador que elige DATA_SOURCE (mock | db); ver lib/data. Toda
   lectura es asíncrona porque el adaptador `db` consulta SQL Server. */

// ── Lecturas ────────────────────────────────────────────────────────────────

export const listarTiendas = async (): Promise<Tienda[]> => (await repo()).tiendas();
export const listarTecnicos = async (): Promise<string[]> => (await repo()).tecnicos();
export const listarTickets = async (): Promise<TicketRow[]> => (await repo()).tickets();
export const listarUsuariosPortal = async (): Promise<UsuarioPortal[]> => (await repo()).usuariosPortal();
export const usuariosCuenta = async (): Promise<UsuarioCuenta[]> => (await repo()).usuariosCuenta();
export const listarNotificaciones = async (): Promise<Notificacion[]> => (await repo()).notificaciones();
export const obtenerEstadisticas = async (): Promise<Estadisticas> => (await repo()).estadisticas();
export const listarVisitas = async (): Promise<Visita[]> => (await repo()).visitas();
export const listarTrabajosPlanificados = async (): Promise<TrabajoPlanificado[]> => (await repo()).trabajosPlanificados();
export const listarCotizaciones = async (): Promise<Cotizacion[]> => (await repo()).cotizaciones();
export const listarDespachos = async (): Promise<Despacho[]> => (await repo()).despachos();
export const listarCredencialesLocales = async (): Promise<CredencialLocal[]> => (await repo()).credencialesLocales();

export const tiendaPorId = async (id: string): Promise<Tienda | null> => (await listarTiendas()).find((t) => t.id === id) ?? null;
export const tiendaPorNombre = async (n: string): Promise<Tienda | null> => (await listarTiendas()).find((t) => t.n === n) ?? null;

export const ticketPorId = async (id: string): Promise<TicketRow | null> => (await listarTickets()).find((t) => t.id === id) ?? null;

export async function listarEquipos(): Promise<EquipoRow[]> {
  const [tiendas, tickets] = await Promise.all([listarTiendas(), listarTickets()]);
  return tiendas.flatMap((t) =>
    t.eq.map((e: Equipo) => ({ ...e, tienda: t.n, tid: t.id, com: t.com, abiertos: tickets.filter((x) => x.eq === e.s && abierto(x)).length })),
  );
}

// ── Derivados de un ticket (puros; viven en lib/ticket.ts) ───────────────────

export { comentariosDe, lineaTiempoDe } from "./ticket";

/** Antigüedad legible de un ticket ("2d 4h"). */
export const antiguedad = (t: Pick<Ticket, "hrs">) => dur(t.hrs);

// ── Escrituras (el adaptador `db` las rechaza: solo lectura) ────────────────

export const agregarComentario = async (id: string, autor: string, texto: string, adj: string[] = []) =>
  (await repo()).agregarComentario(id, autor, texto, adj);
export const cambiarEstado = async (id: string, est: Estado, autor: string) => (await repo()).cambiarEstado(id, est, autor);
export const valorarTicket = async (id: string, n: number) => (await repo()).valorarTicket(id, n);
export const crearTicket = async (d: NuevoTicket, autor: string) => (await repo()).crearTicket(d, autor);
