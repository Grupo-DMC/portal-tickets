import type { Metadata } from "next";
import { CabeceraSoporte, SoporteMesa } from "@/components/dmc/mesa/soporte";
import { SinConexion } from "@/components/dmc/ui";
import { exigirAdmin } from "@/lib/auth";
import { uno, type Consulta } from "@/lib/dmc/mesa";
import { lineasSoporte, listaConversaciones, type ConversacionAbierta } from "@/lib/dmc/mesa-soporte";
import { leerAhora, oSinConexion } from "@/lib/dmc/servidor/mesa";
import { hayChatMesa, leerConversacion, leerConversaciones } from "@/lib/dmc/servidor/mesa-soporte";

export const metadata: Metadata = { title: "Soporte" };

export default async function Pagina({ searchParams }: { searchParams: Promise<Consulta> }) {
  const consulta = await searchParams;
  const leido = await oSinConexion(async () => {
    const { usuario } = await exigirAdmin();
    if (!(await hayChatMesa())) return null;
    const [ahora, conversaciones] = await Promise.all([leerAhora(), leerConversaciones()]);
    const pedida = uno(consulta, "tienda");
    const c = conversaciones.find((x) => String(x.sucursalId) === pedida);
    let abierta: ConversacionAbierta | null = null;
    if (c) {
      const msgs = await leerConversacion(c.sucursalId, usuario.idReal);
      abierta = {
        sucursalId: c.sucursalId, tienda: c.tienda, cliente: c.cliente, sinLeer: c.sinLeer,
        lineas: lineasSoporte(msgs, ahora), ultimoId: msgs.at(-1)?.id ?? 0,
      };
    }
    return { items: listaConversaciones(conversaciones, ahora), abierta };
  });
  if (!leido) return <SinConexion />;
  if (!leido.v) {
    return (
      <>
        <CabeceraSoporte />
        <section className="ad-card">
          <div className="lp-rp-empty">
            <p>El chat de soporte todavía no está disponible: falta la tabla tickets.soporte_mensaje en la base (sql/007).</p>
          </div>
        </section>
      </>
    );
  }
  return <SoporteMesa items={leido.v.items} abierta={leido.v.abierta} />;
}
