import type { Metadata } from "next";
import { SeccionPendiente } from "@/components/dmc/ui";

export const metadata: Metadata = { title: { absolute: "Bandeja · Mesa de ayuda DMC" } };

export default function Pagina() {
  return <SeccionPendiente titulo="Bandeja" volverA="/mesa" volverTexto="Volver a la bandeja" />;
}
