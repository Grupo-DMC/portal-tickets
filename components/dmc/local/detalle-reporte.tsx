import type { DetalleReporte } from "@/lib/dmc/local";
import { Ic, P } from "./ic";
import { ColumnaReporte } from "./columna-reporte";

// Detalle del reporte (lpTicket del prototipo): avance, conversación sin notas internas,
// "Sí, funciona" / "No, sigue fallando" y "Volver a reportar esta falla".

export function DetalleReporteLocal({ d }: { d: DetalleReporte }) {
  const x = d.datos;
  return (
    <div className="lp-sgrid" style={{ marginTop: 12 }}>
      <ColumnaReporte d={d} />
      <aside>
        <section className="lp-card">
          <h3>Detalle</h3>
          <dl className="rs-rows">
            <div><dt>Reportado</dt><dd>{x.reportado}<small>{x.reportadoPor}</small></dd></div>
            {x.desde && <div><dt>Desde</dt><dd>{x.desde}</dd></div>}
            <div><dt>Urgencia</dt><dd><span className="prio"><i style={{ background: x.urgencia.c }} />{x.urgencia.n}</span></dd></div>
            <div><dt>Técnico</dt><dd>{x.tecnico ?? <span style={{ color: "var(--amber)" }}>Por asignar</span>}</dd></div>
            <div><dt>Recibe</dt><dd>{x.recibe.nombre}{x.recibe.tel && <small>+56 {x.recibe.tel}</small>}</dd></div>
          </dl>
        </section>
        <section className="lp-card">
          <h3>Lo que reportaste</h3>
          <p className="rs-q">{d.desc}</p>
          {d.adjuntos.length > 0 && (
            <div className="td-files" style={{ margin: "12px 0 0" }}>
              {d.adjuntos.map((a) => <span key={a}><Ic d={P.file} />{a}</span>)}
            </div>
          )}
        </section>
      </aside>
    </div>
  );
}
