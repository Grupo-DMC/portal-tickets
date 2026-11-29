"use server";

import { revalidatePath } from "next/cache";
import { exigirSesion } from "@/lib/auth";
import { listarTiendas } from "@/lib/repo";
import { TODAS_LAS_TIENDAS, setSucursal } from "@/lib/sucursal";

/** Cambia la tienda que filtra las pantallas. Solo acepta «todas» o una tienda que existe. */
export async function sucursalAction(nombre: string) {
  await exigirSesion();
  if (typeof nombre !== "string") return;
  if (nombre !== TODAS_LAS_TIENDAS && !(await listarTiendas()).some((t) => t.n === nombre)) return;
  await setSucursal(nombre);
  revalidatePath("/", "layout");
}
