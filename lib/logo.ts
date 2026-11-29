import "server-only";
import { existsSync } from "node:fs";
import path from "node:path";
import type { Cliente } from "./clientes";

/* Busca public/clientes/<id>.<ext>; si aún no se sube el logo devuelve null y la
   interfaz muestra el wordmark de respaldo. */
export function logoDe(c: Pick<Cliente, "id">): string | null {
  for (const ext of ["svg", "png", "webp"]) {
    if (existsSync(path.join(process.cwd(), "public", "clientes", `${c.id}.${ext}`))) return `/clientes/${c.id}.${ext}`;
  }
  return null;
}
