import type { Metadata } from "next";
import { SeccionPendiente } from "@/components/dmc/ui";

export const metadata: Metadata = { title: "Reportar falla" };

export default function Pagina() {
  return <SeccionPendiente titulo="Reportar falla" volverA="/local" volverTexto="Volver al inicio" />;
}
