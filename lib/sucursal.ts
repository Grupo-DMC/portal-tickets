import "server-only";
import { cookies } from "next/headers";
import { COOKIE_SUCURSAL, opcionesCookie } from "@/lib/session";

/** Texto de la opción que no filtra por tienda. */
export const TODAS_LAS_TIENDAS = "Todas las tiendas";

/** La tienda elegida en la barra superior. Es una preferencia de pantalla, no un permiso. */
export async function getSucursal(): Promise<string> {
  return (await cookies()).get(COOKIE_SUCURSAL)?.value ?? TODAS_LAS_TIENDAS;
}

export async function setSucursal(nombre: string): Promise<void> {
  (await cookies()).set(COOKIE_SUCURSAL, nombre, { ...opcionesCookie(false), maxAge: 60 * 60 * 24 * 30 });
}

export async function borrarSucursal(): Promise<void> {
  (await cookies()).delete(COOKIE_SUCURSAL);
}
