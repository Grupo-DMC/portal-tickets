import type { Metadata } from "next";
import Link from "next/link";
import { Aviso, Kpi } from "@/components/admin-ui";
import { EstadoTag, PageHead, PrioDot } from "@/components/ui";
import { cargaPorTecnico, ordenarPorUrgencia, resumenOperacion } from "@/lib/admin";
import { exigirAdmin } from "@/lib/auth";
import { SLA_HORAS } from "@/lib/catalogos";
import { DOMINIOS_PENDIENTES } from "@/lib/data/pendientes";
import { fuenteDatos } from "@/lib/env";
import { abierto, slaInfo } from "@/lib/format";
import { listarTickets, listarTiendas } from "@/lib/repo";

export const metadata: Metadata = { title: "Administración · Resumen" };
export const dynamic = "force-dynamic";

export default async function AdminResumen() {
  await exigirAdmin();
  const [tickets, tiendas] = await Promise.all([listarTickets(), listarTiendas()]);
  const r = resumenOperacion(tickets, tiendas);
  const atencion = ordenarPorUrgencia(tickets.filter(abierto)).slice(0, 8);
  const carga = cargaPorTecnico(tickets);
  const maxCarga = carga[0]?.abiertos ?? 1;
  const conDb = fuenteDatos() === "db";

  return (
    <>
      <PageHead kicker="Administración DMC · Operación" title="Resumen operativo" />

      {conDb && (
        <Aviso titulo="Parte de los datos aún no está conectada a la base">
          Sin tabla confirmada: {DOMINIOS_PENDIENTES.join(", ")}. Hasta entonces los indicadores de tickets y equipos aparecen en cero.{" "}
          <Link href="/admin/sistema">Ver estado del sistema</Link>
        </Aviso>
      )}

      <div className="mb-3.5 grid grid-cols-[repeat(auto-fit,minmax(178px,1fr))] gap-3">
        <Kpi titulo="Tickets abiertos" valor={String(r.abiertos)} detalle={`${r.criticos} crítico(s)`} />
        <Kpi titulo="Fuera de SLA" valor={String(r.vencidos)} detalle={`ventana de ${SLA_HORAS} h superada`} tono={r.vencidos ? "bad" : "ok"} />
        <Kpi titulo="Sin asignar" valor={String(r.sinAsignar)} detalle="esperan técnico" tono={r.sinAsignar ? "warn" : undefined} />
        <Kpi titulo="En terreno" valor={String(r.enTerreno)} detalle="técnico en el local" />
        <Kpi titulo="Equipos fuera de línea" valor={String(r.equiposFueraDeLinea)} detalle={`de ${r.equipos} en ${r.tiendas} locales`} tono={r.equiposFueraDeLinea ? "warn" : "ok"} />
        <Kpi titulo="Dentro de la ventana" valor={r.cumplimientoSla === null ? "—" : `${r.cumplimientoSla}%`} detalle="de los tickets abiertos" tono={r.cumplimientoSla !== null && r.cumplimientoSla < 80 ? "bad" : undefined} />
      </div>

      <div className="grid grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)] items-start gap-3 max-[1100px]:grid-cols-1">
        <section className="panel overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3.5">
            <h5 className="sec-title">Requieren atención</h5>
            <Link href="/admin/tickets" className="btn btn-ghost !text-[12.5px]">Ver la cola completa</Link>
          </div>
          {atencion.length === 0 ? (
            <p className="px-4 pb-6 text-[13px] text-mute">No hay tickets abiertos.</p>
          ) : (
            <div className="overflow-x-auto"><table className="table text-[13px]">
              <thead><tr><th className="!pl-4">Ticket</th><th>Tienda</th><th>Prioridad</th><th>Estado</th><th className="!pr-4">SLA</th></tr></thead>
              <tbody>
                {atencion.map((t) => {
                  const s = slaInfo(t);
                  return (
                    <tr key={t.id}>
                      <td className="!pl-4"><Link href={`/tickets/${t.id}`} className="text-ink">{t.id}</Link><div className="text-[11px] text-mute-2">{t.tipo}</div></td>
                      <td className="text-ink-2">{t.tiendaN}</td>
                      <td><PrioDot prio={t.prio} /></td>
                      <td><EstadoTag est={t.est} small /></td>
                      <td className="!pr-4"><span className="tag" style={{ background: s.bg, color: s.fg }}>{s.txt}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table></div>
          )}
        </section>

        <section className="panel px-4 py-3.5">
          <div className="mb-3.5"><h5 className="sec-title">Carga por técnico</h5></div>
          {carga.length === 0 ? (
            <p className="text-[13px] text-mute">Ningún técnico tiene tickets abiertos.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col gap-3 p-0">
              {carga.map((c) => (
                <li key={c.tecnico}>
                  <div className="mb-1 flex items-baseline justify-between gap-2 text-[12.5px]">
                    <span className="truncate text-ink-2">{c.tecnico}</span>
                    <span className="text-mute">{c.abiertos}{c.vencidos > 0 && <span className="ml-1.5 text-[#a3312b]">· {c.vencidos} vencido(s)</span>}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-line-2"><div className="h-full rounded-full bg-accent" style={{ width: `${(100 * c.abiertos) / maxCarga}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
