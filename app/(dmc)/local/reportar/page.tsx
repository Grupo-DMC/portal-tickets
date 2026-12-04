import type { Metadata } from "next";
import { FormularioReporte, type InicialForm } from "@/components/dmc/local/formulario-reporte";
import { subidaDirecta } from "@/lib/adjuntos/almacen";
import { EQ_TIPO } from "@/lib/dmc/tiendas";
import { datosTiendaVista } from "@/lib/dmc/servidor/tienda";
import { tiposOf } from "@/lib/dmc/tickets";

export const metadata: Metadata = { title: "Reportar falla" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Pagina({ searchParams }: Props) {
  const t = await datosTiendaVista();
  if (t.sinSucursal) return null;
  // «Ver como tienda»: el formulario envía un reporte real, así que en la vista no se muestra.
  if (t.vista) {
    return (
      <>
        <h1 className="lp-h1">Reportar falla</h1>
        <p className="lp-sub">{t.elegida.nombre}</p>
        <p className="vb-aviso">
          <b>Solo lectura</b>
          Aquí el encargado de la tienda reporta una falla: elige el equipo, el tipo de falla, la urgencia y adjunta fotos o
          videos. En la vista de administración no se puede enviar un reporte.
        </p>
      </>
    );
  }
  const sp = await searchParams;
  const tienda = t.datos.tiendas.find((x) => x.id === String(t.elegida.id));
  const equipos = (tienda?.equipos ?? []).map((e) => ({ serie: e.serie, tipo: EQ_TIPO[e.modelo] ?? e.modelo, ubic: e.ubic }));

  // "Volver a reportar esta falla": el reporte anterior debe ser de ESTA tienda; si no, se ignora.
  const folio = typeof sp.anterior === "string" ? sp.anterior : "";
  const previo = folio ? t.datos.tickets.find((x) => x.id === folio && x.tienda === String(t.elegida.id)) : undefined;
  const inicial: InicialForm | undefined = previo
    // Si el equipo ya no está en la tienda, se vuelve a elegir.
    ? { serie: !previo.serie ? "" : equipos.some((e) => e.serie === previo.serie) ? previo.serie : undefined, tipos: tiposOf(previo), urg: previo.prio, desc: `La falla volvió (antes reportada en ${previo.id}). `, anterior: previo.id }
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
      directa={subidaDirecta()}
      borrador={`${u.idReal}:${t.elegida.id}`}
    />
  );
}
