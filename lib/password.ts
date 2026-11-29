import "server-only";
import { log } from "@/lib/log";
import bcrypt from "bcryptjs";

// Verificación de contraseñas contra seguridad.usuario.password_hash.
//
// Formato: bcrypt ($2a$/$2b$/$2y$), el mismo que genera sys_tecnicos. Solo se
// acepta bcrypt. El portal solo VERIFICA: no cambia ni crea contraseñas (la base
// es de solo lectura).

export function esHashBcrypt(hash: string): boolean {
  return /^\$2[aby]\$/.test(hash);
}

/** true si la contraseña corresponde al hash almacenado. */
export async function verificarPassword(password: string, hash: string): Promise<boolean> {
  if (!hash) return false;
  if (esHashBcrypt(hash)) return bcrypt.compare(password, hash);
  log.error("password_hash con formato desconocido: solo se acepta bcrypt");
  return false;
}

/** Hash de relleno con el mismo costo que los reales. No corresponde a ninguna contraseña en uso. */
const HASH_SENUELO = "$2b$12$hHGjJNshg8qdbMn/ZPXi/OfEyZD4UYxYvTOYVkv62NwPm0GZtHs5e";

/**
 * Contramedida contra la enumeración de usuarios: cuando el correo no existe hay
 * que gastar el mismo tiempo que gastaría comparar un hash real, o la diferencia
 * de latencia delata qué correos están dados de alta.
 */
export async function gastarTiempoDeVerificacion(): Promise<void> {
  try {
    await bcrypt.compare("contraseña-inexistente", HASH_SENUELO);
  } catch {
    // Da igual el resultado: solo importa haber gastado el tiempo.
  }
}

/** Hash bcrypt de una contraseña. Solo lo usa el adaptador `mock` para su cuenta de demostración. */
export function hashearPasswordDemo(password: string): string {
  return bcrypt.hashSync(password, 10);
}
