import { Suspense } from "react";
import { Sidebar } from "@/components/sidebar";
import { ToastProvider } from "@/components/toast";
import { Topbar } from "@/components/topbar";
import { exigirSesion } from "@/lib/auth";
import { SLA_HORAS } from "@/lib/catalogos";
import { tiene } from "@/lib/permisos";
import { abierto } from "@/lib/format";
import { listarNotificaciones, listarTickets, listarTiendas } from "@/lib/repo";
import { getSucursal } from "@/lib/sucursal";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { usuario, permisos } = await exigirSesion();
  const sucursal = await getSucursal();
  const [tickets, tiendas, notificaciones] = await Promise.all([listarTickets(), listarTiendas(), listarNotificaciones()]);
  const abiertos = tickets.filter(abierto);
  const opciones = [
    { n: "Todas las tiendas", meta: `${tiendas.length} locales` },
    ...tiendas.map((t) => ({ n: t.n, meta: `${abiertos.filter((x) => x.tiendaN === t.n).length} abiertos` })),
  ];

  return (
    <ToastProvider>
      <div className="flex min-h-screen bg-bg text-ink">
        <Suspense fallback={<div className="w-[228px] bg-side max-[900px]:hidden" />}>
          <Sidebar nAbiertos={abiertos.length} nVencidos={abiertos.filter((t) => t.hrs > SLA_HORAS).length} sla={SLA_HORAS} admin={tiene(permisos, "admin.ver")} />
        </Suspense>
        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar sucursal={sucursal} opciones={opciones} notifs={notificaciones} user={{ nombre: usuario.nombre, iniciales: usuario.iniciales, rol: usuario.rol }} />
          <main className="min-w-0 flex-1 px-[22px] pt-[22px] pb-10">{children}</main>
        </div>
      </div>
    </ToastProvider>
  );
}
