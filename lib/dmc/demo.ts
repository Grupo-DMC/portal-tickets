// Datos de ejemplo del prototipo (cliente PUMA), generados con su misma semilla
// para que las cifras coincidan con la demo. Solo se usan con DATA_SOURCE=mock.
// El orden de las llamadas a R() importa: cambiarlo cambia todos los datos.

import { TIPOS, type Prioridad, type TipoFalla } from "./catalogos";
import { DIA, H } from "./formato";
import type { Equipo, Ticket, Tienda } from "./tickets";

export const AHORA_DEMO = Date.UTC(2026, 10, 25, 8, 45);

export const CLIENTE_DEMO = { nombre: "PUMA", razon: "Puma", rut: "88.887.900-5", usuario: "Sofia Ayala", cargo: "Prevención" };

const BASE: [string, string, number][] = [
  ["cc", "Costanera Center", 12], ["pn", "Mall Plaza Norte", 10], ["pv", "Mall Plaza Vespucio", 9], ["pa", "Mall Plaza Antofagasta", 8],
  ["ld", "Mall Plaza Los Dominicos", 6.5], ["al", "Mall Plaza Alameda", 5.5], ["pm", "Mall Paseo Costanera P.M.", 4.5], ["tb", "Mall Plaza Tobalaba", 3.5],
  ["eg", "Mall Plaza Egaña", 3], ["np", "Núcleo Puente", 2.5], ["lt", "Vivo Outlet Los Toros", 2.5], ["pq", "Parque Arauco", 2],
  ["po", "Mall Plaza Oeste", 2], ["am", "Arauco Maipú", 1.5],
];

const UBIC: Record<string, [string | null, string]> = {
  cc: ["Costanera Center", "Santiago Oriente"], pn: ["Mall Plaza Norte", "Santiago Norte"], pv: ["Mall Plaza Vespucio", "Santiago Sur"],
  pa: ["Mall Plaza Antofagasta", "Zona Norte"], ld: ["Mall Plaza Los Dominicos", "Santiago Oriente"], al: ["Mall Plaza Alameda", "Santiago Poniente"],
  pm: ["Mall Paseo Costanera", "Zona Sur"], tb: ["Mall Plaza Tobalaba", "Santiago Sur"], eg: ["Mall Plaza Egaña", "Santiago Oriente"],
  np: [null, "Santiago Sur"], lt: ["Vivo Outlet Los Toros", "Santiago Sur"], pq: ["Parque Arauco", "Santiago Oriente"],
  po: ["Mall Plaza Oeste", "Santiago Poniente"], am: ["Arauco Maipú", "Santiago Poniente"],
};

const TIENDAS: (Tienda & { w: number })[] = BASE.map(([id, nombre, w], i) => {
  const ID = id.toUpperCase();
  const equipos: Equipo[] = [
    { serie: `DMC-${ID}-A1`, modelo: "SD-8088", ubic: "Pórtico entrada principal" },
    i % 3 === 0
      ? { serie: `DMC-${ID}-A2`, modelo: "RF4210 RX", ubic: "Acceso mall" }
      : { serie: `DMC-${ID}-A2`, modelo: "SD-8088", ubic: "Pórtico entrada secundaria" },
    { serie: `DMC-${ID}-D1`, modelo: "SD-601", ubic: "Caja 1" },
  ];
  const [mall, zona] = UBIC[id];
  return { id, nombre, w, mall, zona, equipos };
});

/** Tienda de prueba que llega mezclada con los datos reales. */
const TIENDA_PRUEBA: Tienda = { id: "zz", nombre: "ZZ Sucursal prueba", mall: null, zona: "", equipos: [] };

const PESO_TIPO: Record<TipoFalla, number> = { conect: 30, falsa: 23, nodet: 17, dano: 11, energ: 9, sync: 6, otro: 4 };
const DESC: Record<TipoFalla, string> = {
  conect: "La antena no reporta al sistema de monitoreo desde la mañana.",
  falsa: "La antena suena sin que pase ningún producto con etiqueta.",
  nodet: "Salen productos con etiqueta y la antena no alarma.",
  dano: "Pedestal golpeado por un carro de reposición, la cubierta quedó suelta.",
  energ: "La antena no enciende y el transformador no muestra luz.",
  sync: "Las antenas del acceso principal se interfieren y la alarma es intermitente.",
  otro: "Solicitan revisión general del sistema antes del evento de temporada.",
};

export const SOLUCION_DEMO: Record<TipoFalla, string> = {
  conect: "Se reinició el módulo de red y se volvió a enlazar la antena con el monitoreo.",
  falsa: "Se recalibró la sensibilidad y se alejó un exhibidor metálico que interfería.",
  nodet: "Se ajustó la ganancia del receptor y se probó con etiquetas de la tienda.",
  dano: "Se cambió la cubierta del pedestal y se fijó la base al piso.",
  energ: "Se reemplazó el transformador y se verificó el encendido.",
  sync: "Se sincronizaron los transmisores y se separó el cableado de las antenas.",
  otro: "Se hizo una revisión general. El sistema quedó operativo.",
};

const TECNICOS = ["Matías Zúñiga", "Iván Reyes", "Patricia Soto", "Jorge Millán", "Camila Fuentes", "Rodrigo Cáceres"];
const CONTACTOS: [string, string][] = [
  ["Valentina Rojas", "987654321"], ["Felipe Muñoz", "956781234"], ["Daniela Pérez", "223456789"],
  ["Tomás Vergara", "945612378"], ["Constanza Silva", "991237845"], ["Ignacio Herrera", "962345187"],
];

type Semilla = {
  tipo?: TipoFalla; tienda?: string; prio?: Prioridad; desc?: string; test?: boolean; tecnico?: string;
  h?: number; ago?: number; estado?: "ingresado" | "asignado" | "en_visita";
};

function generar(): Ticket[] {
  let semilla = 20261125;
  const R = () => {
    semilla = (semilla * 16807) % 2147483647;
    return (semilla - 1) / 2147483646;
  };
  const elegir = <T,>(arr: readonly T[], pesos: number[]): T => {
    let r = R() * pesos.reduce((a, b) => a + b, 0);
    for (let i = 0; i < arr.length; i++) {
      r -= pesos[i];
      if (r <= 0) return arr[i];
    }
    return arr[arr.length - 1];
  };
  const out: Ticket[] = [];
  const crear = (creado: number, o: Semilla) => {
    const tipo = o.tipo ?? elegir(TIPOS, TIPOS.map((t) => PESO_TIPO[t.k])).k;
    const tienda = o.tienda ?? elegir(TIENDAS, TIENDAS.map((t) => t.w)).id;
    const prio = o.prio ?? elegir<Prioridad>(["baja", "media", "alta", "critica"], [34, 41, 18, 7]);
    const [nombre, tel] = CONTACTOS[Math.floor(R() * CONTACTOS.length)];
    const equipos = TIENDAS.find((t) => t.id === tienda)?.equipos ?? [];
    const serie = R() < 0.75 ? (equipos[Math.floor(R() * 3)]?.serie ?? "") : "";
    const t: Ticket = {
      id: "", creado, tienda, tipo, prio, serie, desc: o.desc ?? DESC[tipo], contacto: { nombre, tel },
      tecnico: null, asignado: null, visita: null, resuelto: null, test: !!o.test, coment: [],
    };
    if (o.h !== undefined) {
      t.asignado = Math.trunc(creado + (0.3 + R() * 2.2) * H);
      t.tecnico = o.tecnico ?? TECNICOS[Math.floor(R() * TECNICOS.length)];
      t.resuelto = Math.trunc(creado + o.h * H);
      t.visita = Math.trunc(t.asignado + (t.resuelto - t.asignado) * (0.55 + R() * 0.3));
    } else if (o.estado && o.estado !== "ingresado") {
      t.asignado = Math.trunc(creado + Math.min(o.ago! * 0.15, 2.5) * H);
      t.tecnico = o.tecnico ?? TECNICOS[Math.floor(R() * TECNICOS.length)];
      if (o.estado === "en_visita") t.visita = Math.trunc(AHORA_DEMO - Math.min(o.ago! * 0.2, 2.2) * H);
    }
    out.push(t);
  };

  // Historial: nov 2025 hasta hace ~6 días
  const fin = AHORA_DEMO - 6.5 * DIA;
  for (let d = Date.UTC(2025, 10, 1); d < fin; d += DIA) {
    const fecha = new Date(d);
    const lam = 0.42 + (fecha.getUTCMonth() === 11 ? 0.16 : 0) - (fecha.getUTCDay() === 0 ? 0.18 : 0);
    let n = R() < lam * 0.8 ? 1 : 0;
    if (R() < lam * 0.25) n++;
    for (let k = 0; k < n; k++) {
      const horas = 9 + Math.floor(R() * 11);
      const minutos = Math.floor(R() * 60);
      const c = d + horas * H + minutos * 60e3;
      if (c >= fin) continue;
      const dias = (AHORA_DEMO - c) / DIA;
      const media = 38 + (Math.min(dias, 390) / 390) * 20; // se resuelve más rápido con el tiempo
      crear(c, { h: media * (0.45 + R() * 1.1) });
    }
  }

  // Últimos días
  const recientes: (Semilla & { ago: number })[] = [
    { ago: 150, h: 30 }, { ago: 128, h: 52 }, { ago: 110, h: 26 }, { ago: 96, h: 44 },
    { ago: 62, estado: "en_visita", tienda: "pv", tipo: "nodet", prio: "alta", tecnico: "Iván Reyes" },
    { ago: 40, estado: "en_visita", tienda: "cc", tipo: "conect", prio: "media", tecnico: "Matías Zúñiga" },
    { ago: 30, h: 20 },
    { ago: 26, estado: "asignado", tienda: "pa", tipo: "energ", prio: "critica", tecnico: "Patricia Soto" },
    { ago: 20, estado: "asignado", tienda: "pn", tipo: "falsa", prio: "media", tecnico: "Jorge Millán" },
    { ago: 9, estado: "asignado", tienda: "tb", tipo: "dano", prio: "baja", tecnico: "Camila Fuentes" },
    { ago: 7, estado: "asignado", test: true, tienda: "zz", tipo: "otro", prio: "baja", desc: "prueba funcional wertghngf", tecnico: "Rodrigo Cáceres" },
    { ago: 5, estado: "asignado", tienda: "ld", tipo: "sync", prio: "media", tecnico: "Rodrigo Cáceres" },
    { ago: 3, estado: "asignado", tienda: "eg", tipo: "falsa", prio: "baja", tecnico: "Matías Zúñiga" },
    { ago: 1, estado: "ingresado", tienda: "np", tipo: "conect", prio: "alta" },
  ];
  for (const o of recientes) crear(AHORA_DEMO - o.ago * H, o);
  out.sort((a, b) => a.creado - b.creado);

  // Conversaciones de ejemplo
  for (const t of out) {
    if (AHORA_DEMO - t.creado < 7 * DIA && t.asignado !== null && t.asignado <= AHORA_DEMO) {
      t.coment.push({ autor: "Coordinación DMC", rol: "dmc", fecha: t.asignado + 12 * 60e3, txt: `Asignamos a ${t.tecnico}. Coordinamos la visita con ${t.contacto.nombre}.` });
    }
    if (AHORA_DEMO - t.creado < 7 * DIA && ["tb", "eg", "np", "ld"].includes(t.tienda)) t.creadoPor = t.contacto.nombre;
  }
  const vencido = out.find((t) => t.tienda === "pv" && t.tipo === "nodet" && t.resuelto === null);
  vencido?.coment.push(
    { autor: CLIENTE_DEMO.usuario, rol: "cliente", fecha: AHORA_DEMO - 30 * H, txt: "¿Hay novedades? La antena sigue sin alarmar con las etiquetas." },
    { autor: "Coordinación DMC", rol: "dmc", fecha: AHORA_DEMO - 28 * H, txt: "El técnico necesita cambiar la placa receptora. El repuesto llega mañana a primera hora." },
  );
  const enVisita = out.find((t) => t.tienda === "cc" && t.tipo === "conect" && t.resuelto === null);
  enVisita?.coment.push({ autor: CLIENTE_DEMO.usuario, rol: "cliente", fecha: AHORA_DEMO - 4 * H, txt: "El técnico puede pasar por bodega. Clave del candado: 4471" });

  const porAnio: Record<number, number> = {};
  for (const t of out) {
    const y = new Date(t.creado).getUTCFullYear();
    porAnio[y] = (porAnio[y] ?? 0) + 1;
    t.id = `TKT-${y}-${String(porAnio[y]).padStart(4, "0")}`;
  }
  return out;
}

export function datosDemo() {
  const tiendas: Tienda[] = TIENDAS.map(({ id, nombre, mall, zona, equipos }) => ({ id, nombre, mall, zona, equipos }));
  return { ahora: AHORA_DEMO, usuario: CLIENTE_DEMO.usuario, tiendas, tiendaPrueba: TIENDA_PRUEBA, tickets: generar(), soluciones: SOLUCION_DEMO };
}

export type DatosPanel = ReturnType<typeof datosDemo>;

// ── Complementos de la demo para Tickets, Tiendas y Reportes ────────────────
// Se agregan DESPUÉS de generar los tickets para no alterar la semilla.

const PREV_TIPOS = ["Visita preventiva de antenas", "Calibración de las antenas", "Revisión de condiciones del local"];
const PREV_RES = [
  "Sin observaciones. El sistema quedó operativo.", "Se ajustó la sensibilidad de la antena de entrada.",
  "Se limpiaron y reapretaron conexiones del pedestal.", "Sin observaciones.", "Se actualizó la calibración del desactivador de caja.",
];

/** Intervenciones (visitas del Sistema de técnicos), como VISITAS_T del prototipo. */
export function visitasDemo(tiendas: Tienda[], tickets: Ticket[], ahora: number) {
  let semilla = 777;
  const R = () => { semilla = (semilla * 16807) % 2147483647; return (semilla - 1) / 2147483646; };
  const V: { tienda: string; fecha: number; tipo: string; tecnico: string; ticket: string | null; dur: number | null; res: string; prev: boolean; programada: boolean; folio: string }[] = [];
  for (const t of tickets) {
    if (t.test || t.visita === null || t.visita > ahora) continue;
    V.push({ tienda: t.tienda, fecha: t.visita, tipo: "Atención de ticket", tecnico: t.tecnico ?? "", ticket: t.id, dur: 40 + Math.round(R() * 80),
      res: t.resuelto !== null && t.resuelto <= ahora ? SOLUCION_DEMO[t.tipo] : "Trabajo en curso.", prev: false, programada: false, folio: "" });
  }
  tiendas.forEach((tn, i) => {
    const paso = 45 + (i % 3) * 15;
    let d = Date.UTC(2025, 10, 3 + i * 3, 9 + (i % 6), 30) + (ahora - AHORA_DEMO);
    let k = i;
    const corte = tn.id === "am" ? Date.UTC(2026, 6, 15) + (ahora - AHORA_DEMO) : null; // una tienda sin mantención reciente
    for (;;) {
      const tipo = PREV_TIPOS[k % 3];
      const tecnico = TECNICOS[(i + k) % TECNICOS.length];
      if (corte !== null && d > corte) break;
      if (d > ahora) { V.push({ tienda: tn.id, fecha: d, tipo, tecnico, ticket: null, dur: null, res: "", prev: true, programada: true, folio: "" }); break; }
      V.push({ tienda: tn.id, fecha: d, tipo, tecnico, ticket: null, dur: 25 + Math.round(R() * 40), res: PREV_RES[Math.floor(R() * PREV_RES.length)], prev: true, programada: false, folio: "" });
      d += paso * DIA;
      k++;
    }
  });
  V.sort((a, b) => a.fecha - b.fecha);
  const cnt: Record<number, number> = {};
  for (const v of V) {
    const y = new Date(v.fecha).getUTCFullYear();
    cnt[y] = (cnt[y] ?? 980) + 1;
    v.folio = `V-${y}-${String(cnt[y]).padStart(5, "0")}`;
  }
  return V;
}

/** Encargado de cada tienda de la demo. */
export const encargadoDemo = (indice: number) => {
  const [nombre, tel] = CONTACTOS[(indice * 5 + 1) % CONTACTOS.length];
  return { nombre, tel };
};
