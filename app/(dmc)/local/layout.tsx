import type { Metadata } from "next";
import { BarraVista } from "@/components/dmc/barra-vista";
import { ShellLocal } from "@/components/dmc/shell-local";
import { SinConexion } from "@/components/dmc/ui";
import { esBaseNoDisponible } from "@/lib/db/errores";
import { datosTiendaVista } from "@/lib/dmc/servidor/tienda";

export const metadata: Metadata = { title: { default: "Portal del local", template: "%s · Portal del local" } };

export default async function LayoutLocal({ children }: { children: React.ReactNode }) {
  // Solo cuentas de tienda (CLIENTE_TIENDA): las demás van a su portal. Cada página lo vuelve a exigir.
  // Con «Ver como tienda» (mesa de ayuda) lee los datos de esa tienda, solo lectura.
  let t: Awaited<ReturnType<typeof datosTiendaVista>>;
  try {
    t = await datosTiendaVista();
  } catch (err) {
    if (esBaseNoDisponible(err)) return <SinConexion />;
    throw err;
  }
  const nombre = t.sesion.usuario.nombre;
  const barra = t.vista && <BarraVista vista={t.vista} />;

  // Sin ninguna tienda asignada no se muestra ningún dato: solo cómo pedir acceso.
  if (t.sinSucursal) {
    return (
      <ShellLocal usuario={{ nombre }} tienda={{ nombre: "Portal del local", cliente: "" }} sinTienda>
        {barra}
        {t.vista ? (
          <div className="empty-v">
            <h2>Esta tienda ya no está activa</h2>
            <p>No hay datos que mostrar. Sal de la vista y elige otra tienda desde la mesa de ayuda.</p>
          </div>
        ) : (
          <div className="empty-v">
            <h2>Tu cuenta aún no tiene una tienda asignada</h2>
            <p>Para usar el portal necesitamos asociar tu cuenta a una tienda. Contacta a tu ejecutivo de cuenta de DMC y te dejamos todo listo.</p>
          </div>
        )}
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
      {barra}
      {children}
    </ShellLocal>
  );
}
