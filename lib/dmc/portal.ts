// Tipos de los datos que ve el portal del cliente. Sin dependencias de servidor.

import type { Equipo, Ticket, Tienda } from "./tickets";

export type Visita = {
  folio: string;
  tienda: string;
  fecha: number;
  /** "Atención de ticket", "Visita preventiva de antenas"… */
  tipo: string;
  tecnico: string;
  /** Folio del ticket que atendió, si la visita fue por uno. */
  ticket: string | null;
  /** Qué se hizo o qué se pidió. */
  res: string;
  /** Mantención (no originada en un ticket). */
  prev: boolean;
  /** Todavía no ocurre. */
  programada: boolean;
  /** Minutos en tienda, si se conocen. */
  dur: number | null;
};

export type Persona = { nombre: string; tel: string };

export type DatosCliente = {
  ahora: number;
  empresa: { nombre: string; razon: string; rut: string };
  /** Tiendas visibles para la cuenta (las inactivas quedan solo para nombrar tickets viejos). */
  tiendas: (Tienda & { activa: boolean })[];
  tiendaPrueba: Tienda;
  tickets: Ticket[];
  visitas: Visita[];
  /** Encargado de cada tienda (tickets.usuario_sucursal), por id de tienda. */
  encargados: Record<string, Persona>;
};

/** A quién y qué puede ver la sesión. */
export type Alcance = {
  clienteId: number;
  /** null = todas las tiendas del cliente (CLIENTE_ADMIN). */
  sucursales: number[] | null;
  /** Portal de tienda: la ÚNICA tienda elegida (siempre una de `sucursales`). */
  sucursalId?: number;
  /** seguridad.usuario_cliente.id */
  cuentaId: number;
  nombre: string;
  cargo: string;
};



export const equipoDe = (t: Ticket, tienda: Tienda | undefined): Equipo | null =>
  t.serie ? (tienda?.equipos.find((e) => e.serie === t.serie) ?? { serie: t.serie, modelo: "", ubic: "" }) : null;
export const eqTxt = (e: Equipo | null) => (e ? [e.modelo, e.ubic].filter(Boolean).join(" · ") || e.serie : "Equipo no informado");
/** "Mall Plaza Norte · Santiago Norte" o "Tienda de calle · Santiago Sur". */
export const lugarDe = (tn: Tienda) =>
  [tn.mall && tn.mall !== tn.nombre ? tn.mall : tn.mall ? "" : "Tienda de calle", tn.zona].filter(Boolean).join(" · ");

/** Búsquedas por id sobre los datos del cliente. */
export function contexto(d: Pick<DatosCliente, "tiendas" | "tiendaPrueba" | "ahora">) {
  const porId = new Map(d.tiendas.map((t) => [t.id, t] as const));
  const tiendaOf = (id: string): Tienda => porId.get(id) ?? (id === d.tiendaPrueba.id ? d.tiendaPrueba : { id, nombre: id, mall: null, zona: "", equipos: [] });
  return {
    ahora: d.ahora,
    tiendaOf,
    nombreTienda: (id: string) => tiendaOf(id).nombre,
    equipoTxt: (t: Ticket) => eqTxt(equipoDe(t, porId.get(t.tienda))),
  };
}
