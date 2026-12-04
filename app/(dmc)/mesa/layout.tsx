import type { Metadata } from "next";
import { ShellMesa } from "@/components/dmc/shell-mesa";
import { SinConexion } from "@/components/dmc/ui";
import { exigirAdmin } from "@/lib/auth";
import { contadoresMenu } from "@/lib/dmc/mesa";
import { leerMesa, oSinConexion } from "@/lib/dmc/servidor/mesa";
import { contarSoporteSinLeer } from "@/lib/dmc/servidor/mesa-soporte";

export const metadata: Metadata = { title: { default: "Bandeja · Mesa de ayuda DMC", template: "%s · Mesa de ayuda DMC" } };

export default async function LayoutMesa({ children }: { children: React.ReactNode }) {
  // Solo personal de DMC. Cada página y cada acción lo vuelve a exigir: el layout
  // no se ejecuta de nuevo al navegar entre ellas.
  const leido = await oSinConexion(async () => {
    const { usuario } = await exigirAdmin();
    const datos = await leerMesa();
    // El contador del chat es un adorno del menú: si falla, la mesa sigue funcionando.
    const soporte = await contarSoporteSinLeer().catch(() => null);
    return { usuario, datos, soporte };
  });
  if (!leido) return <SinConexion />;
  const { usuario, datos, soporte } = leido.v;
  return (
    <ShellMesa
      usuario={{ nombre: usuario.nombre, cargo: usuario.cargo || usuario.rol }}
      {...contadoresMenu(datos)}
      soporte={soporte ?? 0}
    >
      {children}
    </ShellMesa>
  );
}
