// Reglas de «Mi cuenta» del prototipo. Módulo puro: lo usan los formularios (en el
// navegador) y las acciones (en el servidor), así los dos dicen lo mismo.

export const NOMBRE_MIN = 3;
/** seguridad.usuario_cliente.nombre es nvarchar(120). */
export const NOMBRE_MAX = 120;
/** Los dos logins (este y el de sys_clientes) no aceptan correos más largos. */
export const CORREO_MAX = 120;
export const CLAVE_MIN = 10;
/** bcrypt ignora todo lo que pase de 72 bytes (y sys_clientes tampoco admite más). */
export const CLAVE_MAX_BYTES = 72;

/** La imagen que elige la persona (antes de recortarla). */
export const FOTO_MAX_ORIGINAL = 2 * 1048576;
export const FOTO_TIPOS = ["image/jpeg", "image/png", "image/webp"] as const;
/** Lado del recorte cuadrado que se guarda. */
export const FOTO_LADO = 256;
/** Tope de lo que se guarda: un JPEG de 256 px pesa bastante menos. */
export const FOTO_MAX_BYTES = 256 * 1024;

export const CORREO_REPETIDO = "Ese correo ya tiene una cuenta en el portal.";

const emailOk = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);

export type DatosEditables = { nombre: string; correo: string; telefono: string };
export type ErroresDatos = Partial<Record<keyof DatosEditables, string>>;

/** Normaliza lo escrito en «Datos» y dice qué está mal. El teléfono queda en 9 dígitos o "". */
export function validarDatos(entrada: DatosEditables): { datos: DatosEditables; errores: ErroresDatos } {
  const nombre = entrada.nombre.trim().replace(/\s+/g, " ");
  const correo = entrada.correo.trim().toLowerCase();
  const telefono = entrada.telefono.replace(/\s/g, "");
  const errores: ErroresDatos = {};
  if (nombre.length < NOMBRE_MIN) errores.nombre = "Escribe tu nombre.";
  else if (nombre.length > NOMBRE_MAX) errores.nombre = `El nombre es demasiado largo (máximo ${NOMBRE_MAX} caracteres).`;
  if (correo.length > CORREO_MAX) errores.correo = `El correo es demasiado largo (máximo ${CORREO_MAX} caracteres).`;
  else if (!emailOk(correo)) errores.correo = "Revisa el correo.";
  if (telefono && !/^\d{9}$/.test(telefono)) errores.telefono = "El teléfono debe tener 9 dígitos.";
  return { datos: { nombre, correo, telefono }, errores };
}

// ── Contraseña ──────────────────────────────────────────────────────────────

const normal = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export const claveDemasiadoLarga = (clave: string) => new TextEncoder().encode(clave).length > CLAVE_MAX_BYTES;

export type ReglaClave = { k: "len" | "mail" | "act" | "eq"; texto: string; ok: boolean };

/** Las cuatro reglas que muestra el prototipo. */
export function reglasClave(actual: string, nueva: string, repetida: string, correo: string): ReglaClave[] {
  return [
    { k: "len", texto: `Al menos ${CLAVE_MIN} caracteres`, ok: nueva.length >= CLAVE_MIN },
    { k: "mail", texto: "Distinta de tu correo", ok: !!nueva && normal(nueva) !== normal(correo) && normal(nueva) !== normal(correo.split("@")[0]) },
    { k: "act", texto: "Distinta de la actual", ok: !!nueva && nueva !== actual },
    { k: "eq", texto: "Las dos nuevas coinciden", ok: !!nueva && nueva === repetida },
  ];
}

/** Medidor de seguridad del prototipo. null sin contraseña escrita. */
export function seguridadClave(nueva: string): { texto: string; color: string; ancho: number } | null {
  if (!nueva) return null;
  const puntos = [nueva.length >= 10, nueva.length >= 14, /[a-z]/.test(nueva) && /[A-Z]/.test(nueva), /\d/.test(nueva), /[^\w\s]/.test(nueva)]
    .filter(Boolean).length;
  if (puntos <= 1) return { texto: "Débil", color: "var(--red)", ancho: 25 };
  if (puntos <= 2) return { texto: "Regular", color: "var(--amber-bar)", ancho: 50 };
  if (puntos <= 3) return { texto: "Buena", color: "var(--purple)", ancho: 75 };
  return { texto: "Muy segura", color: "var(--green)", ancho: 100 };
}

// ── Foto ────────────────────────────────────────────────────────────────────

/** Ancho y alto de un JPEG leyendo sus bytes, o null si no es un JPEG completo. */
export function medidasJpeg(b: Uint8Array): { ancho: number; alto: number } | null {
  const n = b.length;
  if (n < 4 || b[0] !== 0xff || b[1] !== 0xd8 || b[n - 2] !== 0xff || b[n - 1] !== 0xd9) return null;
  let i = 2;
  while (i + 3 < n) {
    if (b[i] !== 0xff) return null;
    const marca = b[i + 1];
    if (marca === 0xff) { i += 1; continue; } // relleno
    if (marca === 0x01 || (marca >= 0xd0 && marca <= 0xd7)) { i += 2; continue; } // sin largo
    const largo = (b[i + 2] << 8) | b[i + 3];
    if (largo < 2 || i + 2 + largo > n) return null;
    // SOF0…SOF15, salvo DHT (C4), JPG (C8) y DAC (CC): ahí van las medidas.
    if (marca >= 0xc0 && marca <= 0xcf && marca !== 0xc4 && marca !== 0xc8 && marca !== 0xcc) {
      if (largo < 7) return null;
      return { alto: (b[i + 5] << 8) | b[i + 6], ancho: (b[i + 7] << 8) | b[i + 8] };
    }
    if (marca === 0xda || marca === 0xd9) return null; // llegó a los datos sin declarar medidas
    i += 2 + largo;
  }
  return null;
}

/** ¿Es lo que entrega el recorte del navegador? Un JPEG de 256×256 dentro del tope. */
export function esFotoValida(bytes: Uint8Array): boolean {
  if (bytes.length > FOTO_MAX_BYTES) return false;
  const m = medidasJpeg(bytes);
  return !!m && m.ancho === FOTO_LADO && m.alto === FOTO_LADO;
}

// ── Resumen y sesión ────────────────────────────────────────────────────────

const PARTES = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/;

/** "dd/mm/aaaa, HH:mm" desde la marca de la base (hora de pared). */
export function textoUltimoAcceso(marca: string | null): string {
  const m = PARTES.exec(marca ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1]}, ${m[4]}` : "Sin registro";
}

/** "mm/aaaa". */
export function textoMiembroDesde(marca: string | null): string {
  const m = PARTES.exec(marca ?? "");
  return m ? `${m[2]}/${m[1]}` : "Sin registro";
}

/** El equipo desde el que se está mirando la página, según lo que declara su navegador. */
export function equipoDeAgente(agente: string): { nombre: string; movil: boolean } {
  const primero = (lista: [RegExp, string][]) => lista.find(([rx]) => rx.test(agente))?.[1];
  const navegador = primero([
    [/Edg(e|A|iOS)?\//, "Edge"], [/OPR\//, "Opera"], [/SamsungBrowser\//, "Samsung Internet"],
    [/Firefox\/|FxiOS\//, "Firefox"], [/Chrome\/|CriOS\//, "Chrome"], [/Safari\//, "Safari"],
  ]) ?? "Navegador";
  const sistema = primero([
    [/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Windows/, "Windows"],
    [/Macintosh|Mac OS X/, "Mac"], [/CrOS/, "ChromeOS"], [/Linux/, "Linux"],
  ]);
  return { nombre: sistema ? `${navegador} en ${sistema}` : navegador, movil: /iPhone|iPad|Android|Mobile/.test(agente) };
}
