// De las filas de la base a lo que muestra la campanita, con los textos y colores del
// prototipo. Puro (sin consultas). Solo recibe filas ya acotadas a la cuenta.

import { iniciales } from "./catalogos";
import { tipoDeBd } from "./codigos";
import { esRegla, type Aviso, type ClaseAvatar, type ReglaAviso, type Trozo } from "./avisos";
import { esPrueba, ocultarClaves, tipoOf, type Ticket } from "./tickets";

type Id = string | number;
type Fecha = Date | string;

/** Datos del ticket que acompañan a un aviso o a un cambio propio. */
export interface FilaDeTicket {
  ticket_id: Id | null;
  folio: string | null;
  tienda: string | null;
  tipo: string | null;
  tipos: string | null;
  descripcion: string | null;
}

export interface FilaAviso extends FilaDeTicket {
  id: Id;
  regla: string | null;
  texto: string;
  creado_en: Fecha;
  tecnico: string | null;
  autor: string | null;
  ticket_creado: Fecha | null;
  solucion: string | null;
  resuelto_en: Fecha | null;
  leida_en: Fecha | null;
  leido_hasta: Id | null;
}

/** Un ticket_evento hecho por la propia cuenta. */
export interface FilaPropia extends FilaDeTicket {
  id: Id;
  tipo_evento: string;
  titulo: string;
  creado_en: Fecha;
}

/** Un comentario visible para el cliente (nunca notas internas). */
export interface FilaComentarioAviso extends FilaDeTicket {
  id: Id;
  origen: string;
  autor_nombre: string;
  texto: string;
  creado_en: Fecha;
  autor_id: Id | null;
}

/** Lo que se guarda en la misma transacción queda con la misma hora, salvo el redondeo a segundos. */
export const MISMA_ACCION_MS = 5_000;
const LARGO_CITA = 300;

const ms = (f: Fecha) => new Date(f).getTime();
const juntos = (a: Fecha, b: Fecha, margen = MISMA_ACCION_MS) => Math.abs(ms(a) - ms(b)) <= margen;
const mismoTicket = (a: FilaDeTicket, b: FilaDeTicket) => a.ticket_id != null && b.ticket_id != null && Number(a.ticket_id) === Number(b.ticket_id);

function cita(txt: string | null | undefined): string {
  const t = ocultarClaves((txt ?? "").trim());
  return t.length > LARGO_CITA ? `${t.slice(0, LARGO_CITA - 1)}…` : t;
}

const fallas = (f: FilaDeTicket): string =>
  (f.tipos || f.tipo || "")
    .split(",")
    .filter(Boolean)
    .map((c) => {
      try { return tipoOf(tipoDeBd(c)).n; } catch { return ""; }
    })
    .filter(Boolean)
    .join(", ");

const deFalla = (f: FilaDeTicket) => [f.tienda, fallas(f)].filter(Boolean).join(" · ");

/** Los tickets de prueba que llegan desde producción no generan ruido en la campanita. */
const esDePrueba = (f: FilaDeTicket) => f.folio != null && esPrueba({ test: false, desc: f.descripcion ?? "" } as Ticket, f.tienda ?? "");

/** Pone en negrita el nombre con que parte el texto y los folios (el último queda en morado, como el prototipo). */
export function trozos(texto: string, nombres: (string | null | undefined)[] = []): Trozo[] {
  const inicio = nombres.filter((n): n is string => !!n && texto.startsWith(n)).sort((a, b) => b.length - a.length)[0] ?? "";
  const salida: Trozo[] = inicio ? [{ t: inicio, b: true }] : [];
  texto.slice(inicio.length).split(/(TKT-\d{4}-\d{4})/).forEach((t, i) => {
    if (t) salida.push(i % 2 ? { t, b: true } : { t });
  });
  return salida;
}

type Estilo = { clase: ClaseAvatar; etiqueta: string; cat: string; av: (nombres: { tecnico: string; quien: string }) => string };
const ESTILOS: Record<ReglaAviso, Estilo> = {
  asig: { clase: "seg", etiqueta: "Seguimiento", cat: "seg", av: () => "DMC" },
  visita: { clase: "tec", etiqueta: "Terreno", cat: "terreno", av: (n) => iniciales(n.tecnico || "DMC") },
  msg: { clase: "msg", etiqueta: "Mensaje", cat: "msg", av: () => "DMC" },
  res: { clase: "tec", etiqueta: "Resuelto", cat: "ok", av: (n) => iniciales(n.tecnico || "DMC") },
  riesgo: { clase: "sys", etiqueta: "Por vencer", cat: "warn", av: () => "ST" },
  sla: { clase: "sys", etiqueta: "Plazo vencido", cat: "bad", av: () => "ST" },
  cierre: { clase: "sys", etiqueta: "Cierre", cat: "def", av: () => "ST" },
  local: { clase: "local", etiqueta: "Tienda", cat: "tienda", av: (n) => iniciales(n.quien || "Tienda") },
};
const SISTEMA: Estilo = { clase: "sys", etiqueta: "Aviso", cat: "def", av: () => "ST" };
/** La mesa avisa una reapertura con la regla «resuelto»: no puede decir «Resuelto». */
const REAPERTURA: Estilo = { clase: "seg", etiqueta: "Reapertura", cat: "warn", av: () => "DMC" };
/** «Nombre reportó / escribió / confirmó / reabrió…»: así escribe sus avisos el portal de tienda. */
const AUTOR_DE_TIENDA = /^(.{1,80}?) (?:reportó|escribió|confirmó|reabrió) /;

function deAviso(f: FilaAviso, comentarios: FilaComentarioAviso[]): Aviso {
  const regla = esRegla(f.regla) ? f.regla : null;
  const texto = ocultarClaves(f.texto);
  const e = !regla ? SISTEMA : regla === "res" && / reabrió /.test(texto) ? REAPERTURA : ESTILOS[regla];
  // El comentario que originó el aviso: se guardó en la misma transacción.
  const com = regla === "msg" || regla === "local"
    ? comentarios.find((c) => mismoTicket(c, f) && juntos(c.creado_en, f.creado_en) && (regla === "msg") === (c.origen !== "CLIENTE"))
    : undefined;
  const esAlta = regla === "local" && !com && f.ticket_creado != null && juntos(f.ticket_creado, f.creado_en);
  const solucion = regla === "res" && f.resuelto_en != null && juntos(f.resuelto_en, f.creado_en, 120_000) ? f.solucion : null;
  const deTienda = regla === "local" ? AUTOR_DE_TIENDA.exec(texto)?.[1] : undefined;
  const quien = com?.autor_nombre ?? deTienda ?? f.autor ?? "";
  const partes = trozos(texto, ["El sistema", "Coordinación DMC", "DMC", com?.autor_nombre, deTienda, f.tecnico]);

  const detalle: string[] = [];
  if (f.folio && !texto.includes(f.folio)) detalle.push(f.folio);
  if (f.tienda) detalle.push(f.tienda);
  if (esAlta && fallas(f)) detalle.push(fallas(f));
  if (regla === "riesgo") detalle.push(f.tecnico || "sin técnico");
  if (regla === "sla" && f.tecnico) detalle.push(f.tecnico);

  return {
    clave: `n${f.id}`,
    id: Number(f.id),
    mio: false,
    regla,
    folio: f.folio,
    fecha: ms(f.creado_en),
    av: e.av({ tecnico: f.tecnico ?? "", quien }),
    clase: e.clase,
    texto: partes,
    sub: detalle.join(" · "),
    cita: cita(com ? com.texto : esAlta ? f.descripcion : solucion),
    etiqueta: e.etiqueta,
    cat: e.cat,
    leido: f.leida_en != null || (f.leido_hasta != null && Number(f.id) <= Number(f.leido_hasta)),
  };
}

function mio(clave: string, f: FilaDeTicket & { creado_en: Fecha }, verbo: string, etiqueta: string, cat: string, sub: string, texto = ""): Aviso {
  return {
    clave, id: null, mio: true, regla: null, folio: f.folio, fecha: ms(f.creado_en), av: "TÚ", clase: "me",
    texto: [{ t: "Tú", b: true }, { t: ` ${verbo} ` }, { t: f.folio ?? "", b: true }],
    sub, cita: texto, etiqueta, cat, leido: true,
  };
}

/** «Mis cambios»: lo que la cuenta ingresó, comentó, confirmó o reabrió. */
function propios(eventos: FilaPropia[], comentarios: FilaComentarioAviso[], cuentaId: number): Aviso[] {
  const mios = comentarios.filter((c) => c.autor_id != null && Number(c.autor_id) === cuentaId);
  const usados = new Set<Id>();
  const salida = eventos.map((ev) => {
    if (ev.tipo_evento === "crea") return mio(`e${ev.id}`, ev, "ingresaste", "Ticket nuevo", "nuevo", deFalla(ev));
    if (ev.tipo_evento === "cierre") return mio(`e${ev.id}`, ev, "confirmaste la solución y cerraste", "Confirmación", "ok", ev.tienda ?? "");
    // Reabrir guarda el motivo como comentario en la misma transacción: se muestra una sola vez.
    const motivo = mios.find((c) => !usados.has(c.id) && mismoTicket(c, ev) && juntos(c.creado_en, ev.creado_en));
    if (motivo) usados.add(motivo.id);
    const reabrio = ev.titulo.startsWith("Reabierto");
    return mio(`e${ev.id}`, ev, reabrio ? "reabriste" : "actualizaste", reabrio ? "Reapertura" : "Cambio", "warn", ev.tienda ?? "", cita(motivo?.texto));
  });
  for (const c of mios) if (!usados.has(c.id)) salida.push(mio(`c${c.id}`, c, "comentaste en", "Comentario", "msg", c.tienda ?? "", cita(c.texto)));
  return salida;
}

export function armarAvisos(
  avisos: FilaAviso[], eventos: FilaPropia[], comentarios: FilaComentarioAviso[], cuentaId: number,
): Aviso[] {
  const mios = comentarios.filter((c) => c.autor_id != null && Number(c.autor_id) === cuentaId);
  // Un aviso que provocó la propia cuenta no se le avisa: ya está en «Mis cambios».
  const esPropio = (f: FilaAviso) =>
    (f.regla === null || f.regla === "local" || f.regla === "cierre") &&
    [...eventos, ...mios].some((x) => mismoTicket(x, f) && juntos(x.creado_en, f.creado_en));
  const deOtros = avisos.filter((f) => !esDePrueba(f) && !esPropio(f)).map((f) => deAviso(f, comentarios));
  const deLaCuenta = propios(eventos.filter((e) => !esDePrueba(e)), comentarios.filter((c) => !esDePrueba(c)), cuentaId);
  return [...deOtros, ...deLaCuenta].sort((a, b) => b.fecha - a.fecha || (b.id ?? 0) - (a.id ?? 0));
}
