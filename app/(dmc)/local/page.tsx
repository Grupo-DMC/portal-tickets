import type { Metadata } from "next";
import { InicioLocal } from "@/components/dmc/local/inicio";
import { armarInicio, type UltimoMensaje } from "@/lib/dmc/local";
import { datosTiendaVista } from "@/lib/dmc/servidor/tienda";
import { leerMensajes } from "@/lib/dmc/servidor/soporte";

export const metadata: Metadata = { title: { absolute: "Inicio · Portal del local" } };

export default async function Pagina() {
  const t = await datosTiendaVista();
  if (t.sinSucursal) return null;
  const msgs = t.chat ? await leerMensajes(t.alcance) : [];
  const ult = msgs.at(-1);
  const ultimo: UltimoMensaje | null = ult ? { de: ult.de, autor: ult.autor, fecha: ult.fecha, txt: ult.txt } : null;
  const d = armarInicio(t.datos, String(t.elegida.id), t.sesion.usuario.nombre, ultimo);
  if (!d) return null;
  return <InicioLocal d={d} />;
}
