import "server-only";
import { log } from "@/lib/log";
import type { Estadisticas } from "@/lib/types";
import { SoloLecturaError, type Repositorio } from "../repositorio";
import { leerTecnicos, leerTiendas, leerVisitas } from "./tiendas";
import { leerCredencialPorCorreo, leerUsuarioPorId, leerUsuariosPortal } from "./usuarios";

// Adaptador de SQL Server, SOLO LECTURA.
//
// Lo que ya tiene tabla en la base (confirmado contra el esquema de
// sys_tecnicos): tiendas, contactos, técnicos, visitas y cuentas. Lo que NO la
// tiene —tickets, equipos instalados, cotizaciones, despachos, credenciales de
// locales, trabajos planificados— devuelve vacío y deja una advertencia en el
// log, en vez de inventar nombres de tabla. Ver docs/DATOS_PENDIENTES.md.

const avisados = new Set<string>();
function pendiente(dominio: string): void {
  if (avisados.has(dominio)) return;
  avisados.add(dominio);
  log.warn("dato pendiente", { dominio, detalle: "sin tabla confirmada en la base; ver docs/DATOS_PENDIENTES.md" });
}

const sinEstadisticas = (): Estadisticas => ({
  actualizado: new Date().toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" }),
  meses: [], creados: [], resueltos: [], semanas: [], tiposFalla: [], ranking: [], cumplimiento: [], tiempoPromedio: [],
});

export const repoDb: Repositorio = {
  fuente: "db",

  tiendas: leerTiendas,
  tecnicos: leerTecnicos,
  visitas: leerVisitas,

  async tickets() { pendiente("tickets"); return []; },
  async usuariosCuenta() { pendiente("usuarios de la cuenta"); return []; },
  async notificaciones() { return []; },
  async estadisticas() { pendiente("estadísticas"); return sinEstadisticas(); },
  async trabajosPlanificados() { pendiente("trabajos planificados"); return []; },
  async cotizaciones() { pendiente("cotizaciones"); return []; },
  async despachos() { pendiente("despachos"); return []; },
  async credencialesLocales() { pendiente("credenciales de locales"); return []; },

  usuariosPortal: leerUsuariosPortal,
  usuarioPorId: leerUsuarioPorId,
  credencialPorCorreo: leerCredencialPorCorreo,

  async agregarComentario() { throw new SoloLecturaError("comentar un ticket"); },
  async cambiarEstado() { throw new SoloLecturaError("cambiar el estado de un ticket"); },
  async valorarTicket() { throw new SoloLecturaError("valorar un ticket"); },
  async crearTicket() { throw new SoloLecturaError("crear un ticket"); },
};
