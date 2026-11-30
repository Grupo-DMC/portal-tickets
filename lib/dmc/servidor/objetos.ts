import "server-only";
import { consultaCon, sql } from "@/lib/data/sql";

// ¿Existe en la base un objeto que viene de un script posterior (sql/007, sql/010…)?
// Así una pantalla se degrada con elegancia mientras el script no se haya corrido,
// en vez de romperse con un error de "tabla inexistente". Un "sí" se recuerda; un
// "no" se vuelve a preguntar cada minuto (por si el script se corre con la app encendida).

const g = globalThis as unknown as { __dmcObjetos?: Map<string, { existe: boolean; hasta: number }> };
const memoria = () => (g.__dmcObjetos ??= new Map());
const VIGENCIA_NO_MS = 60_000;

/** `nombre` es "esquema.tabla", p. ej. "tickets.soporte_mensaje". Va como parámetro, nunca en el texto. */
export async function tablaExiste(nombre: string): Promise<boolean> {
  const hoy = Date.now();
  const antes = memoria().get(nombre);
  if (antes && (antes.existe || antes.hasta > hoy)) return antes.existe;
  const f = await consultaCon<{ id: number | null }>(
    "/* q:objeto.existe */ SELECT OBJECT_ID(@nombre, N'U') AS id",
    [["nombre", sql.NVarChar(200), nombre]],
  );
  const existe = f[0]?.id != null;
  memoria().set(nombre, { existe, hasta: hoy + VIGENCIA_NO_MS });
  return existe;
}

/** Solo para pruebas. */
export function olvidarObjetos() {
  memoria().clear();
}
