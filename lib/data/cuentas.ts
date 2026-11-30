import "server-only";
import { leerCredencialPorCorreo, leerUsuarioPorId } from "./db/usuarios";

// Acceso a las cuentas (personal DMC y cuentas de cliente) para el login y la
// sesión. Lee de DMC_Core; las pruebas simulan la base con el ejecutor doble
// (lib/db/ejecutor.ts), no este módulo.
export const cuentas = {
  credencialPorCorreo: leerCredencialPorCorreo,
  usuarioPorId: leerUsuarioPorId,
};
