"use client";

import Link from "next/link";
import { CARGA_MAXIMA } from "@/lib/dmc/catalogos";
import { FILTROS_MESA, aQueryMesa, type vistaTecnicos } from "@/lib/dmc/mesa";
import type { FichaPedida } from "@/lib/dmc/mesa-ficha";
import { Icono } from "../iconos";
import { PillSla } from "../ui";
import { PanelFicha } from "./ficha";
import { useFicha } from "./usar";

// Técnicos: carga de trabajo para repartir mejor los tickets nuevos.

export function TecnicosMesa({ vista, ficha }: { vista: ReturnType<typeof vistaTecnicos>; ficha: FichaPedida | null }) {
  const panel = useFicha("/mesa/tecnicos", ficha);
  return (
    <>
      <div className="ad-h">
        <div>
          <p className="ad-eye">Mesa de ayuda</p>
          <h1>Técnicos</h1>
          <p className="ad-sub">
            Carga de trabajo de cada técnico, para repartir mejor los tickets nuevos.
            {vista.libres.length > 0 && <> Con menos carga ahora: <b>{vista.libres.join(", ")}</b> ({vista.minimo}).</>}
          </p>
        </div>
      </div>
      {vista.tarjetas.length === 0 ? (
        <section className="ad-card"><div className="lp-rp-empty"><span><Icono nombre="tecnicos" /></span><p>No hay técnicos activos registrados.</p></div></section>
      ) : (
        <div className="ad-tecs">
          {vista.tarjetas.map((t) => (
            <section key={t.id} className="ad-tec">
              <header>
                <span className="av">{t.iniciales}</span>
                <div>
                  <h2>{t.nombre}</h2>
                  <p><span className={`lp-st ${t.situacion.clase}`}>{t.situacion.etiqueta}</span> {t.situacion.detalle}</p>
                </div>
              </header>
              <div className="ad-tec-load">
                <div><span>Carga</span><b>{t.carga} de {CARGA_MAXIMA}</b></div>
                <i className={t.lleno ? "ad-load full" : "ad-load"}><i style={{ width: `${t.ancho}%` }} /></i>
              </div>
              <p className="ad-tec-cap">Últimos 30 días</p>
              <dl className="ad-tec-st">
                <div><dt>Resueltos</dt><dd>{t.resueltos}</dd></div>
                <div><dt>A tiempo</dt><dd className={t.sla.cls ? `c-${t.sla.cls}` : undefined}>{t.sla.txt}</dd></div>
                <div><dt>Promedio</dt><dd>{t.promedio}</dd></div>
              </dl>
              <div className="ad-tec-l">
                {t.tickets.length ? t.tickets.map((k) => (
                  <button key={k.id} type="button" className="ad-mini" onClick={() => panel.abrir(k.id)}>
                    <span><b>{k.id}</b><small>{k.sub}</small></span>
                    <PillSla clase={k.sla.cls}>{k.sla.txt}</PillSla>
                  </button>
                )) : <p className="ad-none">Sin tickets abiertos.</p>}
              </div>
              <Link className="btn-out sm ad-tec-go" href={`/mesa${aQueryMesa(FILTROS_MESA, { tec: t.id })}`}>
                Ver sus tickets en la bandeja<Icono nombre="flecha" />
              </Link>
            </section>
          ))}
        </div>
      )}
      <PanelFicha folio={panel.folio} ficha={ficha} onCerrar={panel.cerrar} />
    </>
  );
}
