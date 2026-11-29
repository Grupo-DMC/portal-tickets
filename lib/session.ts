// Token de sesión firmado (HMAC-SHA256) sobre Web Crypto.
//
// Sin firma, una cookie con el id de usuario en claro se podría editar para
// suplantar a cualquiera. Aquí el valor va acompañado de una firma que solo el
// servidor puede producir, así que un id alterado se descarta al verificar.
//
// Este módulo NO importa "server-only" a propósito: proxy.ts necesita verificar
// el token antes de dejar pasar la petición. Por eso usa Web Crypto y no node:crypto.

export const COOKIE_SESION = "dmc_tk_session";
/** Sucursal elegida en la barra superior (preferencia, no es credencial). */
export const COOKIE_SUCURSAL = "dmc_tk_sucursal";

/** Vigencia de una sesión normal, en segundos (8 h), renovada por inactividad. */
export const VIGENCIA_SESION = 60 * 60 * 8;
/** Vigencia con «Recordarme» (14 días). */
export const VIGENCIA_RECORDAR = 60 * 60 * 24 * 14;
/** El token no se vuelve a firmar en cada petición: solo si pasó este rato (s). */
export const RENOVAR_CADA = 60;

export interface TokenSesion {
  /** id del usuario (seguridad.usuario.id) */
  uid: number;
  /** epoch en segundos */
  exp: number;
  /** sesion_version de la cuenta al firmar: si sube, el token deja de valer. */
  sv: number;
  /** Entró con «Recordarme». Define cuánto dura el token y la cookie. */
  rec: boolean;
}

const codificador = new TextEncoder();
let clavePromesa: Promise<CryptoKey> | null = null;

/**
 * Solo en desarrollo con datos de demostración se admite un secreto de relleno,
 * para que `npm run dev` arranque sin configurar nada. Con DATA_SOURCE=db o en
 * producción el secreto es obligatorio.
 */
const SECRETO_DE_DESARROLLO = "dev-only-secret-change-me-dev-only-secret";

export function secreto(): string {
  const valor = process.env.SESSION_SECRET?.trim();
  if (valor && valor.length >= 32) return valor;
  const produccion = process.env.NODE_ENV === "production";
  const usaBd = process.env.DATA_SOURCE?.trim().toLowerCase() === "db";
  if (!produccion && !usaBd) return SECRETO_DE_DESARROLLO;
  throw new Error(
    "SESSION_SECRET ausente o demasiado corto (mínimo 32 caracteres). " +
      'Genera uno con: node -e "console.log(require(\'crypto\').randomBytes(32).toString(\'hex\'))"'
  );
}

function clave(): Promise<CryptoKey> {
  if (!clavePromesa) {
    clavePromesa = crypto.subtle
      .importKey("raw", codificador.encode(secreto()), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"])
      .catch((err) => {
        clavePromesa = null;
        throw err;
      });
  }
  return clavePromesa;
}

function aBase64Url(bytes: Uint8Array): string {
  let binario = "";
  for (const b of bytes) binario += String.fromCharCode(b);
  return btoa(binario).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

// Sin anotar el retorno a propósito: TypeScript infiere Uint8Array<ArrayBuffer>,
// que es lo que Web Crypto acepta como BufferSource.
function deBase64Url(texto: string) {
  const binario = atob(texto.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(binario.length);
  for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
  return bytes;
}

export const vigenciaDe = (recordar: boolean) => (recordar ? VIGENCIA_RECORDAR : VIGENCIA_SESION);

/** Firma `{uid, exp, sv, rec}` y devuelve el valor a guardar en la cookie. */
export async function firmarToken(usuarioId: number, sesionVersion: number, recordar: boolean, ahora = Date.now()): Promise<string> {
  const carga: TokenSesion = { uid: usuarioId, exp: Math.floor(ahora / 1000) + vigenciaDe(recordar), sv: sesionVersion, rec: recordar };
  const cuerpo = aBase64Url(codificador.encode(JSON.stringify(carga)));
  const firma = await crypto.subtle.sign("HMAC", await clave(), codificador.encode(cuerpo));
  return `${cuerpo}.${aBase64Url(new Uint8Array(firma))}`;
}

/** Devuelve la carga del token, o null si la firma no cuadra, está mal formado o ya expiró. */
export async function verificarToken(token: string | undefined, ahora = Date.now()): Promise<TokenSesion | null> {
  if (!token) return null;
  const corte = token.indexOf(".");
  if (corte <= 0) return null;

  const cuerpo = token.slice(0, corte);
  const firma = token.slice(corte + 1);

  try {
    // La verificación es de tiempo constante: no hay comparación de strings.
    const valida = await crypto.subtle.verify("HMAC", await clave(), deBase64Url(firma), codificador.encode(cuerpo));
    if (!valida) return null;

    const carga = JSON.parse(new TextDecoder().decode(deBase64Url(cuerpo))) as Partial<TokenSesion> | null;
    if (typeof carga !== "object" || carga === null) return null;
    const { uid, exp, sv, rec } = carga;
    if (typeof uid !== "number" || !Number.isInteger(uid) || uid <= 0) return null;
    if (typeof exp !== "number" || exp * 1000 <= ahora) return null;
    if (typeof sv !== "number" || !Number.isInteger(sv) || sv < 0) return null;
    return { uid, exp, sv, rec: rec === true };
  } catch {
    // Firma con base64 inválido, JSON roto o SESSION_SECRET ausente: no hay sesión.
    return null;
  }
}

/** ¿Ya pasó RENOVAR_CADA desde la última firma? Evita re-firmar en cada clic. */
export function tocaRenovar(token: TokenSesion, ahora = Date.now()): boolean {
  const firmado = token.exp - vigenciaDe(token.rec);
  return Math.floor(ahora / 1000) - firmado >= RENOVAR_CADA;
}

/** Atributos de la cookie de sesión. Con `rec` dura lo mismo que el token; sin él, es de sesión del navegador. */
export function opcionesCookie(recordar: boolean, httpOnly = true) {
  return {
    httpOnly,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    ...(recordar ? { maxAge: VIGENCIA_RECORDAR } : {}),
  };
}
