import { z } from "zod";
import { log } from "@/lib/log";

// Validación en runtime de lo que llega a las Server Actions.
//
// Los tipos de TypeScript desaparecen al compilar: una Server Action es un
// endpoint HTTP y el navegador puede mandarle cualquier cosa. Cada acción de
// app/actions/ valida su entrada con un esquema de esta carpeta DESPUÉS de
// comprobar permisos y ANTES de tocar nada.

/** Mensaje por defecto cuando un esquema no trae uno propio. */
z.config({
  customError: (iss) => {
    const campo = (iss.path ?? []).filter((p) => typeof p === "string").join(".");
    return campo ? `Dato no válido: ${campo}.` : "Los datos enviados no son válidos.";
  },
});

export type Validado<T> = { ok: true; datos: T } | { ok: false; error: string; errores: Record<string, string> };

/**
 * Valida `valor` contra el esquema. En el fallo devuelve el primer mensaje, el
 * mensaje de cada campo y deja en el log DÓNDE falló, sin el valor: puede traer
 * datos personales.
 */
export function validar<S extends z.ZodType>(esquema: S, valor: unknown, contexto: string): Validado<z.output<S>> {
  const r = esquema.safeParse(valor);
  if (r.success) return { ok: true, datos: r.data };
  const errores: Record<string, string> = {};
  for (const i of r.error.issues) errores[String(i.path[0] ?? "")] ??= i.message;
  const primera = r.error.issues[0];
  log.warn(contexto, { rechazo: "entrada rechazada", campo: (primera?.path ?? []).join(".") || "(raíz)" });
  return { ok: false, error: primera?.message ?? "Los datos enviados no son válidos.", errores };
}

export const texto = (max: number) => z.string().trim().max(max, `El texto es demasiado largo (máximo ${max} caracteres).`);
