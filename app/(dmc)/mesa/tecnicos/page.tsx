import type { Metadata } from "next";
import { SeccionPendiente } from "@/components/dmc/ui";

export const metadata: Metadata = { title: "Técnicos" };

export default function Pagina() {
  return <SeccionPendiente titulo="Técnicos" volverA="/mesa" volverTexto="Volver a la bandeja" />;
}
