import { ShellCliente } from "@/components/dmc/shell-cliente";
import { contexto } from "@/lib/dmc/portal";
import { datosPortal } from "@/lib/dmc/servidor/datos";
import { abierto, esPrueba } from "@/lib/dmc/tickets";

export default async function LayoutPortal({ children }: { children: React.ReactNode }) {
  // Solo cuentas de cliente; el encargado de tienda va a /local y el personal DMC a /mesa.
  // Cada página lo vuelve a exigir: el layout no corre en cada navegación.
  const { sesion, datos } = await datosPortal();
  const { usuario } = sesion;
  const c = contexto(datos);
  return (
    <ShellCliente
      usuario={{ nombre: usuario.nombre, detalle: [usuario.cargo || usuario.rol, datos.empresa.nombre].filter(Boolean).join(" · ") }}
      empresa={{ nombre: datos.empresa.nombre, rut: datos.empresa.rut || undefined }}
      abiertos={datos.tickets.filter((t) => abierto(t, datos.ahora) && !esPrueba(t, c.nombreTienda(t.tienda))).length}
      tiendas={datos.tiendas.filter((t) => t.activa).length}
    >
      {children}
    </ShellCliente>
  );
}
