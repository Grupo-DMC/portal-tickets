import type { Metadata } from "next";
import { SeccionPendiente } from "@/components/dmc/ui";

export const metadata: Metadata = { title: { absolute: "Inicio · Portal del local" } };

export default function Pagina() {
  return <SeccionPendiente titulo="Inicio" volverA="/local" volverTexto="Volver al inicio" />;
}
