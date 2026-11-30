import { ShellCliente } from "@/components/dmc/shell-cliente";
import { SinConexion } from "@/components/dmc/ui";
import { esBaseNoDisponible } from "@/lib/db/errores";
import { contexto } from "@/lib/dmc/portal";
import { datosPortal } from "@/lib/dmc/servidor/datos";
import { hayLogo } from "@/lib/dmc/servidor/logo";
import { abierto, esPrueba } from "@/lib/dmc/tickets";

export default async function LayoutPortal({ children }: { children: React.ReactNode }) {
  // Solo cuentas de cliente; el encargado de tienda va a /local y el personal DMC a /mesa.
  // Cada página lo vuelve a exigir: el layout no corre en cada navegación.
  let leido: Awaited<ReturnType<typeof datosPortal>>;
  try {
    leido = await datosPortal();
  } catch (err) {
    // La base no responde: mensaje claro (el detalle ya quedó en el log del servidor).
    if (esBaseNoDisponible(err)) return <SinConexion />;
    throw err;
  }
  const { sesion, datos } = leido;
  // El logo es un adorno: si no se puede leer, se muestra la inicial.
  const logo = await hayLogo(sesion.clienteId).catch(() => false);
  const { usuario } = sesion;
  const c = contexto(datos);
  return (
    <ShellCliente
      usuario={{ nombre: usuario.nombre, detalle: [usuario.cargo || usuario.rol, datos.empresa.nombre].filter(Boolean).join(" · ") }}
      empresa={{ nombre: datos.empresa.nombre, rut: datos.empresa.rut || undefined, logo: logo ? "/api/empresa/logo" : undefined }}
      abiertos={datos.tickets.filter((t) => abierto(t, datos.ahora) && !esPrueba(t, c.nombreTienda(t.tienda))).length}
      tiendas={datos.tiendas.filter((t) => t.activa).length}
    >
      {children}
    </ShellCliente>
  );
}
