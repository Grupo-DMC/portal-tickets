import "server-only";
import { T } from "@/lib/db/esquema";
import { consultaCon, num } from "@/lib/data/sql";
import type { MensajeSoporte } from "../local";
import type { Alcance } from "../portal";
import { filtroTiendas, params } from "./db";
import { tablaExiste } from "./objetos";

// Chat de soporte de la tienda (tickets.soporte_mensaje, sql/007). La conversación es
// de UNA tienda: se lee siempre con el cliente de la sesión y la tienda elegida (que
// además debe estar asignada a la cuenta). Si la tabla no existe todavía, la pantalla
// de Soporte muestra solo "Llamar", el horario y la lista de reportes.

const OBJETO = "tickets.soporte_mensaje";
export const hayChat = () => tablaExiste(OBJETO);

interface FilaMensaje { id: string | number; origen: string; autor_nombre: string; texto: string; creado_en: Date; autor_id: string | number | null }

export async function leerMensajes(a: Alcance): Promise<MensajeSoporte[]> {
  const f = await consultaCon<FilaMensaje>(
    `/* q:soporte.mensajes */ SELECT TOP (200) m.id, m.origen, m.autor_nombre, m.texto, m.creado_en, m.autor_cliente_id AS autor_id
       FROM ${T.soporte_mensaje} m JOIN ${T.sucursal} s ON s.id = m.sucursal_id
      WHERE s.cliente_id = @cliente ${filtroTiendas(a)} ORDER BY m.id DESC`,
    params(a),
  );
  return f.map((x) => ({
    id: num(x.id), de: x.origen === "TIENDA" ? ("local" as const) : ("dmc" as const), autor: x.autor_nombre,
    fecha: new Date(x.creado_en).getTime(), txt: x.texto, propio: x.autor_id != null && num(x.autor_id) === a.cuentaId,
  })).sort((p, q) => p.id - q.id);
}

/** Mensajes de la mesa de ayuda que la tienda todavía no leyó. */
export async function contarSinLeer(a: Alcance): Promise<number> {
  const f = await consultaCon<{ n: number | string }>(
    `/* q:soporte.sinleer */ SELECT COUNT(*) AS n FROM ${T.soporte_mensaje} m JOIN ${T.sucursal} s ON s.id = m.sucursal_id
      WHERE s.cliente_id = @cliente ${filtroTiendas(a)} AND m.origen = 'SOPORTE_DMC' AND m.leido_en IS NULL`,
    params(a),
  );
  return num(f[0]?.n ?? 0);
}
