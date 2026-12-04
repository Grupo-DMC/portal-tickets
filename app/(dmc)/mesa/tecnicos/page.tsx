import type { Metadata } from "next";
import { TecnicosMesa } from "@/components/dmc/mesa/tecnicos";
import { SinConexion } from "@/components/dmc/ui";
import { exigirAdmin } from "@/lib/auth";
import { vistaTecnicos, type Consulta } from "@/lib/dmc/mesa";
import { leerFicha, leerMesa, oSinConexion } from "@/lib/dmc/servidor/mesa";
import { programarCierre } from "@/lib/dmc/servidor/mesa-cierre";

export const metadata: Metadata = { title: "Técnicos" };

export default async function Pagina({ searchParams }: { searchParams: Promise<Consulta> }) {
  const consulta = await searchParams;
  const leido = await oSinConexion(async () => {
    await exigirAdmin();
    const d = await leerMesa();
    return { vista: vistaTecnicos(d), ficha: await leerFicha(d, consulta) };
  });
  if (!leido) return <SinConexion />;
  programarCierre();
  return <TecnicosMesa vista={leido.v.vista} ficha={leido.v.ficha} />;
}
