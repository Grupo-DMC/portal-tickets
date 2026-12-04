import type { Metadata } from "next";
import { ListaTickets } from "@/components/dmc/tickets/lista-tickets";
import { filaDe, gruposDe } from "@/lib/dmc/filas";
import { iso } from "@/lib/dmc/formato";
import { aplicar, chipsActivos, leerFiltros } from "@/lib/dmc/lista";
import { sinPrueba } from "@/lib/dmc/metricas";
import { contexto } from "@/lib/dmc/portal";
import { datosPortalVista } from "@/lib/dmc/servidor/datos";
import { datosSolicitud } from "@/lib/dmc/servidor/tienda-solicitud";
import { resueltoT } from "@/lib/dmc/tickets";

export const metadata: Metadata = { title: "Tickets" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Pagina({ searchParams }: Props) {
  const { sesion, datos } = await datosPortalVista();
  const f = leerFiltros(await searchParams);
  const c = contexto(datos);
  const r = aplicar(datos.tickets, f, c);
  const reales = sinPrueba(datos.tickets, c.nombreTienda);

  return (
    <ListaTickets
      filtros={{ ...f, pag: r.pag }}
      filas={r.pagina.map((t) => filaDe(t, c.tiendaOf, datos.ahora))}
      grupos={f.orden === "creado" ? gruposDe(r, datos.ahora) : null}
      conteos={r.conteos}
      total={reales.length}
      vigentes={reales.filter((t) => !resueltoT(t, datos.ahora)).length}
      enLista={r.lista.length}
      desde={r.desde}
      pag={r.pag}
      paginas={r.paginas}
      ocultos={datos.tickets.length - reales.length}
      chips={chipsActivos(f, c.nombreTienda)}
      tiendas={[...datos.tiendas].sort((a, b) => a.nombre.localeCompare(b.nombre, "es")).map((t) => ({ id: t.id, nombre: t.nombre }))}
      hoy={iso(datos.ahora)}
      solicitud={datosSolicitud(sesion, datos)}
    />
  );
}
