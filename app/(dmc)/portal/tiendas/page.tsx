import type { Metadata } from "next";
import { ListaTiendas } from "@/components/dmc/tiendas/lista-tiendas";
import { plural } from "@/lib/dmc/formato";
import { datosPortalVista } from "@/lib/dmc/servidor/datos";
import { FILTROS_RAPIDOS, filaTienda, filtrarTiendas, infoTiendas, leerFiltrosTiendas } from "@/lib/dmc/tiendas";

export const metadata: Metadata = { title: "Tiendas" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Pagina({ searchParams }: Props) {
  const { datos } = await datosPortalVista();
  const f = leerFiltrosTiendas(await searchParams);
  const { lista } = infoTiendas(datos);
  const zonas = [...new Set(lista.map((i) => i.tn.zona).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  const malls = new Set(lista.map((i) => i.tn.mall).filter(Boolean)).size;
  const conVenc = lista.some((i) => i.venc.length);
  const kpis = [
    { k: "" as const, l: "Tiendas", v: lista.length, s: `${lista.filter((i) => i.est[0] === "ok").length} operativas sin pendientes`, c: "" },
    { k: "abiertos" as const, l: "Con tickets abiertos", v: lista.filter(FILTROS_RAPIDOS.abiertos).length, s: `${lista.filter((i) => i.venc.length).length} con plazo vencido`, c: conVenc ? "red" : "" },
    { k: "rep" as const, l: "Con fallas repetidas", v: lista.filter(FILTROS_RAPIDOS.rep).length, s: "en los últimos 90 días", c: lista.some(FILTROS_RAPIDOS.rep) ? "amb" : "" },
    { k: "old" as const, l: "Sin mantención reciente", v: lista.filter(FILTROS_RAPIDOS.old).length, s: "más de 90 días sin visita de mantención", c: lista.some(FILTROS_RAPIDOS.old) ? "amb" : "" },
  ];
  const sub = lista.length
    ? `${lista.length} ${plural(lista.length, "tienda", "tiendas")} con servicio EAS en ${zonas.length} ${plural(zonas.length, "zona", "zonas")} y ${malls} ${plural(malls, "mall", "malls")}.`
    : "Todavía no hay tiendas registradas para tu empresa.";
  return <ListaTiendas filtros={f} filas={filtrarTiendas(lista, f).map(filaTienda)} kpis={kpis} zonas={zonas} sub={sub} />;
}
