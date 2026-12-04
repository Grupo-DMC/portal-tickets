// Reglas de la campanita, como el prototipo (NT_RULES, ntVisible, ntAviso, ntWhen).
// Sin dependencias de servidor: las usan el navegador, el servidor y las pruebas.

import type { ReglaAviso } from "./servidor/avisos-escritura";
import { MES, diasEntre, hm } from "./formato";

export type { ReglaAviso };

export const VALORES = ["avisar", "mostrar", "ocultar"] as const;
export type ValorRegla = (typeof VALORES)[number];

/** «Qué quiero ver»: grupos, textos y lo recomendado de cada regla. */
export const GRUPOS_DE_REGLAS: { g: string; items: [ReglaAviso, string, ValorRegla][] }[] = [
  {
    g: "Lo que hace DMC en tus tickets",
    items: [
      ["asig", "Asigna un técnico", "avisar"],
      ["visita", "El técnico llega a la tienda", "mostrar"],
      ["msg", "Te escribe un mensaje", "avisar"],
      ["res", "Marca un ticket como resuelto", "avisar"],
    ],
  },
  {
    g: "Plazos",
    items: [
      ["riesgo", "Un ticket está por vencer (quedan menos de 12 h)", "avisar"],
      ["sla", "Un ticket vence el plazo de 48 h", "avisar"],
      ["cierre", "Un ticket se cierra solo a las 72 h", "mostrar"],
    ],
  },
  { g: "Tus tiendas", items: [["local", "Una tienda reporta desde el portal del local", "avisar"]] },
];

export const REGLAS: ReglaAviso[] = GRUPOS_DE_REGLAS.flatMap((g) => g.items.map(([k]) => k));

/**
 * Lo que se guarda en la base por cuenta (tickets.notificacion_preferencia).
 * «Avisos del navegador en este equipo» no está aquí: es de cada equipo.
 */
export type Preferencias = { propios: boolean; sonido: boolean; reglas: Record<ReglaAviso, ValorRegla> };

export const recomendadas = (): Preferencias => ({
  propios: true,
  sonido: false,
  reglas: Object.fromEntries(GRUPOS_DE_REGLAS.flatMap((g) => g.items.map(([k, , v]) => [k, v]))) as Record<ReglaAviso, ValorRegla>,
});

export const esValor = (v: unknown): v is ValorRegla => (VALORES as readonly unknown[]).includes(v);
export const esRegla = (v: unknown): v is ReglaAviso => (REGLAS as readonly unknown[]).includes(v);

/** Valida lo que llega del navegador: o es una preferencia completa y bien formada, o nada. */
export function validarPreferencias(x: unknown): Preferencias | null {
  if (typeof x !== "object" || x === null) return null;
  const { propios, sonido, reglas } = x as Record<string, unknown>;
  if (typeof propios !== "boolean" || typeof sonido !== "boolean" || typeof reglas !== "object" || reglas === null) return null;
  const r = reglas as Record<string, unknown>;
  if (!REGLAS.every((k) => esValor(r[k]))) return null;
  return { propios, sonido, reglas: Object.fromEntries(REGLAS.map((k) => [k, r[k]])) as Record<ReglaAviso, ValorRegla> };
}

/** Un trozo de texto; `b` va en negrita. Nunca se arma HTML con datos de la base. */
export type Trozo = { t: string; b?: boolean };
export type ClaseAvatar = "tec" | "sys" | "seg" | "msg" | "local" | "me";

export type Aviso = {
  /** Única en la lista: "n<id>" aviso, "e<id>" o "c<id>" cambio propio. */
  clave: string;
  /** tickets.notificacion.id; null en «Mis cambios». */
  id: number | null;
  mio: boolean;
  regla: ReglaAviso | null;
  folio: string | null;
  fecha: number;
  av: string;
  clase: ClaseAvatar;
  texto: Trozo[];
  sub: string;
  cita: string;
  etiqueta: string;
  cat: string;
  leido: boolean;
};

export type VistaAvisos = {
  /** false: la base todavía no tiene las tablas de avisos. */
  disponible: boolean;
  ahora: number;
  /** De más nuevo a más antiguo. */
  lista: Aviso[];
  prefs: Preferencias;
  /** Mayor id de aviso que trae la lista (hasta dónde llega «Marcar todo como leído»). */
  hasta: number;
};

export const reglaDe = (n: Aviso, p: Preferencias): ValorRegla | null => (n.mio ? null : n.regla ? p.reglas[n.regla] : "mostrar");
export const visible = (n: Aviso, p: Preferencias) => (n.mio ? p.propios : reglaDe(n, p) !== "ocultar");
/** Los que suman al número rojo. «Mis cambios» nunca suma. */
export const esAviso = (n: Aviso, p: Preferencias) => !n.mio && reglaDe(n, p) === "avisar";
export const sinLeer = (l: Aviso[], p: Preferencias) => l.filter((n) => esAviso(n, p) && !n.leido).length;
export const contadorTxt = (n: number) => (n > 9 ? "9+" : String(n));

export type Pestana = "todo" | "avisos" | "mios";
export const pestanas = (l: Aviso[], p: Preferencias): Record<Pestana, Aviso[]> => ({
  todo: l.filter((n) => visible(n, p)),
  avisos: l.filter((n) => esAviso(n, p)),
  mios: l.filter((n) => n.mio),
});

export const grupoDia = (fecha: number, ahora: number) => {
  const n = diasEntre(fecha, ahora);
  return n <= 0 ? "Hoy" : n === 1 ? "Ayer" : "Antes";
};

export function cuando(fecha: number, ahora: number): string {
  if (ahora - fecha < 2 * 60e3) return "recién";
  const n = diasEntre(fecha, ahora);
  if (n <= 0) return `hoy ${hm(fecha)}`;
  if (n === 1) return `ayer ${hm(fecha)}`;
  const d = new Date(fecha);
  return `${d.getUTCDate()} ${MES[d.getUTCMonth()]} ${hm(fecha)}`;
}

export const textoPlano = (t: Trozo[]) => t.map((x) => x.t).join("");

/** Aplica lo que esta pantalla ya marcó, por si llega una lectura hecha antes de guardarse. */
export function conLeidos(v: VistaAvisos, ids: ReadonlySet<number>, hasta: number): VistaAvisos {
  return { ...v, lista: v.lista.map((n) => (!n.leido && n.id !== null && (ids.has(n.id) || n.id <= hasta) ? { ...n, leido: true } : n)) };
}

/** Avisos que suman al número, sin leer y posteriores al último que la pantalla conocía. */
export const recienLlegados = (v: VistaAvisos, desdeId: number) =>
  v.lista.filter((n) => esAviso(n, v.prefs) && !n.leido && n.id !== null && n.id > desdeId);
