import "server-only";
import { leerR2 } from "@/lib/adjuntos/r2-config";

// Lectura y validación de las variables de entorno del servidor.
// Nada de aquí puede llevar prefijo NEXT_PUBLIC_: son secretos de servidor.

export const enProduccion = process.env.NODE_ENV === "production";

/** Devuelve la variable ya recortada, o undefined si está vacía o solo espacios. */
export function env(nombre: string): string | undefined {
  const valor = process.env[nombre]?.trim();
  return valor ? valor : undefined;
}

export function envObligatoria(nombre: string, motivo: string): string {
  const valor = env(nombre);
  if (!valor) {
    throw new Error(`Falta la variable de entorno ${nombre}. ${motivo}`);
  }
  return valor;
}

export function envBooleana(nombre: string, porDefecto: boolean): boolean {
  const valor = env(nombre)?.toLowerCase();
  if (valor === undefined) return porDefecto;
  return valor === "true" || valor === "1";
}

export function envNumero(nombre: string, porDefecto: number): number {
  const valor = env(nombre);
  if (valor === undefined) return porDefecto;
  const n = Number(valor);
  if (!Number.isFinite(n) || n <= 0) {
    throw new Error(`${nombre} debe ser un número positivo; llegó "${valor}".`);
  }
  return n;
}

// ── Base de datos ───────────────────────────────────────────────────────────

/** true cuando hay datos suficientes para abrir el pool de SQL Server. */
export function hayConexionSql(): boolean {
  return Boolean(env("DB_SERVER") && env("DB_NAME") && env("DB_USER") && env("DB_PASSWORD"));
}

const VARIABLES_BD_OBLIGATORIAS = ["DB_SERVER", "DB_NAME", "DB_USER", "DB_PASSWORD"] as const;

/**
 * Falla con un mensaje que nombra la variable que falta. Se comprueba antes de
 * cualquier consulta para que la falta de una variable se vea como un error
 * explícito y no como una pantalla vacía.
 */
export function exigirConexionSql(): void {
  const faltan = VARIABLES_BD_OBLIGATORIAS.filter((v) => !env(v));
  if (faltan.length === 0) return;
  throw new Error(
    `Faltan variables de SQL Server: ${faltan.join(", ")}. ` +
      "Defínelas en el entorno del despliegue (en Vercel: Project → Settings → Environment Variables) o en .env.local."
  );
}

/**
 * Carpeta donde se guardan los adjuntos (fotos y videos de los reportes) cuando no se
 * usa Cloudflare R2 (variables R2_*, ver lib/adjuntos/almacen.ts). Ruta absoluta,
 * fuera del repositorio.
 */
export function carpetaAdjuntos(): string {
  return envObligatoria("ADJUNTOS_DIR", "Es la carpeta (ruta absoluta) donde se guardan las fotos y videos de los reportes.");
}

/**
 * Teléfono de la mesa de ayuda para el botón "Llamar" del portal de tienda (p. ej.
 * +56223456789). Opcional: sin él, el botón no se muestra. Solo dígitos y un + inicial.
 */
export function telefonoSoporte(): string | null {
  const v = env("SOPORTE_TELEFONO")?.replace(/[\s().-]/g, "");
  return v && /^\+?\d{8,15}$/.test(v) ? v : null;
}

/** Largo mínimo del secreto de sesión. */
export const SESSION_SECRET_MIN = 32;

/**
 * Valida TODO el entorno de una sola vez y devuelve la lista de problemas (vacía
 * si está bien). Se llama al arrancar el servidor (instrumentation.ts), así que
 * quien despliega ve de una vez todo lo que falta y no de a una variable por intento.
 */
export function problemasDeEntorno(): string[] {
  const problemas: string[] = [];

  const secreto = env("SESSION_SECRET");
  if (!secreto || secreto.length < SESSION_SECRET_MIN) {
    problemas.push(
      `SESSION_SECRET ausente o con menos de ${SESSION_SECRET_MIN} caracteres. Genera uno con: npm run secreto`
    );
  }

  for (const v of VARIABLES_BD_OBLIGATORIAS) {
    if (!env(v)) problemas.push(`Falta ${v}.`);
  }
  const r2 = leerR2(process.env);
  if (r2.estado === "mal") problemas.push(...r2.problemas);
  if (r2.estado === "sin" && !env("ADJUNTOS_DIR")) {
    problemas.push("Falta ADJUNTOS_DIR (carpeta de las fotos y videos de los reportes), o configura Cloudflare R2 con las variables R2_*.");
  }
  for (const v of ["DB_PORT", "DB_POOL_MAX", "DB_POOL_IDLE_MS", "DB_CONNECT_TIMEOUT_MS", "DB_REQUEST_TIMEOUT_MS"]) {
    try {
      envNumero(v, 1);
    } catch (err) {
      problemas.push(err instanceof Error ? err.message : String(err));
    }
  }
  if (enProduccion && !envBooleana("DB_ENCRYPT", true)) {
    problemas.push("DB_ENCRYPT=false en producción: la contraseña y los datos viajarían en claro.");
  }
  return problemas;
}

/** Lanza un único error que lista todos los problemas del entorno, si los hay. */
export function validarEntorno(): void {
  const problemas = problemasDeEntorno();
  if (problemas.length === 0) return;
  throw new Error(
    `Configuración de entorno inválida:\n${problemas.map((p) => `  - ${p}`).join("\n")}\n` +
      "Revisa .env.example: cada variable tiene su descripción."
  );
}
