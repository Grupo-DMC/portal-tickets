import type { Metadata } from "next";
import { SoporteLocal } from "@/components/dmc/local/soporte";
import { telefonoSoporte } from "@/lib/env";
import { conversacionSoporte, reportesDeSoporte } from "@/lib/dmc/local";
import { leerMensajes } from "@/lib/dmc/servidor/soporte";
import { datosTiendaVista } from "@/lib/dmc/servidor/tienda";

export const metadata: Metadata = { title: "Soporte" };

type Props = { searchParams: Promise<Record<string, string | string[] | undefined>> };

export default async function Pagina({ searchParams }: Props) {
  const t = await datosTiendaVista();
  if (t.sinSucursal) return null;
  const sp = await searchParams;
  const msgs = t.chat ? await leerMensajes(t.alcance) : [];
  return (
    <SoporteLocal
      chat={t.chat}
      lineas={conversacionSoporte(msgs, t.datos.ahora)}
      hayNuevos={t.sinLeer > 0}
      soloLectura={!!t.vista}
      reportes={reportesDeSoporte(t.datos, String(t.elegida.id))}
      tab={sp.sop === "otros" ? "otros" : "abiertos"}
      telefono={telefonoSoporte()}
      nombre={t.sesion.usuario.nombre}
    />
  );
}
