import bcrypt from "bcryptjs";

// Hash y generación de contraseñas. Sin dependencias de Next ni de servidor a
// propósito: lo usan lib/password.ts y el script de consola scripts/generar-cuenta.mjs
// (que corre con Node, fuera de la aplicación y sin conectarse a ninguna base).

/** Formato que acepta la base y el login: bcrypt ($2a$/$2b$/$2y$). */
export function esHashBcrypt(hash: string): boolean {
  return /^\$2[aby]\$/.test(hash);
}

/** Hash bcrypt de una contraseña (costo 10, como las cuentas existentes). */
export function hashearPassword(password: string): string {
  return bcrypt.hashSync(password, 10);
}

// Sin caracteres que se confunden (0/O, 1/l/I) para poder dictarla por teléfono.
const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";

/** Contraseña temporal aleatoria (criptográficamente segura). */
export function generarClaveTemporal(largo = 14): string {
  const bytes = new Uint8Array(largo * 2);
  globalThis.crypto.getRandomValues(bytes);
  let salida = "";
  // Se descartan los bytes que sesgarían el reparto entre las letras.
  const tope = 256 - (256 % ALFABETO.length);
  for (const b of bytes) {
    if (b < tope && salida.length < largo) salida += ALFABETO[b % ALFABETO.length];
  }
  return salida;
}
