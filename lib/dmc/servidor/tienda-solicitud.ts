import "server-only";
import type { Sesion } from "@/lib/auth";
import { subidaDirecta } from "@/lib/adjuntos/almacen";
import { tiene } from "@/lib/permisos";
import type { DatosCliente } from "../portal";
import type { DatosSolicitud } from "@/components/dmc/solicitud/nueva-solicitud";

// Lo que necesita «Nueva solicitud» en las páginas del portal del cliente: las tiendas
// activas del alcance (ya recortadas por datosPortal), si se sube directo a R2 y si la
// cuenta tiene permiso. La ruta vuelve a comprobar todo.

export function datosSolicitud(sesion: Sesion, datos: DatosCliente): DatosSolicitud {
  return {
    tiendas: datos.tiendas.filter((t) => t.activa).map(({ id, nombre, mall, zona }) => ({ id, nombre, mall, zona })),
    directa: subidaDirecta(),
    puede: tiene(sesion.permisos, "tickets.crear"),
  };
}
