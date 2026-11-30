import "server-only";
import { T } from "@/lib/db/esquema";
import { consultaCon, sql } from "@/lib/data/sql";
import { tablaExiste } from "./objetos";

// Logo de la empresa de la sesión (tickets.cliente_logo, sql/010). El cliente sale
// SIEMPRE de la sesión: nunca de un parámetro de la petición.

const OBJETO = "tickets.cliente_logo";

export async function hayLogo(clienteId: number): Promise<boolean> {
  if (!(await tablaExiste(OBJETO))) return false;
  const f = await consultaCon<{ hay: number }>(
    `/* q:logo.hay */ SELECT 1 AS hay FROM ${T.cliente_logo} l WHERE l.cliente_id = @cliente`,
    [["cliente", sql.BigInt, clienteId]],
  );
  return f.length > 0;
}

export async function leerLogo(clienteId: number): Promise<{ mime: string; contenido: Buffer } | null> {
  if (!(await tablaExiste(OBJETO))) return null;
  const f = await consultaCon<{ mime: string; contenido: Buffer }>(
    `/* q:logo.leer */ SELECT l.mime, l.contenido FROM ${T.cliente_logo} l WHERE l.cliente_id = @cliente`,
    [["cliente", sql.BigInt, clienteId]],
  );
  return f[0] ?? null;
}
