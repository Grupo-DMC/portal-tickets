import type { Metadata } from "next";
import Link from "next/link";
import { DetalleReporteLocal } from "@/components/dmc/local/detalle-reporte";
import { Ic, P } from "@/components/dmc/local/ic";
import { armarDetalleReporte } from "@/lib/dmc/local";
import { ticketDe } from "@/lib/dmc/servidor/datos";
import { datosTiendaVista } from "@/lib/dmc/servidor/tienda";
import { notFound } from "next/navigation";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: decodeURIComponent(id).slice(0, 20) };
}

export default async function Pagina({ params }: Props) {
  const folio = decodeURIComponent((await params).id);
  const t = await datosTiendaVista();
  if (t.sinSucursal) return null;
  // 404 si el reporte no es de ESTA tienda (ni de otra empresa): el id de la dirección no decide nada.
  const ticket = await ticketDe(t.alcance, t.datos, folio);
  if (ticket.tienda !== String(t.elegida.id)) notFound();
  return (
    <>
      <Link href="/local/reportes" className="td-back"><Ic d={P.izq} />Mis reportes</Link>
      <DetalleReporteLocal d={armarDetalleReporte(ticket, t.datos)} soloLectura={!!t.vista} />
    </>
  );
}
