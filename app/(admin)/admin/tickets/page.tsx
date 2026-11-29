import type { Metadata } from "next";
import Link from "next/link";
import { EstadoTag, PageHead, PrioDot } from "@/components/ui";
import { FILTROS_COLA, buscarTickets, colaDeTickets, contarPorFiltro, filtroDe } from "@/lib/admin";
import { exigirAdmin } from "@/lib/auth";
import { slaInfo } from "@/lib/format";
import { listarTickets } from "@/lib/repo";

export const metadata: Metadata = { title: "Administración · Cola de tickets" };
export const dynamic = "force-dynamic";

type Params = { filtro?: string; q?: string };

export default async function AdminCola({ searchParams }: { searchParams: Promise<Params> }) {
  await exigirAdmin();
  const sp = await searchParams;
  const filtro = filtroDe(sp.filtro);
  const q = typeof sp.q === "string" ? sp.q.slice(0, 80) : "";
  const todos = buscarTickets(await listarTickets(), q);
  const cuentas = contarPorFiltro(todos);
  const filas = colaDeTickets(todos, filtro);
  const href = (f: string, conQ = true) => {
    const p = new URLSearchParams();
    if (f !== "abiertos") p.set("filtro", f);
    if (conQ && q) p.set("q", q);
    const s = p.toString();
    return s ? `/admin/tickets?${s}` : "/admin/tickets";
  };

  return (
    <>
      <PageHead kicker="Administración DMC · Operación" title="Cola de tickets" />

      <div className="mb-3 flex flex-wrap items-center gap-2" role="tablist" aria-label="Filtro de la cola">
        {FILTROS_COLA.map((f) => (
          <Link key={f.clave} href={href(f.clave)} role="tab" aria-selected={filtro === f.clave}
            className={`rounded-lg border px-3 py-1.5 text-[12.5px] ${filtro === f.clave ? "border-accent text-accent-300" : "border-line-2 text-ink-3"}`}>
            {f.etiqueta} <span className="ml-1 text-mute-2">{cuentas[f.clave]}</span>
          </Link>
        ))}
        {q && <Link href={href(filtro, false)} className="btn btn-ghost !text-[12.5px]">Quitar búsqueda «{q}»</Link>}
      </div>

      <section className="panel overflow-hidden">
        {filas.length === 0 ? (
          <p className="px-4 py-10 text-center text-[13px] text-mute">No hay tickets que coincidan con este filtro.</p>
        ) : (
          <div className="overflow-x-auto"><table className="table text-[13px]">
            <thead><tr><th className="!pl-4">Ticket</th><th>Tienda</th><th>Equipo</th><th>Prioridad</th><th>Estado</th><th>Técnico</th><th>Antigüedad</th><th className="!pr-4">SLA</th></tr></thead>
            <tbody>
              {filas.map((t) => {
                const s = slaInfo(t);
                return (
                  <tr key={t.id}>
                    <td className="!pl-4"><Link href={`/tickets/${t.id}`} className="text-ink">{t.id}</Link><div className="text-[11px] text-mute-2">{t.tipo}</div></td>
                    <td className="text-ink-2">{t.tiendaN}</td>
                    <td className="text-mute">{t.modelo}<div className="text-[11px] text-mute-3">{t.eq}</div></td>
                    <td><PrioDot prio={t.prio} /></td>
                    <td><EstadoTag est={t.est} small /></td>
                    <td className={t.est === "Nuevo" ? "text-[#85570c]" : "text-ink-2"}>{t.tec}</td>
                    <td className="text-mute">{t.antig}</td>
                    <td className="!pr-4"><span className="tag" style={{ background: s.bg, color: s.fg }}>{s.txt}</span></td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        )}
      </section>
      <p className="mt-2 text-[11.5px] text-mute-3">Ordenados por urgencia: primero lo vencido, luego por prioridad y antigüedad.</p>
    </>
  );
}
