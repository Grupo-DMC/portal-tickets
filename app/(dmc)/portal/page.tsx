import type { Metadata } from "next";
import { Panel } from "@/components/dmc/panel/panel";
import { datosPortalVista } from "@/lib/dmc/servidor/datos";
import { datosSolicitud } from "@/lib/dmc/servidor/tienda-solicitud";

export const metadata: Metadata = { title: "Panel" };

export default async function Pagina() {
  const { sesion, datos } = await datosPortalVista();
  return (
    <Panel
      datos={{
        ahora: datos.ahora,
        usuario: sesion.usuario.nombre,
        tiendas: datos.tiendas.filter((t) => t.activa).map(({ id, nombre, mall, zona, equipos }) => ({ id, nombre, mall, zona, equipos })),
        tiendaPrueba: datos.tiendaPrueba,
        tickets: datos.tickets,
        solicitud: datosSolicitud(sesion, datos),
      }}
    />
  );
}
