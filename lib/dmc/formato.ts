// Formatos del prototipo. Las fechas del sistema son "hora de pared" (la base
// guarda la hora del servidor, sin zona), así que viajan como milisegundos UTC y
// se leen con getUTC*: servidor y navegador muestran siempre lo mismo.

export const H = 3600e3;
export const DIA = 24 * H;
export const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export const MES_L = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

export const plural = (n: number, uno: string, varios: string) => (n === 1 ? uno : varios);
export const pct = (a: number, b: number) => (b ? Math.round((a * 100) / b) : 0);
export const pad = (n: number) => String(n).padStart(2, "0");

export const dmy = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getUTCDate())}-${pad(d.getUTCMonth() + 1)}-${d.getUTCFullYear()}`;
};
export const hm = (ms: number) => {
  const d = new Date(ms);
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
};
export const stamp = (ms: number) => `${dmy(ms)} ${hm(ms)}`;

/** Duración en horas como la escribe el prototipo: "45 min", "7h", "2d 14h". */
export const durFmt = (h: number) => {
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  const t = Math.round(h);
  if (t < 24) return `${t}h`;
  const d = Math.floor(t / 24);
  const r = t % 24;
  return r ? `${d}d ${r}h` : `${d}d`;
};

export const telFmt = (t: string) => t.replace(/\D/g, "").replace(/^(\d)(\d{4})(\d{4})$/, "$1 $2 $3");

export const normalizar = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const ZONA_HORARIA = "America/Santiago";

/**
 * "Ahora" como hora de pared de Santiago, en el mismo formato que el resto de
 * las fechas (milisegundos leídos con getUTC*). Lo calcula el servidor: nunca
 * se usa la fecha fija del prototipo.
 */
export function ahoraSantiago(fecha = new Date()): number {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: ZONA_HORARIA, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(fecha).map((x) => [x.type, x.value]),
  );
  return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
}

export const DIAS_L = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
export const mayus = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);
/** 'AAAA-MM-DD' de una fecha de pared. */
export const iso = (ms: number) => {
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};
export const isoADmy = (v: string) => v.split("-").reverse().join("-");
const diaUTC = (ms: number) => { const d = new Date(ms); return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()); };
export const diasEntre = (a: number, b: number) => Math.round((diaUTC(b) - diaUTC(a)) / DIA);

/** "hace 3h", "recién". */
export const haceCorto = (ms: number, ahora: number) => {
  const h = (ahora - ms) / H;
  return h < 1 ? "recién" : `hace ${durFmt(h)}`;
};

/** Encabezado de grupo por día de la lista: "Hoy, martes 25 de noviembre". */
export function etiquetaDia(ms: number, ahora: number): string {
  const d = new Date(ms);
  const diff = diasEntre(ms, ahora);
  const anio = d.getUTCFullYear() !== new Date(ahora).getUTCFullYear() ? ` de ${d.getUTCFullYear()}` : "";
  const base = `${DIAS_L[d.getUTCDay()]} ${d.getUTCDate()} de ${MES_L[d.getUTCMonth()]}${anio}`;
  return diff === 0 ? `Hoy, ${base}` : diff === 1 ? `Ayer, ${base}` : mayus(base);
}

/** "martes 25 de noviembre, 08:45". */
export const fechaLarga = (ms: number, ahora: number) => {
  const d = new Date(ms);
  const anio = d.getUTCFullYear() !== new Date(ahora).getUTCFullYear() ? ` de ${d.getUTCFullYear()}` : "";
  return `${DIAS_L[d.getUTCDay()]} ${d.getUTCDate()} de ${MES_L[d.getUTCMonth()]}${anio}, ${hm(ms)}`;
};

/** Separador de día en la conversación: "Hoy", "Ayer", "lunes 24 de noviembre". */
export const etiquetaDiaChat = (ms: number, ahora: number) => {
  const n = diasEntre(ms, ahora);
  const d = new Date(ms);
  return n === 0 ? "Hoy" : n === 1 ? "Ayer" : `${DIAS_L[d.getUTCDay()]} ${d.getUTCDate()} de ${MES_L[d.getUTCMonth()]}`;
};

export const haceDias = (dias: number) => {
  const n = Math.floor(dias);
  return n < 1 ? "hoy" : n === 1 ? "ayer" : `hace ${n} días`;
};
