import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FichaTienda } from "@/components/dmc/tiendas/ficha-tienda";
import { datosPortalVista } from "@/lib/dmc/servidor/datos";
import { datosSolicitud } from "@/lib/dmc/servidor/tienda-solicitud";
import { armarFicha } from "@/lib/dmc/tiendas";

export const metadata: Metadata = { title: "Tienda" };

type Props = { params: Promise<{ id: string }> };

export default async function Pagina({ params }: Props) {
  const { id } = await params;
  const { sesion, datos } = await datosPortalVista();
  // 404 si la tienda no es de la empresa (o de las tiendas) de la sesión.
  const ficha = armarFicha(datos, decodeURIComponent(id), sesion.usuario.nombre);
  if (!ficha) notFound();
  const tienda = datos.tiendas.find((t) => t.id === ficha.id);
  return (
    <FichaTienda
      f={ficha}
      solicitud={datosSolicitud(sesion, datos)}
      resumen={{ tickets: datos.tickets.filter((t) => t.tienda === ficha.id), tiendas: tienda ? [tienda] : [], ahora: datos.ahora, usuario: sesion.usuario.nombre }}
    />
  );
}
