import { AdminSidebar } from "@/components/admin-sidebar";
import { AdminTopbar } from "@/components/admin-topbar";
import { ToastProvider } from "@/components/toast";
import { exigirAdmin } from "@/lib/auth";
import { tiene } from "@/lib/permisos";
import { vencido } from "@/lib/admin";
import { abierto } from "@/lib/format";
import { listarTickets } from "@/lib/repo";

// Panel de administración de DMC. El layout NO basta como guarda (no se vuelve a
// ejecutar al navegar entre páginas): cada página llama también a exigirAdmin().
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const { usuario, permisos } = await exigirAdmin();
  const tickets = await listarTickets();
  const abiertos = tickets.filter(abierto);

  return (
    <ToastProvider>
      <div className="flex min-h-screen bg-bg text-ink">
        <AdminSidebar nAbiertos={abiertos.length} nVencidos={abiertos.filter((t) => vencido(t)).length} puedeUsuarios={tiene(permisos, "admin.usuarios")} />
        <div className="flex min-w-0 flex-1 flex-col">
          <AdminTopbar user={{ nombre: usuario.nombre, iniciales: usuario.iniciales, rol: usuario.rol }} />
          <main className="min-w-0 flex-1 px-[22px] pt-[22px] pb-10">{children}</main>
        </div>
      </div>
    </ToastProvider>
  );
}
