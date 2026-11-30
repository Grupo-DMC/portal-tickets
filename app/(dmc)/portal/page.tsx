import type { Metadata } from "next";
import { Panel } from "@/components/dmc/panel/panel";
import { TIPOS, type TipoFalla } from "@/lib/dmc/catalogos";
import { SOLUCION_DEMO } from "@/lib/dmc/demo";
import { datosPortal } from "@/lib/dmc/servidor/datos";
import { fuenteDatos } from "@/lib/env";

export const metadata: Metadata = { title: "Panel" };

export default async function Pagina() {
  const { sesion, datos } = await datosPortal();
  const soluciones = fuenteDatos() === "mock"
    ? SOLUCION_DEMO
    : (Object.fromEntries(TIPOS.map((t) => [t.k, ""])) as Record<TipoFalla, string>);
  return (
    <Panel
      datos={{
        ahora: datos.ahora,
        usuario: sesion.usuario.nombre,
        tiendas: datos.tiendas.filter((t) => t.activa).map(({ id, nombre, mall, zona, equipos }) => ({ id, nombre, mall, zona, equipos })),
        tiendaPrueba: datos.tiendaPrueba,
        tickets: datos.tickets,
        soluciones,
      }}
    />
  );
}
