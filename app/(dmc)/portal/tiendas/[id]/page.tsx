import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { FichaTienda } from "@/components/dmc/tiendas/ficha-tienda";
import { datosPortal } from "@/lib/dmc/servidor/datos";
import { armarFicha } from "@/lib/dmc/tiendas";

export const metadata: Metadata = { title: "Tienda" };

type Props = { params: Promise<{ id: string }> };

export default async function Pagina({ params }: Props) {
  const { id } = await params;
  const { sesion, datos } = await datosPortal();
  // 404 si la tienda no es de la empresa (o de las tiendas) de la sesión.
  const ficha = armarFicha(datos, decodeURIComponent(id), sesion.usuario.nombre);
  if (!ficha) notFound();
  return <FichaTienda f={ficha} />;
}
