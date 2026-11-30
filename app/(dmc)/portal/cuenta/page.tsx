import type { Metadata } from "next";
import { SeccionPendiente } from "@/components/dmc/ui";

export const metadata: Metadata = { title: "Mi cuenta" };

export default function Pagina() {
  return <SeccionPendiente titulo="Mi cuenta" volverA="/portal" />;
}
