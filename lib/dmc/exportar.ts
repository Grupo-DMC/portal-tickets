// Contenido de las exportaciones (CSV), igual que exportCsv y downloadCsv del
// prototipo. Puro: el route handler solo lo envuelve en la respuesta.

import { ESTADOS, PRIOS } from "./catalogos";
import { stamp } from "./formato";
import { equipoDe, eqTxt } from "./portal";
import { edadH, estadoOf, ocultarClaves, resueltoT, slaInfo, tiposTxt, type Ticket, type Tienda } from "./tickets";

/** Celda segura: ' delante de = + - @ para que Excel no la ejecute como fórmula. */
export const celda = (v: unknown) => {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** CSV con BOM y ";" como separador (Excel en español). */
export const csv = (filas: unknown[][]) => `﻿${filas.map((r) => r.map(celda).join(";")).join("\r\n")}`;

export const CABECERA_TICKETS = [
  "N° ticket", "Estado", "Prioridad", "Tienda", "Equipo", "Serie", "Tipo de falla", "Técnico", "Creado", "Resuelto",
  "Duración (h)", "SLA", "Descripción", "Contacto en tienda",
];

export function filasTickets(lista: Ticket[], tiendaOf: (id: string) => Tienda, ahora: number): string[][] {
  return lista.map((t) => {
    const tn = tiendaOf(t.tienda);
    return [
      t.id, ESTADOS[estadoOf(t, ahora)], PRIOS[t.prio].n, tn.nombre, eqTxt(equipoDe(t, tn)), t.serie, tiposTxt(t), t.tecnico || "Sin asignar",
      stamp(t.creado), resueltoT(t, ahora) ? stamp(t.resuelto!) : "", String(Math.round(edadH(t, ahora))), slaInfo(t, ahora).txt,
      // Los textos libres salen con las claves ocultas, como en pantalla.
      ocultarClaves(t.desc), t.contacto.nombre,
    ];
  });
}

/** Nombre de archivo seguro a partir del nombre de la empresa. */
export const slug = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "cliente";
