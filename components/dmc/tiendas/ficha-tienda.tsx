"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { plural } from "@/lib/dmc/formato";
import type { Ficha } from "@/lib/dmc/tiendas";
import { NuevaSolicitud, useNuevaSolicitud, type DatosSolicitud } from "../solicitud/nueva-solicitud";
import { useResumenRapido, type DatosResumen } from "../tickets/resumen-rapido";

// Ficha de la tienda (#tienda-{id}). Pestañas, filtro por equipo y "mostrar
// más" son solo de vista: los datos llegan completos y calculados del servidor.

const P = {
  izq: "M15 6l-6 6 6 6", der: "M9 6l6 6-6 6", store: "M3 9l1.5-5h15L21 9M4 9v11h16V9M3 9h18M9 20v-6h6v6",
  pin: "M12 21s-7-6.2-7-11a7 7 0 1 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  plus: "M12 5v14M5 12h14", check: "M5 12l5 5 9-10", alert: "M12 3 2 20h20L12 3zM12 10v4M12 17h.01",
  vis: "M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z",
  antena: "M12 12h.01M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8",
  tel: "M5 4h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
};
const Ic = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

export function FichaTienda({ f, solicitud, resumen }: { f: Ficha; solicitud: DatosSolicitud; resumen: DatosResumen }) {
  const router = useRouter();
  const ns = useNuevaSolicitud();
  const rr = useResumenRapido(resumen);
  const [tab, setTab] = useState<"todo" | "vis" | "rep">("todo");
  const [eq, setEq] = useState("");
  const [lim, setLim] = useState(25);
  useEffect(() => { document.title = `${f.nombre} · Tickets DMC`; }, [f.nombre]);

  const pasaEq = (h: Ficha["historial"][number]) => !eq || h.serie === eq;
  const nVis = f.historial.filter((h) => h.k === "vis" && pasaEq(h)).length;
  const nTk = f.historial.filter((h) => h.k === "tk" && pasaEq(h)).length;
  const ev = f.historial.filter((h) => pasaEq(h) && (tab === "todo" || (tab === "vis" ? h.k === "vis" : h.k === "tk")));
  const shown = ev.slice(0, lim);
  // Como el prototipo: el ticket abre su resumen; desde ahí se va al detalle.
  const ver = (id: string) => { if (!rr.ver(id)) router.push(`/portal/tickets/${id}`); };
  const elegirEq = (s: string) => { setEq(eq === s ? "" : s); setLim(25); };
  const fmx = Math.max(1, ...f.fallas.map((x) => x.v));

  let mesPrevio = "";
  return (
    <>
      <div className="td-top">
        <Link href="/portal/tiendas" className="td-back"><Ic d={P.izq} />Tiendas</Link>
        <div className="td-nav">
          <span>{f.nav.pos + 1} de {f.nav.total}</span>
          <button type="button" className="ibtn" disabled={!f.nav.prev} aria-label="Tienda anterior" onClick={() => f.nav.prev && router.push(`/portal/tiendas/${encodeURIComponent(f.nav.prev)}`)}><Ic d={P.izq} /></button>
          <button type="button" className="ibtn" disabled={!f.nav.next} aria-label="Tienda siguiente" onClick={() => f.nav.next && router.push(`/portal/tiendas/${encodeURIComponent(f.nav.next)}`)}><Ic d={P.der} /></button>
        </div>
      </div>
      <header className="td-hero">
        <div className="td-hero-t">
          <div>
            <p className="td-eyebrow">Tienda {f.empresa}</p>
            <h1>{f.nombre}<span className={`ti-est ${f.est[0]}`}>{f.est[1]}</span></h1>
            <div className="td-chips">
              {f.mall ? <span className="td-chip"><Ic d={P.store} />{f.mall}</span> : <span className="td-chip">Tienda de calle</span>}
              {f.zona && <span className="td-chip"><Ic d={P.pin} />{f.zona}</span>}
              <span className="td-chip">{f.nEquipos} equipos EAS</span>
            </div>
          </div>
          <div className="td-act">
            <Link className="btn-out" href={`/portal/tickets?tienda=${encodeURIComponent(f.id)}`}>Ver sus tickets</Link>
            {solicitud.puede && <button type="button" className="btn-pri" onClick={() => ns.abrir({ tienda: f.id })}><Ic d={P.plus} />Nueva solicitud</button>}
          </div>
        </div>
        <div className="tid-stats">
          {f.stats.map(([l, v, s, c]) => <div key={l}><span>{l}</span><b className={c ? `c-${c}` : undefined}>{v}</b><small>{s}</small></div>)}
        </div>
      </header>

      <div className="td-grid">
        <section className="td-box" aria-labelledby="tidHT">
          <div className="td-box-h">
            <h2 id="tidHT">Historial de la tienda</h2>
            <span>{eq ? <>Equipo {eq} · <button type="button" className="lnk" style={{ fontSize: 12 }} onClick={() => setEq("")}>ver todo</button></> : "Intervenciones de DMC y reportes de la tienda"}</span>
          </div>
          <div className="us-tabs tid-tabs" role="tablist">
            {([["todo", "Todo", nVis + nTk], ["vis", "Intervenciones", nVis], ["rep", "Reportes", nTk]] as const).map(([k, n, c]) => (
              <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setLim(25); }}>{n} <b>{c}</b></button>
            ))}
          </div>
          <ol className="tid-feed">
            {shown.length === 0 && <li className="rp-empty">No hay registros con este filtro.</li>}
            {shown.map((x) => {
              const cab = x.mes !== mesPrevio;
              mesPrevio = x.mes;
              const enMes = cab ? ev.filter((y) => y.mes === x.mes) : [];
              const a = enMes.filter((y) => y.k === "vis").length, b = enMes.length - a;
              return (
                <FilaHist key={`${x.k}${x.k === "vis" ? x.folio : x.id}`} cab={cab ? { txt: f.meses[x.mes], a, b } : null} x={x} ver={ver} />
              );
            })}
          </ol>
          {ev.length > shown.length && <div className="tid-more"><button type="button" className="btn-out sm" onClick={() => setLim(lim + 25)}>Mostrar más ({ev.length - shown.length})</button></div>}
        </section>

        <aside className="td-side" aria-label="Datos de la tienda">
          <div className="tid-next">
            <small>Próxima visita de DMC</small>
            {f.prox ? <><b>{f.prox.titulo}</b><p>{f.prox.sub}</p><span className="cd">{f.prox.cuenta}</span></> : <><b>Sin visitas programadas</b><p>{f.sinProx}</p></>}
          </div>
          <div className="td-card">
            <h3>Equipos{eq && <button type="button" className="lnk" onClick={() => setEq("")}>Quitar filtro</button>}</h3>
            <div className="tid-eqs">
              {f.equipos.length === 0 && <p className="td-hist-none" style={{ margin: 0 }}>Sin equipos registrados.</p>}
              {f.equipos.map((e) => (
                <button key={e.serie} type="button" className="tid-eqb" aria-pressed={eq === e.serie} title="Filtrar el historial por este equipo" onClick={() => elegirEq(e.serie)}>
                  <span className="ic"><Ic d={P.antena} /></span>
                  <b>{e.tipo}</b><span>{e.sub}</span>
                  <em className={e.rep ? "bad" : ""}><strong>{e.n12}</strong>{e.rep ? `${e.rep} ${plural(e.rep, "repetida", "repetidas")}` : `${plural(e.n12, "falla", "fallas")} 12 m`}</em>
                </button>
              ))}
            </div>
          </div>
          <div className="td-card">
            <h3>Fallas en 12 meses</h3>
            {f.fallas.length ? (
              <ul className="tid-fa">
                {f.fallas.map((x) => (
                  <li key={x.n}><span><i style={{ background: x.c }} />{x.n}</span><b>{x.v}</b><span className="tr"><i style={{ width: `${(x.v / fmx) * 100}%`, background: x.c }} /></span></li>
                ))}
              </ul>
            ) : <p className="td-hist-none" style={{ margin: 0 }}>Sin fallas en los últimos 12 meses.</p>}
          </div>
          <div className="td-card">
            <h3>Encargado de tienda</h3>
            {f.encargado ? (
              <div className="td-p">
                <span className="av">{f.encargado.nombre.split(/\s+/).slice(0, 2).map((x) => x[0]).join("").toUpperCase()}</span>
                <div><b>{f.encargado.nombre}</b><span>{f.encargado.telTxt}</span></div>
                {f.encargado.tel && <a className="td-call" href={`tel:+56${f.encargado.tel}`} aria-label={`Llamar a ${f.encargado.nombre}`}><Ic d={P.tel} /></a>}
              </div>
            ) : <p className="td-hist-none" style={{ margin: 0 }}>Sin encargado asignado en el portal.</p>}
          </div>
        </aside>
      </div>
      {rr.hoja}
      {solicitud.puede && <NuevaSolicitud datos={solicitud} estado={ns.estado} onCerrar={ns.cerrar} />}
    </>
  );
}

function FilaHist({ x, cab, ver }: { x: Ficha["historial"][number]; cab: { txt: string; a: number; b: number } | null; ver: (id: string) => void }) {
  return (
    <>
      {cab && (
        <li className="tid-mes">{cab.txt}<span>{[cab.a ? `${cab.a} ${plural(cab.a, "intervención", "intervenciones")}` : "", cab.b ? `${cab.b} ${plural(cab.b, "reporte", "reportes")}` : ""].filter(Boolean).join(" · ")}</span></li>
      )}
      {x.k === "vis" ? (
        <li className={`tid-ev vis${x.prev ? " prev" : ""}`}>
          <span className="tid-ic"><Ic d={x.prev ? P.check : P.vis} /></span>
          <div>
            <h4>{x.tipo}<small>{x.folio}</small></h4>
            {x.res && <p>{x.res}</p>}
            <div className="who"><span>{x.quien}</span>{x.ticket ? <button type="button" onClick={() => ver(x.ticket!)}>Por {x.ticket}</button> : <span>Mantención programada</span>}</div>
          </div>
          <div className="dt"><b>{x.dia}</b>{x.hora}</div>
        </li>
      ) : (
        <li className="tid-ev tk">
          <span className="tid-ic"><Ic d={P.alert} /></span>
          <div>
            <h4><button type="button" className="lk" onClick={() => ver(x.id)}>{x.id}</button><small>{x.tipos}</small></h4>
            <p>{x.desc}</p>
            <div className="who">
              <span className={`pill st-${x.estado}`} style={{ height: 20, fontSize: 11 }}>{x.estadoN}</span>
              <span className={`sla-p ${x.sla.cls}`} style={{ height: 20, fontSize: 11 }}>{x.sla.txt}</span>
              <span>{x.autor}</span>
              <button type="button" onClick={() => ver(x.id)}>Ver resumen</button>
            </div>
          </div>
          <div className="dt"><b>{x.dia}</b>{x.hora}</div>
        </li>
      )}
    </>
  );
}
