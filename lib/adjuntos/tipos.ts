// Tipos de adjunto que acepta el portal (los de sql/005): fotos y videos de hasta
// 50 MB, máximo 6 por reporte. El tipo se decide por los PRIMEROS BYTES del archivo
// (su firma), nunca por la extensión ni por el tipo que declara el navegador: un
// archivo renombrado a .jpg que no es una imagen se rechaza. Sin SVG (puede llevar código).
// Sin dependencias de servidor.

export const MAX_ADJUNTOS = 6;
export const MAX_BYTES_ADJUNTO = 50 * 1024 * 1024;

export interface TipoAdjunto { mime: string; ext: string; video: boolean }

const T = (mime: string, ext: string, video = false): TipoAdjunto => ({ mime, ext, video });

/** Los mismos tipos que permite ck_ticket_adjunto_mime (sql/005). */
export const MIMES_PERMITIDOS = [
  "image/jpeg", "image/png", "image/webp", "image/gif", "image/heic", "image/heif",
  "video/mp4", "video/quicktime", "video/webm", "video/3gpp",
] as const;

const ascii = (b: Uint8Array, desde: number, hasta: number) => String.fromCharCode(...b.subarray(desde, hasta));
const empiezaCon = (b: Uint8Array, firma: number[]) => firma.every((x, i) => b[i] === x);

/** Detecta el tipo real a partir de los primeros bytes. null si no es una foto o video permitido. */
export function detectarTipo(b: Uint8Array): TipoAdjunto | null {
  if (b.length < 12) return null;
  if (empiezaCon(b, [0xff, 0xd8, 0xff])) return T("image/jpeg", "jpg");
  if (empiezaCon(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return T("image/png", "png");
  if (ascii(b, 0, 4) === "GIF8") return T("image/gif", "gif");
  if (ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return T("image/webp", "webp");
  if (empiezaCon(b, [0x1a, 0x45, 0xdf, 0xa3])) return T("video/webm", "webm", true);
  if (ascii(b, 4, 8) === "ftyp") {
    const marca = ascii(b, 8, 12);
    if (["heic", "heix", "hevc", "hevx", "heim", "heis", "hevm", "hevs"].includes(marca)) return T("image/heic", "heic");
    if (["mif1", "msf1", "heif"].includes(marca)) return T("image/heif", "heif");
    if (marca === "qt  ") return T("video/quicktime", "mov", true);
    if (marca.startsWith("3gp") || marca.startsWith("3g2")) return T("video/3gpp", "3gp", true);
    if (/^(iso[2-9m]?|mp4[12]|mp71|avc1|MSNV|M4V[ HP]?|dash|f4v |XAVC|NDAS|isom)$/.test(marca) || marca.startsWith("iso")) return T("video/mp4", "mp4", true);
    return null;
  }
  // QuickTime antiguo: sin "ftyp", el primer átomo es moov, mdat, wide, free o skip.
  if (["moov", "mdat", "wide", "free", "skip"].includes(ascii(b, 4, 8))) return T("video/quicktime", "mov", true);
  return null;
}

/** Nombre para mostrar: sin ruta, sin caracteres de control y de largo acotado. */
export function nombreSeguro(original: string, ext: string): string {
  const base = original.split(/[\\/]/).pop() ?? "";
  const limpio = base.replace(/[\u0000-\u001f\u007f<>:"|?*]/g, "").replace(/\s+/g, " ").trim();
  const sinExt = limpio.replace(/\.[A-Za-z0-9]{1,5}$/, "").slice(0, 150);
  return `${sinExt || "archivo"}.${ext}`;
}

export type MimeAdjunto = (typeof MIMES_PERMITIDOS)[number];

/** La extensión con que se guarda cada tipo permitido. */
export const EXTENSION_DE: Record<MimeAdjunto, string> = {
  "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif", "image/heic": "heic", "image/heif": "heif",
  "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "video/3gpp": "3gp",
};

/** Extensiones con las que se reconoce un archivo cuando el navegador no declara su tipo (pasa con HEIC y MOV). */
const MIME_POR_EXTENSION: Record<string, MimeAdjunto> = {
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif", heic: "image/heic", heif: "image/heif",
  mp4: "video/mp4", m4v: "video/mp4", mov: "video/quicktime", qt: "video/quicktime", webm: "video/webm", "3gp": "video/3gpp", "3gpp": "video/3gpp",
};

/** Para los selectores de archivo: incluye las extensiones que algunos navegadores no reconocen como foto o video. */
export const ACCEPT_FOTOS = "image/*,.heic,.heif";
export const ACCEPT_VIDEOS = "video/*,.mov,.3gp";
export const ACCEPT_ADJUNTOS = `${ACCEPT_FOTOS},${ACCEPT_VIDEOS}`;

/**
 * El tipo que se DECLARA antes de subir (el del navegador o, si no lo da, el de la
 * extensión). null si no parece una foto o video permitido. No reemplaza a detectarTipo:
 * el servidor decide siempre por los primeros bytes.
 */
export function tipoDeclarado(nombre: string, tipo: string): MimeAdjunto | null {
  const declarado = tipo.trim().toLowerCase();
  const permitido = MIMES_PERMITIDOS.find((m) => m === declarado);
  if (permitido) return permitido;
  const ext = /\.([A-Za-z0-9]{1,5})$/.exec(nombre)?.[1]?.toLowerCase() ?? "";
  return Object.hasOwn(MIME_POR_EXTENSION, ext) ? MIME_POR_EXTENSION[ext] : null;
}

/** Los tipos que un navegador no sabe mostrar: se entregan como descarga. */
const SOLO_DESCARGA: readonly string[] = ["image/heic", "image/heif", "video/3gpp"];

/** Content-Disposition seguro para un adjunto: el nombre va en ASCII y, completo, en filename*. */
export function disposicion(mime: string, nombre: string): string {
  const conocido = (MIMES_PERMITIDOS as readonly string[]).includes(mime);
  const modo = conocido && !SOLO_DESCARGA.includes(mime) ? "inline" : "attachment";
  const ascii = nombre.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 ._()-]/g, "_").slice(0, 160) || "archivo";
  // Un sustituto suelto (nombre cortado a la mitad de un emoji) haría fallar encodeURIComponent.
  const sano = nombre.replace(/\p{Surrogate}/gu, "_");
  const utf = encodeURIComponent(sano).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${modo}; filename="${ascii}"; filename*=UTF-8''${utf}`;
}
