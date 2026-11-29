/* Datos de demostración del portal (réplica del diseño "Plataforma Tickets DMC").
   Solo los consume el adaptador mock (lib/data/mock/index.ts): el resto de la app
   habla con el repositorio y no con estos arreglos. */

import { clienteActivo } from "@/lib/clientes";
import type { Equipo, Ticket, Tienda, UsuarioCuenta, Notificacion } from "@/lib/types";

export const AHORA = "19/11/2026 08:45";
export const AHORA_ACCION = "19/11/2026 08:52";
export const MESES = ["sep", "oct", "nov", "dic", "ene", "feb", "mar", "abr", "may", "jun", "jul", "ago"];
export const CREADOS = [18, 22, 19, 27, 15, 17, 21, 24, 20, 26, 23, 29];
export const RESUELTOS = [16, 20, 21, 24, 17, 15, 19, 22, 21, 24, 25, 26];
export const SEMANAS = [58, 54, 61, 49, 52, 44, 47, 41, 45, 38, 36, 34];

export const TECNICOS = ["Rodrigo Cáceres", "Camila Fuentes", "Jorge Millán", "Patricia Soto", "Iván Reyes", "Matías Zúñiga"];

export const RANKING: [string, number][] = [
  ["Costanera Center", 24],
  ["Mall Plaza Norte", 19],
  ["Mall Plaza Vespucio", 16],
  ["Mall Plaza Antofagasta", 14],
  ["Mall Plaza Los Dominicos", 11],
  ["Mall Plaza Alameda", 9],
  ["Mall Paseo Costanera P.M.", 7],
  ["Mall Plaza Tobalaba", 5],
];

export const TIPOS_FALLA_CONTEO: [string, number, string][] = [
  ["Conectividad", 38, "#6050c4"],
  ["Falsa alarma", 29, "#4d86c0"],
  ["No detecta etiquetas", 22, "#c27d1c"],
  ["Daño físico", 14, "#d24e48"],
  ["Energía", 11, "#35905f"],
  ["Sincronización TX/RX", 7, "#8e83d6"],
  ["Otros", 5, "#7f7968"],
];

/* ── Tiendas de PUMA (cliente activo) ───────────────────────────────────
   Los locales vienen de lib/clientes.ts. Contactos, teléfonos y equipos son datos
   de demostración generados de forma determinista hasta conectar SQL Server. */
const CONTACTOS: [string, string][] = [
  ["Rodrigo Pizarro", "Jefe de tienda"], ["Francisca Lagos", "Jefa de tienda"], ["Sebastián Cortés", "Jefe de tienda"],
  ["Daniela Rojas", "Jefa de tienda"], ["Tomás Araya", "Encargado de operaciones"], ["Camila Herrera", "Jefa de tienda"],
  ["Nicolás Vergara", "Subgerente de tienda"], ["Javiera Muñoz", "Jefa de tienda"], ["Felipe Aravena", "Jefe de tienda"],
  ["Constanza Silva", "Jefa de tienda"], ["Matías Orellana", "Encargado de turno"], ["Paulina Soto", "Jefa de tienda"],
  ["Cristián Bustos", "Jefe de tienda"], ["Valentina Núñez", "Jefa de tienda"], ["Ignacio Tapia", "Encargado de operaciones"],
  ["Marcela Ortiz", "Jefa de tienda"], ["Álvaro Fuentes", "Jefe de tienda"], ["Carolina Vega", "Jefa de tienda"],
  ["Diego Salazar", "Jefe de tienda"], ["Andrea Molina", "Jefa de tienda"], ["Pablo Reyes", "Jefe de tienda"],
  ["Fernanda Cárcamo", "Jefa de tienda"], ["Joaquín Barría", "Encargado de turno"],
];
const PREF: Record<string, string> = { "SD-8088": "SD8088", "SD-601": "SD601", "SD-602": "SD602", "RF4210 TX": "RF4210", "RF4210 RX": "RF4210" };
const pad = (n: number, w = 2) => String(n).padStart(w, "0");

/** Equipos de la tienda i: 2 pórticos base + (según i) salida SD-602 o par RF4210 TX/RX. */
const EQUIPOS_BASE: [string, string][] = [["SD-8088", "Pórtico entrada principal"], ["SD-601", "Caja 1"]];
function equiposDe(i: number): Equipo[] {
  const plan: [string, string][] = [...EQUIPOS_BASE];
  if (i % 3 === 1) plan.push(["RF4210 TX", "Acceso mall"], ["RF4210 RX", "Acceso mall"]);
  if (i % 3 === 2) plan.push(["SD-602", "Salida a pasillo"]);
  const anio = 2022 + (i % 4);
  return plan.map(([m, u], j) => ({
    s: `${PREF[m]}-${pad(anio % 100)}-${pad(100 + i * 10 + j, 4)}`, m, u, on: true,
    sig: `19/11/2026 08:${pad(30 + ((i + j) % 15))}`,
    inst: `${pad(1 + ((i * 3 + j) % 28))}/${pad(1 + ((i + j) % 12))}/${anio}`,
    mant: `${pad(1 + ((i * 5 + j) % 28))}/${pad(1 + ((i + 2 * j) % 8))}/2026`,
  }));
}

const FUERA_DE_LINEA: [number, number, string][] = [[6, 1, "29/08/2026 22:07"], [0, 0, "28/08/2026 14:19"], [14, 0, "30/08/2026 19:52"], [19, 1, "30/08/2026 06:11"]];

export const TIENDAS: Tienda[] = clienteActivo().locales.map((l, i) => {
  const [cont, cargo] = CONTACTOS[i % CONTACTOS.length];
  const eq = equiposDe(i);
  for (const [ti, ej, sig] of FUERA_DE_LINEA) if (ti === i) { eq[ej].on = false; eq[ej].sig = sig; }
  return {
    id: `p${i + 1}`, n: l.nombre, dir: `${l.nombre}, local ${100 + ((i * 37) % 180)}`, com: l.comuna,
    cont, cargo, tel: `+56 9 ${7000 + ((i * 1117) % 2900)} ${pad((i * 13) % 100)}${pad((i * 29) % 100)}`,
    hor: l.tipo === "Mall" ? "Lun a Dom · 10:00 – 21:00" : "Lun a Dom · 10:00 – 20:00",
    inc: Array.from({ length: 12 }, (_, k) => (i * 3 + k * 5 + (k % 3)) % 4), eq,
  };
});

const S = (tienda: number, equipo: number) => TIENDAS[tienda].eq[equipo].s;

/* Tickets abiertos: "dejar remoto" el equipo de entrada de 8 locales, prioridad Baja.
   Los primeros 4 se ejecutan hoy (19/11/2026) y los otros 4 mañana (20/11/2026). */
const remoto = (n: number, tienda: number, fecha: string, tec: string, hrs: number, hora: string): Ticket => ({
  id: `TKT-2026-${pad(n, 4)}`, ti: `p${tienda + 1}`, eq: S(tienda, 0), tipo: "Otros", prio: "Baja", est: "Asignado",
  cre: `19/11/2026 ${hora}`, hrs, act: `19/11/2026 ${hora}`, tec, adj: 0,
  desc: `Dejar remoto el pórtico de entrada de ${TIENDAS[tienda].n} para el ${fecha}.`,
  tl: [
    { t: "Solicitud ingresada", a: `${TIENDAS[tienda].cont} · ${TIENDAS[tienda].n}`, d: `19/11/2026 ${hora}`, k: "crea" },
    { t: `Ticket asignado a ${tec}`, a: "Mesa de ayuda DMC", d: `19/11/2026 ${hora}`, k: "asig" },
    { t: `Dejar remoto agendado para el ${fecha}`, a: tec, d: `19/11/2026 ${hora}`, k: "visita" }],
});

export const TICKETS_INICIALES: Ticket[] = [
  remoto(113, 8, "20/11/2026", "Matías Zúñiga", 1, "08:40"),
  remoto(112, 12, "20/11/2026", "Iván Reyes", 2, "08:20"),
  remoto(111, 13, "20/11/2026", "Patricia Soto", 3, "08:05"),
  remoto(110, 15, "20/11/2026", "Jorge Millán", 4, "07:50"),
  remoto(109, 14, "19/11/2026", "Camila Fuentes", 5, "07:35"),
  remoto(108, 7, "19/11/2026", "Rodrigo Cáceres", 6, "07:20"),
  remoto(107, 6, "19/11/2026", "Matías Zúñiga", 7, "07:05"),
  remoto(106, 5, "19/11/2026", "Iván Reyes", 8, "06:50"),
  { id: "TKT-2026-0105", ti: "p5", eq: S(4, 3), tipo: "Sincronización TX/RX", prio: "Media", est: "Resuelto", cre: "24/08/2026 09:30", hrs: 167, act: "25/08/2026 18:10", tec: "Matías Zúñiga", adj: 0, desc: "Desajuste de sincronización entre TX y RX después de mover el pórtico por remodelación del acceso." },
  { id: "TKT-2026-0104", ti: "p8", eq: S(7, 1), tipo: "Energía", prio: "Baja", est: "Resuelto", cre: "21/08/2026 12:15", hrs: 236, act: "22/08/2026 14:40", tec: "Rodrigo Cáceres", adj: 1, desc: "La antena de la caja 1 se reinicia sola dos o tres veces al día. Se sospecha del transformador." },
  { id: "TKT-2026-0103", ti: "p10", eq: S(9, 0), tipo: "Falsa alarma", prio: "Alta", est: "Cerrado", cre: "18/08/2026 08:05", hrs: 313, act: "20/08/2026 16:22", tec: "Camila Fuentes", adj: 2, desc: "Alarma constante en el pórtico de entrada principal desde la apertura de la tienda." },
  { id: "TKT-2026-0102", ti: "p22", eq: S(21, 0), tipo: "No detecta etiquetas", prio: "Media", est: "Cerrado", cre: "14/08/2026 17:20", hrs: 399, act: "17/08/2026 11:05", tec: "Patricia Soto", adj: 0, desc: "El pórtico de entrada detecta solo a menos de 30 cm." },
  { id: "TKT-2026-0101", ti: "p11", eq: S(10, 1), tipo: "Otros", prio: "Baja", est: "Cerrado", cre: "11/08/2026 09:44", hrs: 479, act: "12/08/2026 10:02", tec: "Iván Reyes", adj: 0, desc: "Solicitud de capacitación al personal nuevo sobre uso del desactivador y lectura de indicadores." },
];

export const NOTIFICACIONES: Notificacion[] = [
  { t: "TKT-2026-0106 asignado a Iván Reyes: dejar remoto Mall Plaza Norte hoy.", d: "Hace 25 minutos", c: "#35905f" },
  { t: "8 tickets “dejar remoto” programados para hoy y mañana (20/11/2026).", d: "Hace 3 horas", c: "#4d86c0" },
];

export const USUARIO = {
  nombre: "Sofia Ayala", iniciales: "SA", cargo: "Jefa de prevención de pérdidas", rol: "Prevención · PUMA",
  correo: "v.araya@puma.cl", tel: "+56 9 8214 5507",
};

export const USUARIOS_CUENTA: UsuarioCuenta[] = [
  { n: "Sofia Ayala", c: "v.araya@puma.cl", perfil: "Administrador de cuenta", acento: true, tiendas: `Todas (${TIENDAS.length})`, ult: "19/11/2026 08:31" },
  { n: "Nicolás Vergara", c: "n.vergara@puma.cl", perfil: "Jefe de tienda", acento: false, tiendas: "Costanera Center", ult: "30/08/2026 19:12" },
  { n: "Camila Herrera", c: "c.herrera@puma.cl", perfil: "Jefe de tienda", acento: false, tiendas: "Mall Plaza Norte", ult: "29/08/2026 11:40" },
  { n: "Cristián Bustos", c: "c.bustos@puma.cl", perfil: "Operaciones", acento: false, tiendas: "Mall Plaza Vespucio", ult: "28/08/2026 16:05" },
];

export const TIEMPO_PROMEDIO_TIENDA = ["1d 22h", "2d 4h", "2d 11h", "1d 15h", "2d 20h", "1d 8h", "2d 2h", "1d 4h"];
export const CUMPLIMIENTO_TIENDA = [96, 91, 88, 94, 83, 97, 90, 99];
