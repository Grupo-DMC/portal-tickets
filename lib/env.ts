import "server-only";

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

// ── Fuente de datos ─────────────────────────────────────────────────────────

/**
 * De dónde salen los datos del portal:
 *   mock  datos de demostración en memoria (lib/data/mock). No toca ninguna base.
 *   db    SQL Server, en SOLO LECTURA (lib/data/db). Toda escritura se rechaza.
 */
export type FuenteDatos = "mock" | "db";

/**
 * Sin DATA_SOURCE, en desarrollo y tests se usa `mock`. En producción la
 * variable es obligatoria: un despliegue que sirve datos de demostración sin que
 * nadie lo haya decidido es peor que uno que no arranca.
 */
export function fuenteDatos(): FuenteDatos {
  const valor = env("DATA_SOURCE")?.toLowerCase();
  if (valor === undefined) {
    if (enProduccion) {
      throw new Error("Falta la variable de entorno DATA_SOURCE. Define DATA_SOURCE=db (datos reales) o DATA_SOURCE=mock (demostración).");
    }
    return "mock";
  }
  if (valor === "mock" || valor === "db") return valor;
  throw new Error(`DATA_SOURCE debe ser "mock" o "db"; llegó "${valor}".`);
}

/** true cuando hay datos suficientes para abrir el pool de SQL Server. */
export function hayConexionSql(): boolean {
  return Boolean(env("DB_SERVER") && env("DB_NAME") && env("DB_USER") && env("DB_PASSWORD"));
}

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

const VARIABLES_BD_OBLIGATORIAS = ["DB_SERVER", "DB_NAME", "DB_USER", "DB_PASSWORD"] as const;

/**
 * id de clientes.cliente que atiende este portal (p. ej. el de PUMA). Todas las
 * consultas de tiendas y visitas se filtran por él. PENDIENTE DE CONFIRMAR: ver
 * docs/DATOS_PENDIENTES.md.
 */
export function clientePortalId(): number {
  const valor = envObligatoria("PORTAL_CLIENTE_ID", "Es el id (clientes.cliente.id) del cliente que atiende este portal.");
  const n = Number(valor);
  if (!Number.isSafeInteger(n) || n <= 0) throw new Error(`PORTAL_CLIENTE_ID debe ser un entero positivo; llegó "${valor}".`);
  return n;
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
  let fuente: FuenteDatos | null = null;
  try {
    fuente = fuenteDatos();
  } catch (err) {
    problemas.push(err instanceof Error ? err.message : String(err));
  }

  const secreto = env("SESSION_SECRET");
  const exigeSecreto = enProduccion || fuente === "db";
  if (exigeSecreto && (!secreto || secreto.length < SESSION_SECRET_MIN)) {
    problemas.push(
      `SESSION_SECRET ausente o con menos de ${SESSION_SECRET_MIN} caracteres. Genera uno con: npm run secreto`
    );
  }

  if (fuente === "db") {
    for (const v of VARIABLES_BD_OBLIGATORIAS) {
      if (!env(v)) problemas.push(`Falta ${v} (obligatoria con DATA_SOURCE=db).`);
    }
    if (!env("PORTAL_CLIENTE_ID")) problemas.push("Falta PORTAL_CLIENTE_ID (obligatoria con DATA_SOURCE=db).");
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
