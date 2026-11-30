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
