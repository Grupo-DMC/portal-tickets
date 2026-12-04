import type { Metadata } from "next";
import { DetalleTicket } from "@/components/dmc/tickets/detalle-ticket";
import { armarDetalle } from "@/lib/dmc/detalle";
import { aplicar, leerFiltros } from "@/lib/dmc/lista";
import { sinPrueba } from "@/lib/dmc/metricas";
import { contexto } from "@/lib/dmc/portal";
import { datosPortalVista, ticketDe } from "@/lib/dmc/servidor/datos";
import { datosSolicitud } from "@/lib/dmc/servidor/tienda-solicitud";
import { tiposOf } from "@/lib/dmc/tickets";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: decodeURIComponent(id).slice(0, 20) };
}

export default async function Pagina({ params, searchParams }: Props) {
  const { id } = await params;
  const folio = decodeURIComponent(id);
  const sp = await searchParams;
  const { sesion, alcance, datos, vista } = await datosPortalVista();
  // 404 si el folio no es de la empresa (o de las tiendas) de la sesión.
  const t = await ticketDe(alcance, datos, folio);
  const c = contexto(datos);
  const reales = sinPrueba(datos.tickets, c.nombreTienda);

  // Anterior y siguiente según la lista filtrada desde la que se llegó (?l=…).
  const q = typeof sp.l === "string" ? sp.l.slice(0, 1000) : "";
  const f = leerFiltros(new URLSearchParams(q));
  let lista = aplicar(datos.tickets, { ...f, pag: 1 }, c).lista;
  if (!lista.some((x) => x.id === folio)) lista = [...reales].sort((a, b) => b.creado - a.creado);
  const i = lista.findIndex((x) => x.id === folio);

  const detalle = armarDetalle(t, {
    ahora: datos.ahora, tiendaOf: c.tiendaOf, reales, todos: datos.tickets,
    usuario: sesion.usuario.nombre, empresa: datos.empresa.nombre, cargo: sesion.usuario.cargo,
  });
  return (
    <DetalleTicket
      d={detalle}
      nav={{ pos: i, total: lista.length, prev: lista[i - 1]?.id ?? null, next: lista[i + 1]?.id ?? null, volver: q ? `?${q}` : "", q }}
      solicitud={datosSolicitud(sesion, datos)}
      soloLectura={!!vista}
      similar={{ tienda: t.tienda, tipos: tiposOf(t), prio: t.prio, desc: `Vuelve a fallar (antes ${t.id}). `, anterior: t.id }}
      resumen={{
        tickets: datos.tickets.filter((x) => x.id !== t.id && (detalle.historial.some((h) => h.id === x.id) || x.id === detalle.anterior?.id)),
        tiendas: datos.tiendas, ahora: datos.ahora, usuario: sesion.usuario.nombre,
      }}
    />
  );
}
