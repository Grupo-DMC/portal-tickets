import type { Metadata } from "next";
import { PageHead } from "@/components/ui";
import { exigirAdmin } from "@/lib/auth";
import { SLA_HORAS } from "@/lib/catalogos";
import { DOMINIOS_PENDIENTES } from "@/lib/data/pendientes";
import { esquema } from "@/lib/db/esquema";
import { enProduccion, fuenteDatos, problemasDeEntorno } from "@/lib/env";

export const metadata: Metadata = { title: "Administración · Sistema" };
export const dynamic = "force-dynamic";

function esquemasVigentes(): string | null {
  try {
    return `tecnico: ${esquema("tecnico")} · clientes: ${esquema("clientes")} · seguridad: ${esquema("seguridad")}`;
  } catch {
    return null;
  }
}

export default async function AdminSistema() {
  await exigirAdmin();
  const fuente = fuenteDatos();
  // Solo NOMBRES de lo que falta, nunca valores: esta pantalla no muestra secretos ni el host de la base.
  const problemas = problemasDeEntorno();
  const esquemas = fuente === "db" ? esquemasVigentes() : null;

  const filas: [string, string][] = [
    ["Fuente de datos", fuente === "db" ? "SQL Server (solo lectura)" : "Datos de demostración (en memoria)"],
    ["Entorno", enProduccion ? "Producción" : "Desarrollo"],
    ["Ventana de respuesta (SLA)", `${SLA_HORAS} horas por reporte`],
    ...(fuente === "db" ? ([["Esquemas", esquemas ?? "Configuración inválida: revisa DB_SCHEMA*"]] as [string, string][]) : []),
  ];

  return (
    <>
      <PageHead kicker="Administración DMC · Plataforma" title="Estado del sistema" />

      <div className="grid grid-cols-2 items-start gap-3 max-[1100px]:grid-cols-1">
        <section className="panel px-[18px] py-4">
          <div className="mb-3.5"><h5 className="sec-title">Configuración vigente</h5></div>
          <dl className="m-0 flex flex-col gap-2.5 text-[13px]">
            {filas.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4"><dt className="text-mute">{k}</dt><dd className="m-0 text-right text-ink-2">{v}</dd></div>
            ))}
          </dl>
          <div className="mt-4 border-t border-line-2 pt-3">
            <div className="mb-1.5 text-[11px] tracking-[.08em] text-mute-2 uppercase">Variables de entorno</div>
            {problemas.length === 0 ? (
              <p className="m-0 text-[13px] text-[#1f6b45]">Completas.</p>
            ) : (
              <ul className="m-0 list-disc pl-5 text-[12.5px] text-[#a3312b]">{problemas.map((p) => <li key={p}>{p}</li>)}</ul>
            )}
          </div>
        </section>

        <section className="panel px-[18px] py-4">
          <div className="mb-1.5"><h5 className="sec-title">Datos por conectar</h5></div>
          <p className="mb-3 text-[12.5px] text-mute">
            Dominios sin tabla confirmada en la base: con <code>DATA_SOURCE=db</code> salen vacíos. El detalle y lo que falta confirmar está en <code>docs/DATOS_PENDIENTES.md</code>.
          </p>
          <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
            {DOMINIOS_PENDIENTES.map((d) => <li key={d} className="tag tag-neutral">{d}</li>)}
          </ul>
          {fuente === "mock" && <p className="mt-3 mb-0 text-[12px] text-mute-2">Con datos de demostración estos dominios sí tienen valores de ejemplo.</p>}
        </section>
      </div>
    </>
  );
}
