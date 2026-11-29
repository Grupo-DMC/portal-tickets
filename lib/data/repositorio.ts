import type {
  Cotizacion, Credencial, CredencialLocal, Despacho, Estado, Estadisticas, NuevoTicket, Notificacion,
  TicketRow, Tienda, TrabajoPlanificado, Usuario, UsuarioCuenta, UsuarioPortal, Visita,
} from "@/lib/types";
import type { FuenteDatos } from "@/lib/env";

// Puerto de acceso a datos del portal.
//
// La UI y las Server Actions hablan SOLO con esta interfaz (a través de
// lib/repo.ts). Hay dos adaptadores y se elige con DATA_SOURCE:
//
//   mock  lib/data/mock  datos de demostración en memoria
//   db    lib/data/db    SQL Server, SOLO LECTURA
//
// Cambiar de uno a otro no toca ninguna pantalla.

/** Lo que el adaptador `db` lanza cuando se intenta escribir. */
export class SoloLecturaError extends Error {
  constructor(operacion: string) {
    super(`El portal está en modo solo lectura: no se puede ${operacion}.`);
    this.name = "SoloLecturaError";
  }
}

/**
 * Lo que el adaptador `db` lanza cuando el dato aún no tiene tabla en la base
 * (tickets, cotizaciones, despachos, equipos, credenciales). Ver docs/DATOS_PENDIENTES.md.
 */
export class DatoPendienteError extends Error {
  constructor(readonly dato: string) {
    super(`"${dato}" todavía no está conectado a la base de datos. Ver docs/DATOS_PENDIENTES.md.`);
    this.name = "DatoPendienteError";
  }
}

export interface Repositorio {
  readonly fuente: FuenteDatos;

  // Lecturas
  tiendas(): Promise<Tienda[]>;
  tecnicos(): Promise<string[]>;
  tickets(): Promise<TicketRow[]>;
  usuariosCuenta(): Promise<UsuarioCuenta[]>;
  notificaciones(): Promise<Notificacion[]>;
  estadisticas(): Promise<Estadisticas>;
  visitas(): Promise<Visita[]>;
  trabajosPlanificados(): Promise<TrabajoPlanificado[]>;
  cotizaciones(): Promise<Cotizacion[]>;
  despachos(): Promise<Despacho[]>;
  credencialesLocales(): Promise<CredencialLocal[]>;

  // Cuentas
  /** Todas las cuentas, para el panel de administración. Sin contraseñas. */
  usuariosPortal(): Promise<UsuarioPortal[]>;
  usuarioPorId(id: number): Promise<{ usuario: Usuario; sesionVersion: number } | null>;
  credencialPorCorreo(correo: string): Promise<Credencial | null>;

  // Escrituras. El adaptador `db` las rechaza con SoloLecturaError.
  agregarComentario(id: string, autor: string, texto: string, adj: string[]): Promise<boolean>;
  cambiarEstado(id: string, estado: Estado, autor: string): Promise<boolean>;
  valorarTicket(id: string, n: number): Promise<boolean>;
  crearTicket(datos: NuevoTicket, autor: string): Promise<string>;
}
