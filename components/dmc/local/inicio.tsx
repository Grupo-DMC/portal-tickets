import Link from "next/link";
import type { Inicio } from "@/lib/dmc/local";
import { hrefReportes } from "@/lib/dmc/local";
import { Ic, P } from "./ic";
import { TarjetaEnCurso } from "./piezas";

// Inicio del portal de tienda (lpInicio del prototipo). Todo llega calculado del servidor.

const ANTENA = "M12 12h.01M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8";

export function InicioLocal({ d }: { d: Inicio }) {
  return (
    <>
      <h1 className="lp-h1">{d.saludo}, {d.nombre}</h1>
      <p className="lp-sub">{d.tienda}{d.lugar ? ` · ${d.lugar}` : ""}</p>
      <div className="lp-hero">
        <Link className="lp-cta" href="/local/reportar">
          <div>
            <small>¿Algo no funciona?</small>
            <b>Reporta una falla en menos de un minuto</b>
          </div>
          <span className="go"><Ic d={P.mas} />Reportar falla</span>
        </Link>
        <div className="lp-eqs">
          <h3>Tus equipos<small>{d.nEquipos} en la tienda</small></h3>
          {d.equipos.map((e) => (
            <div className="lp-eq" key={e.serie}>
              <span className="ic"><Ic d={ANTENA} /></span>
              <b>{e.tipo}</b>
              <span>{e.ubic}</span>
              <em><span className={`lp-st ${e.estado}`}>{e.estadoN}</span></em>
            </div>
          ))}
          {!d.equipos.length && <p className="lp-empty">Aún no hay equipos registrados en esta tienda.</p>}
        </div>
      </div>
      <div className="lp-kpis">
        <Link className="lp-k lp-k-go" href={hrefReportes({ per: "mes" })} title="Ver los reportes de este mes">
          <span>Reportes este mes</span><b>{d.mes}</b><small>{d.en12} en 12 meses</small>
          <i className="lp-k-ar"><Ic d={P.flecha} /></i>
        </Link>
        <Link className="lp-k lp-k-go" href={hrefReportes({ tab: "abiertos", per: "todo" })} title="Ver los reportes en curso">
          <span>En curso</span><b style={{ color: d.abiertos ? "var(--amber)" : "var(--green)" }}>{d.abiertos}</b>
          <small>{d.abiertos ? "DMC los está atendiendo" : "Todo al día"}</small>
          <i className="lp-k-ar"><Ic d={P.flecha} /></i>
        </Link>
        <div className="lp-k"><span>Solucionados a tiempo</span><b className={`c-${d.sla.cls}`}>{d.sla.txt}</b><small>dentro de 48 h</small></div>
        <div className="lp-k"><span>DMC toma tu reporte en</span><b>{d.asignacion}</b><small>promedio, 12 meses</small></div>
      </div>
      <div className="lp-grid">
        <section className="lp-card">
          <h3>En curso<small><Link className="lnk" href={hrefReportes({})}>Ver todos mis reportes</Link></small></h3>
          {d.enCurso.length ? d.enCurso.map((t) => <TarjetaEnCurso key={t.id} t={t} />) : <p className="lp-empty">No tienes reportes abiertos. Todo funcionando.</p>}
        </section>
        <div>
          <div className="lp-next">
            <small>Próxima visita de DMC</small>
            {d.proxima ? (
              <>
                <b>{d.proxima.titulo}</b>
                <p>{d.proxima.sub}</p>
              </>
            ) : (
              <>
                <b>Sin visita programada</b>
                <p>Si necesitas una revisión, escríbele a soporte.</p>
              </>
            )}
          </div>
          <section className="lp-card">
            <h3>Soporte DMC<small><Link className="lnk" href="/local/soporte">Abrir chat</Link></small></h3>
            {d.ultimo ? (
              <Link className="lp-msgp" href="/local/soporte">
                <span className="av">{d.ultimo.de === "dmc" ? "DMC" : "Tú"}</span>
                <div>
                  <b style={{ fontSize: 13 }}>{d.ultimo.autor}</b> <small style={{ color: "var(--muted)" }}>· {d.ultimo.cuando}</small>
                  <p>{d.ultimo.txt}</p>
                </div>
              </Link>
            ) : (
              <p className="lp-empty">Aún no hay mensajes. Escríbele a la mesa de ayuda desde Soporte.</p>
            )}
          </section>
        </div>
      </div>
    </>
  );
}
