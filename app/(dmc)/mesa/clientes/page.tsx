import type { Metadata } from "next";
import { SeccionPendiente } from "@/components/dmc/ui";

export const metadata: Metadata = { title: "Clientes" };

export default function Pagina() {
  return <SeccionPendiente titulo="Clientes" volverA="/mesa" volverTexto="Volver a la bandeja" />;
}
