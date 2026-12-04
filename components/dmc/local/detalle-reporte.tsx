import type { DetalleReporte } from "@/lib/dmc/local";
import { ListaAdjuntos } from "../adjuntos";
import { ColumnaReporte } from "./columna-reporte";

// Detalle del reporte (lpTicket del prototipo): avance, conversación sin notas internas,
// "Sí, funciona" / "No, sigue fallando" y "Volver a reportar esta falla".

/** `soloLectura`: un admin mirando con «Ver como tienda»; sin escribir, confirmar ni reabrir. */
export function DetalleReporteLocal({ d, soloLectura = false }: { d: DetalleReporte; soloLectura?: boolean }) {
  const x = d.datos;
  return (
    <div className="lp-sgrid" style={{ marginTop: 12 }}>
      <ColumnaReporte d={d} soloLectura={soloLectura} />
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
          <ListaAdjuntos adjuntos={d.adjuntos} />
        </section>
      </aside>
    </div>
  );
}
