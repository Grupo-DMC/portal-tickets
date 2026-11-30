import "server-only";
import { cookies } from "next/headers";
import { COOKIE_SUCURSAL, opcionesCookie } from "@/lib/session";

// La tienda elegida en el portal de tienda (cuentas con más de una). Es solo una
// PREFERENCIA de pantalla, nunca un permiso: cada petición la vuelve a validar contra
// las tiendas del alcance de la cuenta en la base (portal.cuenta, de sys_clientes).

/** El id guardado, o null si no hay o no es un número válido. */
export async function getSucursalElegida(): Promise<number | null> {
  const valor = (await cookies()).get(COOKIE_SUCURSAL)?.value;
  const n = Number(valor);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

export async function setSucursalElegida(id: number): Promise<void> {
  (await cookies()).set(COOKIE_SUCURSAL, String(id), { ...opcionesCookie(false), maxAge: 60 * 60 * 24 * 30 });
}

export async function borrarSucursal(): Promise<void> {
  (await cookies()).delete(COOKIE_SUCURSAL);
}
