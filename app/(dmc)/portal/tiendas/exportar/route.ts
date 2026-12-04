import { csv, slug } from "@/lib/dmc/exportar";
import { iso } from "@/lib/dmc/formato";
import { datosPortalVista } from "@/lib/dmc/servidor/datos";
import { respuestaCsv } from "@/lib/dmc/servidor/pdf";
import { CABECERA_TIENDAS, filaCsvTienda, infoTiendas } from "@/lib/dmc/tiendas";

// GET /portal/tiendas/exportar: todas las tiendas de la empresa de la sesión.
export async function GET() {
  const { datos } = await datosPortalVista();
  const { lista } = infoTiendas(datos);
  const filas = [...lista].sort((a, b) => a.tn.nombre.localeCompare(b.tn.nombre, "es")).map(filaCsvTienda);
  return respuestaCsv(csv([CABECERA_TIENDAS, ...filas]), `tiendas-${slug(datos.empresa.nombre)}-${iso(datos.ahora)}.csv`);
}
