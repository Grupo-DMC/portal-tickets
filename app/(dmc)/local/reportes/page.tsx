import type { Metadata } from "next";
import { SeccionPendiente } from "@/components/dmc/ui";

export const metadata: Metadata = { title: "Mis reportes" };

export default function Pagina() {
  return <SeccionPendiente titulo="Mis reportes" volverA="/local" volverTexto="Volver al inicio" />;
}
