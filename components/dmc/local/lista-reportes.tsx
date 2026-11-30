import Link from "next/link";
import { Fragment } from "react";
import { hrefReportes, type ListaReportes } from "@/lib/dmc/local";
import { plural } from "@/lib/dmc/formato";
import { BuscadorReportes, SelectorPeriodo } from "./buscador";
import { Ic, P } from "./ic";
import { FilaReporteLocal } from "./piezas";

// Mis reportes (lpTickets del prototipo): resumen que filtra, búsqueda, período, lista
// agrupada por mes y "ver más". Los filtros viven en la dirección (?tab=&per=&q=&lim=).

export function ListaReportesLocal({ d, tienda }: { d: ListaReportes; tienda: string }) {
  const { f } = d;
  return (
    <>
      <div className="lp-list-h">
        <div>
          <h1 className="lp-h1">Mis reportes</h1>
          <p className="lp-sub">Todo lo que {tienda} le ha reportado a DMC. Toca un reporte para ver su avance o escribirle a DMC.</p>
        </div>
        <Link className="btn-pri" href="/local/reportar"><Ic d={P.mas} />Reportar falla</Link>
      </div>
      <div className="lp-rp-sum">
        {d.resumen.map((k) => (
          <Link key={k.k} href={hrefReportes({ ...f, tab: k.k, lim: 20 })} className={`lp-rp-k${f.tab === k.k ? " on" : ""}`} aria-pressed={f.tab === k.k} replace scroll={false}>
            <span>{k.l}</span>
            <b className={k.n && k.color ? `c-${k.color}` : undefined}>{k.n}</b>
            <small>{k.sub}</small>
          </Link>
        ))}
      </div>
      <section className="lp-rp">
        <div className="lp-rp-tools">
          <BuscadorReportes valor={f.q} tab={f.tab} per={f.per} />
          <SelectorPeriodo tab={f.tab} per={f.per} q={f.q} />
        </div>
        <div className="lp-rp-head">
          <b>{d.titulo}</b>
          <span>{d.total} {plural(d.total, "reporte", "reportes")}</span>
          {d.hayFiltros && <Link className="lnk" href="/local/reportes" replace scroll={false}>Quitar filtros</Link>}
        </div>
        {d.grupos.length ? (
          <ul className="lp-rp-list">
            {d.grupos.map((g) => (
              <Fragment key={g.clave}>
                <li className="lp-rp-m"><span>{g.etiqueta}</span><small>{g.n} {plural(g.n, "reporte", "reportes")}</small></li>
                {g.filas.map((fila) => <li key={fila.id}><FilaReporteLocal t={fila} /></li>)}
              </Fragment>
            ))}
          </ul>
        ) : (
          <div className="lp-rp-empty"><span><Ic d={P.check} /></span><p>{d.vacio}</p></div>
        )}
        {d.restan > 0 && (
          <div className="lp-rp-more">
            <Link className="btn-out" href={hrefReportes({ ...f, lim: f.lim + 20 })} replace scroll={false}>
              Ver {d.siguientes} más <small>· quedan {d.restan}</small>
            </Link>
          </div>
        )}
      </section>
    </>
  );
}
