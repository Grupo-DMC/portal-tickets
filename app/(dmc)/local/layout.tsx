import type { Metadata } from "next";
import { ShellLocal } from "@/components/dmc/shell-local";
import { SinConexion } from "@/components/dmc/ui";
import { esBaseNoDisponible } from "@/lib/db/errores";
import { datosTienda } from "@/lib/dmc/servidor/tienda";

export const metadata: Metadata = { title: { default: "Portal del local", template: "%s · Portal del local" } };

export default async function LayoutLocal({ children }: { children: React.ReactNode }) {
  // Solo cuentas de tienda (CLIENTE_TIENDA): las demás van a su portal. Cada página lo vuelve a exigir.
  let t: Awaited<ReturnType<typeof datosTienda>>;
  try {
    t = await datosTienda();
  } catch (err) {
    if (esBaseNoDisponible(err)) return <SinConexion />;
    throw err;
  }
  const nombre = t.sesion.usuario.nombre;

  // Sin ninguna tienda asignada no se muestra ningún dato: solo cómo pedir acceso.
  if (t.sinSucursal) {
    return (
      <ShellLocal usuario={{ nombre }} tienda={{ nombre: "Portal del local", cliente: "" }} sinTienda>
        <div className="empty-v">
          <h2>Tu cuenta aún no tiene una tienda asignada</h2>
          <p>Para usar el portal necesitamos asociar tu cuenta a una tienda. Contacta a tu ejecutivo de cuenta de DMC y te dejamos todo listo.</p>
        </div>
      </ShellLocal>
    );
  }
  return (
    <ShellLocal
      usuario={{ nombre }}
      tienda={{ nombre: t.elegida.nombre, cliente: t.datos.empresa.nombre }}
      sinLeer={t.sinLeer}
      tiendas={t.tiendas}
      elegida={t.elegida.id}
    >
      {children}
    </ShellLocal>
  );
}
