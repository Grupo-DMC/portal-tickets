import type { Metadata } from "next";
import { ClientesMesa } from "@/components/dmc/mesa/clientes";
import { SinConexion } from "@/components/dmc/ui";
import { exigirAdmin } from "@/lib/auth";
import { vistaClientes } from "@/lib/dmc/mesa";
import { leerMesa, oSinConexion } from "@/lib/dmc/servidor/mesa";
import { programarCierre } from "@/lib/dmc/servidor/mesa-cierre";
import { sucursalesParaVista } from "@/lib/dmc/servidor/vista";

export const metadata: Metadata = { title: "Clientes" };

export default async function Pagina() {
  const leido = await oSinConexion(async () => {
    await exigirAdmin();
    // Las tiendas de cada cliente, para «Ver como tienda». Si no se pueden leer, queda solo «Ver como cliente».
    const [mesa, sucursales] = await Promise.all([leerMesa(), sucursalesParaVista().catch(() => ({}))]);
    return { filas: vistaClientes(mesa), sucursales };
  });
  if (!leido) return <SinConexion />;
  programarCierre();
  return <ClientesMesa filas={leido.v.filas} sucursales={leido.v.sucursales} />;
}
