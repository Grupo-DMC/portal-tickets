// Cuenta de demostración del adaptador `mock`. Solo constantes (sin dependencias)
// para que lib/auth pueda importarla sin cargar toda la semilla.
//
// No es un secreto: es la misma contraseña de demostración que ya tenía el
// portal. Con DATA_SOURCE=db este módulo no se usa para autenticar.

export const CUENTA_DEMO = {
  id: 1,
  /** Empresa de la cuenta (clientes.cliente.id en la demostración). */
  clienteId: 1,
  correo: "v.araya@puma.cl",
  nombre: "Sofia Ayala",
  password: "dmc2026",
} as const;

/**
 * Cuenta de demostración del PERSONAL de DMC (rol ADMIN): entra al panel de
 * administración (/admin). Solo existe con DATA_SOURCE=mock y no se anuncia en
 * el login.
 */
export const CUENTA_DEMO_ADMIN = {
  id: 100,
  correo: "admin@dmc.cl",
  nombre: "Administrador DMC",
  password: "dmc2026",
} as const;
