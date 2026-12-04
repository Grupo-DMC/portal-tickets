import type { Metadata } from "next";
import { ListaReportesLocal } from "@/components/dmc/local/lista-reportes";
import { armarListaReportes, leerFiltrosReportes } from "@/lib/dmc/local";
import { datosTiendaVista } from "@/lib/dmc/servidor/tienda";

export const metadata: Metadata = { title: "Mis reportes" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Pagina({ searchParams }: Props) {
  const t = await datosTiendaVista();
  if (t.sinSucursal) return null;
  const d = armarListaReportes(t.datos, String(t.elegida.id), leerFiltrosReportes(await searchParams));
  return <ListaReportesLocal d={d} tienda={t.elegida.nombre} />;
}
