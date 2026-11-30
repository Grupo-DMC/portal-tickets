import type { Metadata } from "next";
import { ShellLocal } from "@/components/dmc/shell-local";
import { exigirSesion } from "@/lib/auth";

export const metadata: Metadata = { title: { default: "Portal del local", template: "%s · Portal del local" } };

export default async function LayoutLocal({ children }: { children: React.ReactNode }) {
  const { usuario } = await exigirSesion();
  // FASE 3: exigir el rol de encargado y leer su tienda y su empresa de la base.
  return (
    <ShellLocal usuario={{ nombre: usuario.nombre }} tienda={{ nombre: "Tienda", cliente: "Empresa" }}>
      {children}
    </ShellLocal>
  );
}
