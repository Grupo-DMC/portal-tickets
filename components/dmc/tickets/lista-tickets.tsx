"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState, useTransition } from "react";
import { PRIOS } from "@/lib/dmc/catalogos";
import type { FilaTicket, GrupoDia } from "@/lib/dmc/filas";
import { plural } from "@/lib/dmc/formato";
import {
  ORDENES, PESTANAS, POR_PAGINA, SITUACIONES, aQuery, quitarChip, type FiltrosLista, type Pestana,
} from "@/lib/dmc/lista";
import { Combo } from "../combo";
import { SelectorFechas, aTexto, atajosRango, deTexto } from "../fechas";
import { Icono } from "../iconos";
import { Menu } from "../controles";
import { Sheet } from "../sheet";
import { NuevaSolicitud, useNuevaSolicitud, type DatosSolicitud } from "../solicitud/nueva-solicitud";
import { useToast } from "../toast";

export type PropsLista = {
  filtros: FiltrosLista;
  filas: FilaTicket[];
  /** Por id de ticket, solo si se ordena por fecha. */
  grupos: Record<string, GrupoDia> | null;
  conteos: Record<Pestana, number>;
  total: number;
  vigentes: number;
  enLista: number;
  desde: number;
  pag: number;
  paginas: number;
  ocultos: number;
  chips: [string, string][];
  tiendas: { id: string; nombre: string }[];
  /** 'AAAA-MM-DD': tope del calendario. */
  hoy: string;
  solicitud: DatosSolicitud;
};

const BASE = "/portal/tickets";

export function ListaTickets(p: PropsLista) {
  const router = useRouter();
  const toast = useToast();
  const ns = useNuevaSolicitud();
  const [pendiente, transicion] = useTransition();
  const [q, setQ] = useState(p.filtros.q);
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const buscador = useRef<HTMLInputElement>(null);
  const reloj = useRef<ReturnType<typeof setTimeout>>(undefined);
  const f = p.filtros;

  const ir = (cambios: Partial<FiltrosLista>, reiniciarPagina = true) =>
    transicion(() => router.push(`${BASE}${aQuery(f, { ...(reiniciarPagina ? { pag: 1 } : {}), ...cambios })}`, { scroll: false }));
  const irA = (nuevo: FiltrosLista) => transicion(() => router.push(`${BASE}${aQuery(nuevo)}`, { scroll: false }));

  // La búsqueda de la barra superior no aplica aquí: "/" lleva a la de la lista.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "/" || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? "")) return;
      e.preventDefault();
      e.stopPropagation();
      buscador.current?.focus();
    };
    window.addEventListener("keydown", tecla, true);
    return () => window.removeEventListener("keydown", tecla, true);
  }, []);
  useEffect(() => setQ(p.filtros.q), [p.filtros.q]);

  const buscar = (v: string) => {
    setQ(v);
    clearTimeout(reloj.current);
    reloj.current = setTimeout(() => ir({ q: v.trim() }), 250);
  };

  const ids = p.filas.map((x) => x.id);
  const nSel = ids.filter((id) => sel.has(id)).length;
  const todos = useRef<HTMLInputElement>(null);
  useEffect(() => { if (todos.current) todos.current.indeterminate = nSel > 0 && nSel < ids.length; }, [nSel, ids.length]);
  const alternar = (id: string, on: boolean) => setSel((s) => { const n = new Set(s); if (on) n.add(id); else n.delete(id); return n; });

  const exportar = (formato: "csv" | "pdf", soloSel: boolean) => {
    const n = soloSel ? sel.size : p.enLista;
    if (!n) return toast("No hay tickets para exportar");
    const qs = new URLSearchParams(aQuery(f, { pag: 1 }).slice(1));
    qs.set("formato", formato);
    if (soloSel) qs.set("ids", [...sel].join(","));
    // Descarga de un archivo (route handler), no una navegación entre páginas.
    window.location.assign(new URL(`${BASE}/exportar?${qs}`, window.location.href).toString());
    toast(formato === "csv" ? `${n} ${plural(n, "ticket exportado", "tickets exportados")}` : `Generando el PDF de ${n} ${plural(n, "ticket", "tickets")}`);
  };

  const ordenarPor = (k: FiltrosLista["orden"]) =>
    ir({ orden: k, dir: f.orden === k ? (f.dir === "asc" ? "desc" : "asc") : k === "sla" || k === "id" ? "asc" : "desc" });
  const ariaSort = (k: FiltrosLista["orden"]) => (f.orden === k ? (f.dir === "asc" ? "ascending" : "descending") : undefined);

  const volver = encodeURIComponent(aQuery(f).slice(1));
  const abrir = (id: string) => router.push(`${BASE}/${id}${volver ? `?l=${volver}` : ""}`);

  // p.hoy siempre llega como 'AAAA-MM-DD' desde el servidor.
  const hoy = deTexto(p.hoy) ?? new Date(p.hoy);
  const opTiendas = [{ valor: "", texto: "Todas las tiendas" }, ...p.tiendas.map((t) => ({ valor: t.id, texto: t.nombre }))];
  const opOrden = ORDENES.map(([v, n]) => ({ valor: v, texto: n }));
  const opFilas = POR_PAGINA.map((n) => ({ valor: String(n), texto: String(n) }));

  let ultimo = "";
  const hayFiltros = p.chips.length > 0 || f.tab !== "todos" || !!f.q;

  return (
    <>
      <div className="ph">
        <div>
          <h1 className="tl-h1">Tickets</h1>
          <p className="tl-sub">
            {p.total.toLocaleString("es-CL")} {plural(p.total, "ticket registrado", "tickets registrados")} · {p.vigentes} {plural(p.vigentes, "vigente", "vigentes")}
          </p>
        </div>
        <div className="ph-act tl-act">
          <Menu idMenu="mnExp" boton={<><Icono nombre="descargar" grosor={1.8} />Exportar<Icono nombre="abajo" className="chev" /></>}>
            {(cerrar) => (
              <>
                <div className="menu-h">{sel.size ? `Exporta los ${sel.size} seleccionados` : `Exporta los ${p.enLista} de la lista`}</div>
                <button type="button" className="menu-i" onClick={() => { cerrar(); exportar("csv", sel.size > 0); }}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3h8l4 4v14H6zM14 3v4h4M9 13l3 4M12 13l-3 4" /></svg>Excel (.csv)
                </button>
                <button type="button" className="menu-i" onClick={() => { cerrar(); exportar("pdf", sel.size > 0); }}>
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3h8l4 4v14H6zM14 3v4h4M9 15h6M9 18h4" /></svg>PDF
                </button>
              </>
            )}
          </Menu>
          {p.solicitud.puede && (
            <button type="button" className="btn-pri" onClick={() => ns.abrir({ tienda: f.tienda || undefined })}>
              <Icono nombre="mas" grosor={2.2} />Nueva solicitud
            </button>
          )}
        </div>
      </div>

      <article className="card tl-card" aria-busy={pendiente} style={pendiente ? { opacity: 0.6, transition: "opacity .15s" } : undefined}>
        <div className="tl-bar">
          <div className="us-tabs" role="tablist" aria-label="Estado del ticket">
            {PESTANAS.map(([k, n]) => (
              <button key={k} type="button" role="tab" aria-selected={f.tab === k} onClick={() => ir({ tab: k })}>
                {n} <b>{p.conteos[k]}</b>
              </button>
            ))}
          </div>
          <div className="tl-tools">
            <label className="srch tl-q">
              <Icono nombre="buscar" />
              <span className="sr">Buscar en la lista</span>
              <input
                ref={buscador} type="search" autoComplete="off" placeholder="Buscar N°, tienda, serie, técnico" value={q}
                onChange={(e) => buscar(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Escape") { setQ(""); ir({ q: "" }); } }}
              />
              <kbd>/</kbd>
            </label>
            <button type="button" className="btn-out tl-fb" aria-controls="shFilt" onClick={() => setFiltrosAbiertos(true)}>
              <Icono nombre="filtros" grosor={1.8} />Filtros{p.chips.length > 0 && <b>{p.chips.length}</b>}
            </button>
          </div>
        </div>

        {p.chips.length > 0 && (
          <div className="tl-chips">
            {p.chips.map(([k, n]) => (
              <button key={k} type="button" className="chip-x" aria-label={`Quitar filtro ${n}`} onClick={() => irA(quitarChip(f, k))}>
                {n} <Icono nombre="cerrar" />
              </button>
            ))}
            {p.chips.length > 1 && (
              <button type="button" className="lnk" style={{ fontSize: 12, marginLeft: 4 }} onClick={() => { setQ(""); irA(quitarChip(f, "__all")); }}>Limpiar todo</button>
            )}
          </div>
        )}

        {sel.size > 0 && (
          <div className="tl-sel">
            <b>{sel.size} {plural(sel.size, "seleccionado", "seleccionados")}</b>
            <button type="button" className="btn-out sm" onClick={() => exportar("csv", true)}><Icono nombre="descargar" />Exportar selección</button>
            <button type="button" className="lnk" onClick={() => setSel(new Set())}>Quitar selección</button>
          </div>
        )}

        <table className="tl-tbl">
          <thead>
            <tr>
              <th className="c-chk">
                <input
                  ref={todos} type="checkbox" aria-label="Seleccionar los tickets de esta página"
                  checked={ids.length > 0 && nSel === ids.length}
                  onChange={(e) => setSel((s) => { const n = new Set(s); for (const id of ids) { if (e.target.checked) n.add(id); else n.delete(id); } return n; })}
                />
              </th>
              <th><button type="button" className="th-s" aria-sort={ariaSort("id")} onClick={() => ordenarPor("id")}>Ticket</button></th>
              <th>Tienda y equipo</th>
              <th className="c-tec">Técnico</th>
              <th className="c-pri"><button type="button" className="th-s" aria-sort={ariaSort("prio")} onClick={() => ordenarPor("prio")}>Prioridad</button></th>
              <th><button type="button" className="th-s" aria-sort={ariaSort("creado")} onClick={() => ordenarPor("creado")}>Creado</button></th>
              <th><button type="button" className="th-s" aria-sort={ariaSort("sla")} onClick={() => ordenarPor("sla")}>SLA</button></th>
              <th>Estado</th>
              <th className="c-go"><span className="sr">Abrir</span></th>
            </tr>
          </thead>
          <tbody>
            {p.filas.length === 0 && (
              <tr>
                <td colSpan={9} className="tl-empty">
                  <b>Ningún ticket coincide</b>Prueba con otra búsqueda o{" "}
                  {hayFiltros
                    ? <button type="button" className="lnk" onClick={() => { setQ(""); irA(quitarChip(f, "__all")); }}>limpia los filtros</button>
                    : "crea una nueva solicitud"}.
                </td>
              </tr>
            )}
            {p.filas.map((t) => {
              const g = p.grupos?.[t.id];
              const cabecera = g && g.clave !== ultimo;
              if (g) ultimo = g.clave;
              const marcado = sel.has(t.id);
              return (
                <Fragment key={t.id}>
                  {cabecera && (
                    <tr className="grp"><td colSpan={9}>{g.etiqueta}<span>{g.n} {plural(g.n, "ticket", "tickets")}</span></td></tr>
                  )}
                  <tr
                    className={marcado ? "row sel" : "row"} tabIndex={0} aria-label={`Abrir ${t.id}`}
                    onClick={(e) => { if (!(e.target as HTMLElement).closest(".c-chk, a")) abrir(t.id); }}
                    onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); abrir(t.id); } }}
                  >
                    <td className="c-chk"><input type="checkbox" checked={marcado} aria-label={`Seleccionar ${t.id}`} onChange={(e) => alternar(t.id, e.target.checked)} /></td>
                    <td className="c-id">
                      <span className="tl-b id">{t.id}{t.prueba && <> <span className="flag test">Prueba</span></>}</span>
                      <span className="tl-s" title={t.tiposTxt}>
                        <i style={{ background: t.tipoC }} />{t.tipoN}
                        {t.mas > 0 && <> <b style={{ color: "var(--purple)" }}>+{t.mas}</b></>}
                        <span className="inl-pri">· {t.prioN}</span>
                      </span>
                    </td>
                    <td className="c-ti tl-t">
                      <Link className="tl-b" href={`/portal/tiendas/${encodeURIComponent(t.tiendaId)}`} style={{ color: "inherit", textDecoration: "none" }} title="Ver la ficha de la tienda">{t.tiendaN}</Link>
                      <span className="tl-s" title={t.serie ? `Serie ${t.serie}` : ""}>{t.equipo}</span>
                    </td>
                    <td className="c-tec">
                      {t.tecnico
                        ? <span className="tk-tec"><span className="av">{t.tecnico.split(/\s+/).slice(0, 2).map((x) => x[0]).join("").toUpperCase()}</span>{t.tecnico}</span>
                        : <span className="tk-tec none">Sin asignar</span>}
                    </td>
                    <td className="c-pri"><span className="prio"><i style={{ background: t.prioC }} />{t.prioN}</span></td>
                    <td className="c-cr">
                      <span className="tl-b" style={{ fontWeight: 500 }}>{p.grupos ? t.creadoHm : t.creadoFull}</span>
                      <span className="tl-s">{t.edadTxt}</span>
                    </td>
                    <td className="c-sl">
                      <span className={`sla-p ${t.sla.cls}`} title={t.sla.tip}>{t.sla.txt}</span>
                      <span className="m-only"><span className="prio"><i style={{ background: t.prioC }} />{t.prioN}</span></span>
                      <span className="m-only">{t.tecnico ?? <span style={{ color: "var(--amber)", fontWeight: 600 }}>Sin asignar</span>}</span>
                      <span className="m-only">{t.creadoFull}</span>
                    </td>
                    <td className="c-st">
                      <span className={`pill st-${t.estado}`} title={t.actTitulo}>{t.estadoN}</span>
                      <span className="tl-s">{t.actTxt}</span>
                    </td>
                    <td className="c-go"><Icono nombre="derecha" /></td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>

        <div className="tl-foot">
          <span>
            {p.enLista
              ? `${p.desde + 1}–${p.desde + p.filas.length} de ${p.enLista} ${plural(p.enLista, "ticket", "tickets")}${p.ocultos ? ` · ${p.ocultos} de prueba ${plural(p.ocultos, "oculto", "ocultos")}` : ""}`
              : p.ocultos ? `${p.ocultos} de prueba ${plural(p.ocultos, "oculto", "ocultos")}` : ""}
          </span>
          <div className="tl-pg">
            <div className="tl-per">
              <span aria-hidden="true">Filas</span>
              <Combo
                compacto etiqueta="Filas por página" opciones={opFilas} valor={String(f.por)}
                onCambiar={(v) => ir({ por: Number(v) as FiltrosLista["por"] })}
              />
            </div>
            <button type="button" className="ibtn" aria-label="Página anterior" disabled={p.pag <= 1} onClick={() => ir({ pag: p.pag - 1 }, false)}><Icono nombre="izquierda" /></button>
            <span className="tl-pn">{p.pag} / {p.paginas}</span>
            <button type="button" className="ibtn" aria-label="Página siguiente" disabled={p.pag >= p.paginas} onClick={() => ir({ pag: p.pag + 1 }, false)}><Icono nombre="derecha" /></button>
          </div>
        </div>
      </article>

      <Sheet abierto={filtrosAbiertos} onCerrar={() => setFiltrosAbiertos(false)} id="shFilt" etiquetadoPor="shFiltT">
        <div className="m-head">
          <div><h2 id="shFiltT">Filtros</h2><p>Los cambios se aplican al instante.</p></div>
          <button type="button" className="ibtn" data-close aria-label="Cerrar"><Icono nombre="cerrar" grosor={2} /></button>
        </div>
        <div className="m-body">
          <div className="sec">
            <h3 className="sec-h"><b>1</b>Dónde</h3>
            <div className="fr">
              <label htmlFor="fTienda">Tienda</label>
              <Combo
                id="fTienda" className="input" etiqueta="Tienda" placeholder="Todas las tiendas" opciones={opTiendas} valor={f.tienda}
                onCambiar={(v) => ir({ tienda: v })}
              />
            </div>
          </div>
          <div className="sec">
            <h3 className="sec-h"><b>2</b>Qué</h3>
            <div className="fr">
              <span className="lbl" id="fPrioL">Prioridad</span>
              <div className="mot-opts" id="fPrio" role="group" aria-labelledby="fPrioL">
                {(Object.keys(PRIOS) as (keyof typeof PRIOS)[]).map((k) => {
                  const on = f.prios.includes(k);
                  return (
                    <button key={k} type="button" className="mot-opt" aria-pressed={on} onClick={() => ir({ prios: on ? f.prios.filter((x) => x !== k) : [...f.prios, k] })}>
                      <i style={{ background: PRIOS[k].c }} />{PRIOS[k].n}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
          <div className="sec">
            <h3 className="sec-h"><b>3</b>Plazo</h3>
            <div className="fr">
              <span className="lbl" id="fSitL">Situación del SLA</span>
              <div className="seg" id="fSit" role="radiogroup" aria-labelledby="fSitL">
                {SITUACIONES.map(([k, n]) => (
                  <button key={k} type="button" role="radio" aria-checked={f.sit === k} onClick={() => ir({ sit: k })}>{n}</button>
                ))}
              </div>
            </div>
            <div className="fr">
              <span className="lbl" id="fFechasL">Creado entre</span>
              <SelectorFechas
                id="fFechas" etiquetadoPor="fFechasL" placeholder="Cualquier fecha"
                hoy={hoy} max={hoy} atajos={atajosRango(hoy)}
                a={deTexto(f.desde)} b={deTexto(f.hasta)}
                onAplicar={(a, b) => ir({ desde: a ? aTexto(a) : "", hasta: b ? aTexto(b) : "" })}
              />
            </div>
          </div>
          <div className="sec">
            <h3 className="sec-h"><b>4</b>Vista</h3>
            <div className="fr">
              <label htmlFor="fOrden">Ordenar por</label>
              <Combo
                id="fOrden" className="input" etiqueta="Ordenar por" opciones={opOrden}
                valor={opOrden.some((o) => o.valor === `${f.orden}:${f.dir}`) ? `${f.orden}:${f.dir}` : ""}
                placeholder="Orden personalizado"
                onCambiar={(v) => { const [k, d] = v.split(":"); ir({ orden: k as FiltrosLista["orden"], dir: d as FiltrosLista["dir"] }); }}
              />
            </div>
          </div>
        </div>
        <div className="m-foot">
          <button type="button" className="btn-out" onClick={() => irA({ ...quitarChip(f, "__all"), tab: f.tab, q: f.q })}>Limpiar filtros</button>
          <button type="button" className="btn-pri" data-close>Ver {p.enLista} {plural(p.enLista, "ticket", "tickets")}</button>
        </div>
      </Sheet>
      {p.solicitud.puede && <NuevaSolicitud datos={p.solicitud} estado={ns.estado} onCerrar={ns.cerrar} />}
    </>
  );
}
