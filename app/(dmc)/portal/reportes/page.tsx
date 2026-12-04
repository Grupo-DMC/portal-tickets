import type { Metadata } from "next";
import { Reportes } from "@/components/dmc/reportes/reportes";
import { analizar, informesMensuales, leerFiltrosRp } from "@/lib/dmc/reportes";
import { datosPortalVista } from "@/lib/dmc/servidor/datos";

export const metadata: Metadata = { title: "Reportes" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Pagina({ searchParams }: Props) {
  const { datos } = await datosPortalVista();
  // La lista completa del período no viaja al navegador: solo los resultados.
  const { lista: _lista, ...a } = analizar(datos, leerFiltrosRp(await searchParams));
  void _lista;
  // Una tarjeta por mes con datos (el mes en curso siempre).
  const meses = informesMensuales(datos).filter((m) => m.cur || m.n > 0);
  return <Reportes a={{ ...a, lista: [] }} meses={meses} />;
}
