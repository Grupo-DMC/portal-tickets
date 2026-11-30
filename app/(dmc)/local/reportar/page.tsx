import type { Metadata } from "next";
import { FormularioReporte, type InicialForm } from "@/components/dmc/local/formulario-reporte";
import { EQ_TIPO } from "@/lib/dmc/tiendas";
import { datosTienda } from "@/lib/dmc/servidor/tienda";
import { tiposOf } from "@/lib/dmc/tickets";

export const metadata: Metadata = { title: "Reportar falla" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Pagina({ searchParams }: Props) {
  const t = await datosTienda();
  if (t.sinSucursal) return null;
  const sp = await searchParams;
  const tienda = t.datos.tiendas.find((x) => x.id === String(t.elegida.id));
  const equipos = (tienda?.equipos ?? []).map((e) => ({ serie: e.serie, tipo: EQ_TIPO[e.modelo] ?? e.modelo, ubic: e.ubic }));

  // "Volver a reportar esta falla": el reporte anterior debe ser de ESTA tienda; si no, se ignora.
  const folio = typeof sp.anterior === "string" ? sp.anterior : "";
  const previo = folio ? t.datos.tickets.find((x) => x.id === folio && x.tienda === String(t.elegida.id)) : undefined;
  const inicial: InicialForm | undefined = previo
    ? { serie: previo.serie || "", tipos: tiposOf(previo), urg: previo.prio, desc: `La falla volvió (antes reportada en ${previo.id}). `, anterior: previo.id }
    : undefined;

  const u = t.sesion.usuario;
  return (
    <FormularioReporte
      key={`${t.elegida.id}:${previo?.id ?? ""}`}
      sucursal={t.elegida.id}
      tienda={t.elegida.nombre}
      equipos={equipos}
      usuario={{ nombre: u.nombre, tel: u.tel }}
      inicial={inicial}
    />
  );
}
