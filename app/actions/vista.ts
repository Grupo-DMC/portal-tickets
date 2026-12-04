"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { exigirAdmin } from "@/lib/auth";
import { MENSAJE_BASE_NO_RESPONDE, esBaseNoDisponible } from "@/lib/db/errores";
import { leerMesa } from "@/lib/dmc/servidor/mesa";
import { tiendasActivas } from "@/lib/dmc/servidor/tienda";
import { COOKIE_VISTA, PERMISO_VISTA, firmarVista, opcionesCookieVista } from "@/lib/dmc/servidor/vista";
import { log } from "@/lib/log";

// «Ver como cliente» / «Ver como tienda» desde la mesa de ayuda (lib/dmc/servidor/vista.ts).
// Entrar solo deja una cookie firmada para LEER el portal de ese cliente o tienda; no da
// ningún permiso de escritura: las acciones del portal siguen exigiendo la cuenta real.

export type ResultadoVista = { ok: false; aviso: string };

const esId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

/** Entra a mirar el portal de un cliente (sin sucursal) o el de una de sus tiendas. */
export async function entrarVista(clienteId: number, sucursalId?: number | null): Promise<ResultadoVista> {
  const sesion = await exigirAdmin(PERMISO_VISTA);
  if (!esId(clienteId) || (sucursalId != null && !esId(sucursalId))) return { ok: false, aviso: "Elige un cliente o una tienda de la lista." };
  const tienda = sucursalId != null;
  try {
    // El cliente debe ser uno de los que lista la mesa; la tienda, una activa de ESE cliente.
    const { clientes } = await leerMesa();
    if (!clientes.some((c) => c.id === String(clienteId))) return { ok: false, aviso: "No encontramos ese cliente." };
    if (tienda) {
      const activas = await tiendasActivas({ clienteId, sucursales: null, cuentaId: 0, nombre: sesion.usuario.nombre, cargo: "" });
      if (!activas.some((s) => s.id === sucursalId)) return { ok: false, aviso: "Esa tienda no es de ese cliente o no está activa." };
    }
    (await cookies()).set(
      COOKIE_VISTA,
      firmarVista({ uid: sesion.usuario.id, cli: clienteId, modo: tienda ? "tienda" : "cliente", suc: sucursalId ?? null }),
      opcionesCookieVista(),
    );
    log.info("vista.entrar", { usuarioId: sesion.usuario.idReal, clienteId, sucursalId: sucursalId ?? null });
  } catch (err) {
    if (esBaseNoDisponible(err)) return { ok: false, aviso: MENSAJE_BASE_NO_RESPONDE };
    log.error("vista.entrar", { err, usuarioId: sesion.usuario.idReal });
    return { ok: false, aviso: "No se pudo abrir la vista. Intenta de nuevo." };
  }
  // redirect() lanza por dentro: va fuera del try/catch.
  redirect(tienda ? "/local" : "/portal");
}

/** Sale de la vista y vuelve a la lista de clientes de la mesa. */
export async function salirVista(): Promise<void> {
  const store = await cookies();
  store.set(COOKIE_VISTA, "", { ...opcionesCookieVista(), maxAge: 0 });
  store.delete(COOKIE_VISTA);
  redirect("/mesa/clientes");
}
