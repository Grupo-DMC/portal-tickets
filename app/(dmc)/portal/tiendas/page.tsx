import type { Metadata } from "next";
import { SeccionPendiente } from "@/components/dmc/ui";

export const metadata: Metadata = { title: "Tiendas" };

export default function Pagina() {
  return <SeccionPendiente titulo="Tiendas" volverA="/portal" />;
}
