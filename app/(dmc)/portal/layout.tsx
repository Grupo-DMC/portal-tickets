import { BarraVista } from "@/components/dmc/barra-vista";
import { ShellCliente } from "@/components/dmc/shell-cliente";
import { SinConexion } from "@/components/dmc/ui";
import { esBaseNoDisponible } from "@/lib/db/errores";
import { contexto } from "@/lib/dmc/portal";
import { datosPortalVista } from "@/lib/dmc/servidor/datos";
import { rutaFoto } from "@/lib/dmc/servidor/foto";
import { hayLogo } from "@/lib/dmc/servidor/logo";
import { abierto, esPrueba } from "@/lib/dmc/tickets";

export default async function LayoutPortal({ children }: { children: React.ReactNode }) {
  // Solo cuentas de cliente; el encargado de tienda va a /local y el personal DMC a /mesa.
  // Cada página lo vuelve a exigir: el layout no corre en cada navegación.
  // Con «Ver como cliente» (mesa de ayuda) lee los datos de ese cliente, solo lectura.
  let leido: Awaited<ReturnType<typeof datosPortalVista>>;
  try {
    leido = await datosPortalVista();
  } catch (err) {
    // La base no responde: mensaje claro (el detalle ya quedó en el log del servidor).
    if (esBaseNoDisponible(err)) return <SinConexion />;
    throw err;
  }
  const { sesion, datos, vista } = leido;
  // El logo es un adorno: si no se puede leer, se muestra la inicial.
  const logo = await hayLogo(sesion.clienteId).catch(() => false);
  const { usuario } = sesion;
  // En la vista no hay cuenta: sin foto.
  const foto = vista ? undefined : await rutaFoto({ cuentaId: usuario.idReal, clienteId: sesion.clienteId }).catch(() => undefined);
  // En la vista, el cliente va en la dirección del logo para que el navegador no reuse el de otro.
  const urlLogo = vista ? `/api/empresa/logo?c=${sesion.clienteId}` : "/api/empresa/logo";
  const c = contexto(datos);
  return (
    <ShellCliente
      usuario={{ nombre: usuario.nombre, detalle: [usuario.cargo || usuario.rol, datos.empresa.nombre].filter(Boolean).join(" · "), foto }}
      empresa={{ nombre: datos.empresa.nombre, rut: datos.empresa.rut || undefined, logo: logo ? urlLogo : undefined }}
      abiertos={datos.tickets.filter((t) => abierto(t, datos.ahora) && !esPrueba(t, c.nombreTienda(t.tienda))).length}
      tiendas={datos.tiendas.filter((t) => t.activa).length}
    >
      {vista && <BarraVista vista={vista} />}
      {children}
    </ShellCliente>
  );
}
