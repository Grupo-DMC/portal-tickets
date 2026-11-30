import type { Metadata } from "next";
import { SeccionPendiente } from "@/components/dmc/ui";

export const metadata: Metadata = { title: "Soporte" };

export default function Pagina() {
  return <SeccionPendiente titulo="Soporte" volverA="/local" volverTexto="Volver al inicio" />;
}
