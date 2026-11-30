import type { Metadata } from "next";
import { SeccionPendiente } from "@/components/dmc/ui";

export const metadata: Metadata = { title: "Reportes" };

export default function Pagina() {
  return <SeccionPendiente titulo="Reportes" volverA="/portal" />;
}
