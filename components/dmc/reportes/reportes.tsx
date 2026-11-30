"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { dmy, plural } from "@/lib/dmc/formato";
import type { analizar, informesMensuales, FiltrosRp, ClaveOrdenRp } from "@/lib/dmc/reportes";
import { PERIODOS } from "@/lib/dmc/reportes";
import { Menu } from "../controles";
import { useToast } from "../toast";

// Reportes (#reportes). El servidor calcula todo a partir de la URL
// (?per=&zona=&tienda=&orden=); esta pantalla solo cambia la URL y descarga.

type Analisis = ReturnType<typeof analizar>;
type Mes = ReturnType<typeof informesMensuales>[number];

const DL = "M12 4v11M7 10l5 5 5-5M4 20h16";
const Ic = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);
const IcArch = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

function aQs(f: FiltrosRp, c: Partial<FiltrosRp> = {}) {
  const x = { ...f, ...c };
  const p = new URLSearchParams();
  if (x.per !== 6) p.set("per", String(x.per));
  if (x.zona) p.set("zona", x.zona);
  if (x.tienda) p.set("tienda", x.tienda);
  if (x.orden !== "n" || x.dir !== "desc") p.set("orden", `${x.orden}:${x.dir}`);
  if (x.todas) p.set("todas", "1");
  return p.toString();
}

export function Reportes({ a, meses }: { a: Analisis; meses: Mes[] }) {
  const router = useRouter();
  const toast = useToast();
  const [pendiente, transicion] = useTransition();
  const f = a.f;
  const ir = (c: Partial<FiltrosRp>) => transicion(() => router.push(`/portal/reportes${aQs(f, c) ? `?${aQs(f, c)}` : ""}`, { scroll: false }));
  const bajar = (qs: string, aviso: string) => { window.location.assign(new URL(`/portal/reportes/exportar?${qs}`, window.location.href).toString()); toast(aviso); };
  const filtroTxt = [f.tienda ? a.tiendasZ.find((t) => t.id === f.tienda)?.nombre : "", f.zona].filter(Boolean).join(", ") || "todas las tiendas";
  const ordenar = (k: ClaveOrdenRp) => ir({ orden: k, dir: f.orden === k ? (f.dir === "asc" ? "desc" : "asc") : k === "sla" ? "asc" : "desc" });
  const ariaSort = (k: ClaveOrdenRp) => (f.orden === k ? (f.dir === "asc" ? "ascending" : "descending") : undefined);
  const LIM = 8;
  const filas = f.todas ? a.filas : a.filas.slice(0, LIM);

  const slaCelda = (v: number | null) => (
    <span className="rp-sla">
      <span className="tr"><i style={{ width: `${v ?? 0}%`, background: v == null ? "var(--track)" : v >= 90 ? "var(--s-ok)" : v >= 70 ? "var(--amber-bar)" : "var(--s-bad)" }} /></span>
      <span className={`rp-pct ${v == null ? "na" : v >= 90 ? "ok" : v >= 70 ? "mid" : "low"}`}>{v == null ? "—" : `${v}%`}</span>
    </span>
  );
  const dur = (h: number | null) => {
    if (h == null) return "—";
    if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
    const t = Math.round(h);
    if (t < 24) return `${t}h`;
    return t % 24 ? `${Math.floor(t / 24)}d ${t % 24}h` : `${Math.floor(t / 24)}d`;
  };

  return (
    <>
      <div className="ph">
        <div><h1 className="tl-h1">Reportes</h1><p className="tl-sub">Cómo está funcionando el servicio EAS en tus tiendas.</p></div>
      </div>

      <section className="rp-blk" aria-labelledby="rpInfT">
        <div className="rp-blk-h"><div><h2 id="rpInfT">Informes mensuales</h2><p>Todas las tiendas. Descárgalos para tus reuniones.</p></div></div>
        <div className="rp-meses">
          {meses.map((m) => (
            <div key={m.clave} className={m.cur ? "rp-mes cur" : "rp-mes"}>
              {m.cur && <span className="tag">En curso</span>}
              <h4>{m.nombre}<small>{m.anio}</small></h4>
              <p><span>{m.n} {plural(m.n, "ticket", "tickets")}</span><span className={`rp-pct ${m.cls}`}>{m.txt}</span></p>
              <div className="rp-mes-b">
                <button type="button" aria-label={`Descargar PDF de ${m.nombre.toLowerCase()}`} disabled={!m.n} onClick={() => bajar(`informe=mes&mes=${m.clave}&formato=pdf`, `Generando el informe de ${m.nombre.toLowerCase()}`)}><Ic d={DL} />PDF</button>
                <button type="button" aria-label={`Descargar Excel de ${m.nombre.toLowerCase()}`} disabled={!m.n} onClick={() => bajar(`informe=mes&mes=${m.clave}&formato=csv`, `${m.n} ${plural(m.n, "ticket exportado", "tickets exportados")}`)}><Ic d={DL} />Excel</button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="rp-blk" aria-labelledby="rpAnT" aria-busy={pendiente} style={pendiente ? { opacity: 0.6, transition: "opacity .15s" } : undefined}>
        <div className="rp-blk-h">
          <div><h2 id="rpAnT">Análisis del período</h2><p>{a.rangoTxt}</p></div>
          <Menu idMenu="mnRpExp" claseBoton="btn-pri" boton={<><IcArch d={DL} />Exportar análisis<svg className="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ color: "#fff" }} aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg></>}>
            {(cerrar) => (
              <>
                <div className="menu-h">Con el período y filtros elegidos</div>
                <button type="button" className="menu-i" onClick={() => { cerrar(); bajar(`informe=tiendas&${aQs(f)}`, `Resumen de ${a.filas.length} ${plural(a.filas.length, "tienda", "tiendas")} exportado`); }}><IcArch d="M6 3h8l4 4v14H6zM14 3v4h4M9 13l3 4M12 13l-3 4" />Resumen por tienda (.csv)</button>
                <button type="button" className="menu-i" onClick={() => { cerrar(); bajar(`informe=tickets&${aQs(f)}`, `${a.metricas.n} ${plural(a.metricas.n, "ticket exportado", "tickets exportados")}`); }}><IcArch d="M6 3h8l4 4v14H6zM14 3v4h4M9 13l3 4M12 13l-3 4" />Todos los tickets (.csv)</button>
                <button type="button" className="menu-i" onClick={() => { cerrar(); bajar(`informe=analisis&formato=pdf&${aQs(f)}`, `Generando el informe en PDF (${f.per} meses, ${filtroTxt})`); }}><IcArch d="M6 3h8l4 4v14H6zM14 3v4h4M9 15h6M9 18h4" />Informe en PDF</button>
              </>
            )}
          </Menu>
        </div>

        <div className="card rp-bar">
          <div className="seg rp-per" role="radiogroup" aria-label="Período">
            {PERIODOS.map((n) => <button key={n} type="button" role="radio" aria-checked={f.per === n} onClick={() => ir({ per: n })}>{n} meses</button>)}
          </div>
          <label className="sr" htmlFor="rpZona">Zona</label>
          <select className="input rp-sel" id="rpZona" value={f.zona} onChange={(e) => ir({ zona: e.target.value, tienda: "" })}>
            <option value="">Todas las zonas</option>
            {a.zonas.map((z) => <option key={z}>{z}</option>)}
          </select>
          <label className="sr" htmlFor="rpTienda">Tienda</label>
          <select className="input rp-sel" id="rpTienda" value={f.tienda} onChange={(e) => ir({ tienda: e.target.value })}>
            <option value="">{f.zona ? "Todas las tiendas de la zona" : "Todas las tiendas"}</option>
            {a.tiendasZ.map((t) => <option key={t.id} value={t.id}>{t.nombre}</option>)}
          </select>
        </div>

        <div className="tk-kpis rp-kpis">
          {a.kpis.map((k) => (
            <div key={k.l} className={k.alerta ? "tk-k alert" : "tk-k"}>
              <span className="tk-k-l">{k.l}</span><span className="tk-k-v">{k.v}</span><span className="tk-k-s">{k.s}</span>
              <span className={`tk-d ${k.d.cls}`}>{k.d.cls === "neu" ? k.d.txt : <>{k.d.txt.replace(" vs. período anterior", "")} <em>vs. período anterior</em></>}</span>
            </div>
          ))}
        </div>

        <div className="rp-grid">
          <article className="card">
            <div className="card-h"><h3>Cumplimiento por mes</h3><span className="sub">% resuelto dentro de 48 h</span></div>
            <div className="rp-leg"><span><i style={{ background: "var(--s-ok)" }} />A tiempo</span><span><i style={{ background: "var(--s-bad)" }} />Fuera de plazo</span><span><i style={{ background: "var(--s-pend)" }} />Abiertos en plazo</span></div>
            <ul className="rp-ms">
              {a.sla.map((d) => (
                <li key={`${d.m}${d.anio}`} tabIndex={0} aria-label={`${d.nombre}: ${d.ok} a tiempo, ${d.bad} fuera de plazo, ${d.pend} abiertos en plazo`} title={`${d.nombre} ${d.anio}${d.cur ? " (en curso)" : ""}: a tiempo ${d.ok} · fuera de plazo ${d.bad} · abiertos en plazo ${d.pend}`}>
                  <span className="m"><b>{d.m}{d.cur ? "*" : ""}</b><small>{d.anio}</small></span>
                  <span className="rp-st">{d.n > 0 && <><i style={{ flex: d.ok, background: "var(--s-ok)" }} /><i style={{ flex: d.bad, background: "var(--s-bad)" }} /><i style={{ flex: d.pend, background: "var(--s-pend)" }} /></>}</span>
                  <span className="v"><b className={`c-${d.cls}`}>{d.txt}</b><small>{d.n} {plural(d.n, "ticket", "tickets")}</small></span>
                </li>
              ))}
            </ul>
          </article>
          <article className="card">
            <div className="card-h"><h3>Por zona</h3><span className="sub">Toca una zona para filtrar</span></div>
            <ul className="rp-zonas">
              {a.porZona.length === 0 && <li className="rp-empty">Sin zonas registradas.</li>}
              {a.porZona.map((r) => (
                <li key={r.z}>
                  <button type="button" className={f.zona === r.z ? "on" : ""} aria-pressed={f.zona === r.z} onClick={() => ir({ zona: f.zona === r.z ? "" : r.z, tienda: "" })}>
                    <span><b>{r.z}</b><small>{r.n} {plural(r.n, "ticket", "tickets")} · {r.tiendas} {plural(r.tiendas, "tienda", "tiendas")}</small></span>
                    <span className={`rp-pct ${r.cls}`} title="Resueltos a tiempo">{r.txt}</span>
                    <span className="tr"><i style={{ width: `${r.w}%` }} /></span>
                  </button>
                </li>
              ))}
            </ul>
          </article>
          <article className="card">
            <div className="card-h"><h3>Fallas más frecuentes</h3><span className="sub">Toca una para ver sus tickets</span></div>
            <ul className="rp-fa">
              {a.fallas.length === 0 && <li className="rp-empty">Sin tickets en el período.</li>}
              {a.fallas.map((r) => (
                <li key={r.k}>
                  <button type="button" onClick={() => router.push(r.href)}>
                    <span className="h"><i style={{ background: r.c }} />{r.n}</span><span className="n">{r.v}<small>{r.p}%</small></span>
                    <span className="tr"><i style={{ width: `${r.w}%`, background: r.c }} /></span>
                    <span className="s">{f.tienda ? `${r.v} ${plural(r.v, "vez", "veces")} en esta tienda` : <>Más en <b>{r.top?.[0]}</b> ({r.top?.[1]}) · {r.tiendas} {plural(r.tiendas, "tienda afectada", "tiendas afectadas")}</>}</span>
                  </button>
                </li>
              ))}
            </ul>
          </article>
          <article className="card">
            <div className="card-h"><h3>Equipos que vuelven a fallar</h3><span className="sub">{a.nRep} {plural(a.nRep, "equipo", "equipos")}</span></div>
            <ul className="rp-rep">
              {a.reps.length === 0 && <li className="rp-empty">Ningún equipo volvió a fallar dentro de 30 días.</li>}
              {a.reps.map((r) => (
                <li key={r.serie}>
                  <button type="button" title="Ver los tickets de este equipo" onClick={() => router.push(`/portal/tickets?q=${encodeURIComponent(r.serie)}`)}>
                    <span className="ic">{r.rep}</span><b>{r.equipo}</b><span>{r.tienda} · {r.serie}</span>
                    <em><strong>{r.rep} {plural(r.rep, "repetida", "repetidas")}</strong>{r.n} {plural(r.n, "falla", "fallas")} · última {dmy(r.ultima)}</em>
                  </button>
                </li>
              ))}
            </ul>
            <p className="foot">Repetida: el mismo equipo vuelve a fallar dentro de 30 días después de una solución.</p>
          </article>
        </div>

        <article className="card rp-tcard">
          <div className="card-h"><h3>Detalle por tienda</h3><span className="sub">Toca una tienda para ver sus tickets</span></div>
          <table className="rp-tbl">
            <colgroup><col /><col style={{ width: 110 }} /><col style={{ width: 220 }} /><col style={{ width: 130 }} /><col style={{ width: 200 }} /><col style={{ width: 130 }} /></colgroup>
            <thead><tr>
              <th>Tienda</th>
              <th className="n"><button type="button" className="th-s" aria-sort={ariaSort("n")} onClick={() => ordenar("n")}>Tickets</button></th>
              <th><button type="button" className="th-s" aria-sort={ariaSort("sla")} onClick={() => ordenar("sla")}>A tiempo</button></th>
              <th className="n"><button type="button" className="th-s" aria-sort={ariaSort("res")} onClick={() => ordenar("res")}>Resolución</button></th>
              <th>Falla más común</th>
              <th className="n"><button type="button" className="th-s" aria-sort={ariaSort("rep")} onClick={() => ordenar("rep")}>Repetidas</button></th>
            </tr></thead>
            <tbody>
              {filas.length === 0 && <tr><td colSpan={6} className="rp-empty">Sin tiendas con ese filtro.</td></tr>}
              {filas.map((r) => (
                <tr key={r.id} tabIndex={0} aria-label={`Ver tickets de ${r.nombre}`} onClick={() => router.push(r.href)}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); router.push(r.href); } }}>
                  <td className="rp-t"><b><Link href={`/portal/tiendas/${encodeURIComponent(r.id)}`} onClick={(e) => e.stopPropagation()} style={{ color: "inherit", textDecoration: "none" }} title="Ver la ficha de la tienda">{r.nombre}</Link></b><small>{r.lugar}</small></td>
                  <td className="n rp-num" data-l="Tickets"><b>{r.n}</b><small>{r.abiertos ? `${r.abiertos} ${plural(r.abiertos, "abierto", "abiertos")}` : "Al día"}</small></td>
                  <td className="c-sla" data-l="Resueltos a tiempo">{slaCelda(r.sla)}</td>
                  <td className="n" data-l="Resolución">{dur(r.res)}</td>
                  <td className="c-tf" data-l="Falla más común">{r.top ? <span className="rp-tf"><i style={{ background: r.top.c }} /><span>{r.top.n}</span><small>{r.top.v}</small></span> : "—"}</td>
                  <td className="n" data-l="Repetidas">{r.rep ? <span className="rp-pct low">{r.rep}</span> : <span style={{ color: "var(--grey)" }}>—</span>}</td>
                </tr>
              ))}
            </tbody>
            {a.total && (
              <tfoot>
                <tr>
                  <td className="rp-t"><b>Total</b><small>{a.filas.length} tiendas</small></td>
                  <td className="n rp-num" data-l="Tickets"><b>{a.total.n}</b><small>{a.total.abiertos} {plural(a.total.abiertos, "abierto", "abiertos")}</small></td>
                  <td className="c-sla" data-l="Resueltos a tiempo">{slaCelda(a.total.sla)}</td>
                  <td className="n" data-l="Resolución">{dur(a.total.res)}</td>
                  <td className="c-tf" />
                  <td className="n" data-l="Repetidas">{a.total.rep}</td>
                </tr>
              </tfoot>
            )}
          </table>
          {a.filas.length > LIM && (
            <div className="rp-more"><button type="button" className="lnk" onClick={() => ir({ todas: !f.todas })}>{f.todas ? "Mostrar menos" : `Ver las ${a.filas.length} tiendas`}</button></div>
          )}
        </article>
      </section>
    </>
  );
}
