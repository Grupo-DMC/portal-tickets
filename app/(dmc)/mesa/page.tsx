import type { Metadata } from "next";
import { BandejaMesa } from "@/components/dmc/mesa/bandeja";
import { SinConexion } from "@/components/dmc/ui";
import { exigirAdmin } from "@/lib/auth";
import { leerFiltrosMesa, vistaBandeja, type Consulta } from "@/lib/dmc/mesa";
import { leerFicha, leerMesa, oSinConexion } from "@/lib/dmc/servidor/mesa";
import { programarCierre } from "@/lib/dmc/servidor/mesa-cierre";

export const metadata: Metadata = { title: { absolute: "Bandeja · Mesa de ayuda DMC" } };

export default async function Pagina({ searchParams }: { searchParams: Promise<Consulta> }) {
  const consulta = await searchParams;
  const leido = await oSinConexion(async () => {
    await exigirAdmin();
    const d = await leerMesa();
    return { vista: vistaBandeja(d, leerFiltrosMesa(consulta)), ficha: await leerFicha(d, consulta) };
  });
  if (!leido) return <SinConexion />;
  // Después de responder: guarda como cerrados los resueltos que ya cumplieron 72 h.
  programarCierre();
  return <BandejaMesa vista={leido.v.vista} ficha={leido.v.ficha} />;
}
