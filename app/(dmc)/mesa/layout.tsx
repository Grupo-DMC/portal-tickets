import type { Metadata } from "next";
import { ShellMesa } from "@/components/dmc/shell-mesa";
import { exigirAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: { default: "Bandeja · Mesa de ayuda DMC", template: "%s · Mesa de ayuda DMC" } };

export default async function LayoutMesa({ children }: { children: React.ReactNode }) {
  // Solo personal de DMC. Las páginas de la FASE 6 deben comprobarlo cada una:
  // el layout no se vuelve a ejecutar al navegar entre ellas.
  const { usuario } = await exigirAdmin();
  return <ShellMesa usuario={{ nombre: usuario.nombre }}>{children}</ShellMesa>;
}
