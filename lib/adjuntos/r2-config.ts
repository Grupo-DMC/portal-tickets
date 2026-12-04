// Configuración de Cloudflare R2 (donde viven las fotos y videos en producción). Pura y
// sin dependencias: la leen lib/env.ts (aviso al arrancar), lib/adjuntos/almacen.ts y
// next.config.ts (para permitir el host de R2 en la política de seguridad de contenido).

export const VARIABLES_R2 = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"] as const;

/** Jurisdicciones de R2: un bucket creado en una de ellas usa un host propio. */
export const JURISDICCIONES_R2 = ["eu", "fedramp"] as const;

export interface ConfigR2 {
  accessKeyId: string;
  secretAccessKey: string;
  bucket: string;
  /** https://<cuenta>[.<jurisdicción>].r2.cloudflarestorage.com */
  origen: string;
}

export type EstadoR2 =
  /** No hay ninguna variable R2_*: se usa el disco (ADJUNTOS_DIR). */
  | { estado: "sin" }
  | { estado: "ok"; config: ConfigR2 }
  /** Hay algunas variables R2_* pero la configuración no sirve. */
  | { estado: "mal"; problemas: string[] };

type Entorno = Record<string, string | undefined>;
const leer = (e: Entorno, nombre: string) => e[nombre]?.trim() || undefined;

const CUENTA = /^[a-f0-9]{32}$/i;
const BUCKET = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/;

/** El origen del almacenamiento, si la cuenta (y la jurisdicción) son válidas. Es lo único que necesita la CSP. */
export function origenR2(e: Entorno): string | null {
  const cuenta = leer(e, "R2_ACCOUNT_ID");
  const jur = leer(e, "R2_JURISDICTION")?.toLowerCase();
  if (!cuenta || !CUENTA.test(cuenta)) return null;
  if (jur && !(JURISDICCIONES_R2 as readonly string[]).includes(jur)) return null;
  return `https://${cuenta.toLowerCase()}${jur ? `.${jur}` : ""}.r2.cloudflarestorage.com`;
}

export function leerR2(e: Entorno): EstadoR2 {
  const presentes = [...VARIABLES_R2, "R2_JURISDICTION"].filter((v) => leer(e, v));
  if (!presentes.length) return { estado: "sin" };

  const problemas: string[] = [];
  const faltan = VARIABLES_R2.filter((v) => !leer(e, v));
  if (faltan.length) problemas.push(`Configuración de R2 incompleta: falta ${faltan.join(", ")}. Define las cuatro variables R2_* o ninguna.`);
  const cuenta = leer(e, "R2_ACCOUNT_ID");
  if (cuenta && !CUENTA.test(cuenta)) problemas.push("R2_ACCOUNT_ID no es válido: es el identificador de la cuenta de Cloudflare (32 caracteres hexadecimales), no una URL.");
  const bucket = leer(e, "R2_BUCKET");
  if (bucket && !BUCKET.test(bucket)) problemas.push("R2_BUCKET no es un nombre de bucket válido (minúsculas, números y guiones).");
  const jur = leer(e, "R2_JURISDICTION")?.toLowerCase();
  if (jur && !(JURISDICCIONES_R2 as readonly string[]).includes(jur)) problemas.push(`R2_JURISDICTION solo admite ${JURISDICCIONES_R2.join(" o ")} (déjala vacía si el bucket no tiene jurisdicción).`);

  const origen = origenR2(e);
  if (problemas.length || !origen) return { estado: "mal", problemas };
  return { estado: "ok", config: { accessKeyId: leer(e, "R2_ACCESS_KEY_ID")!, secretAccessKey: leer(e, "R2_SECRET_ACCESS_KEY")!, bucket: bucket!, origen } };
}
