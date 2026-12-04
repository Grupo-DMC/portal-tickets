"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { ESTADOS, PRIOS, SLA_H, iniciales, type TipoFalla } from "@/lib/dmc/catalogos";
import { H, MES, MES_L, dmy, durFmt, hm, normalizar, pct, plural, stamp } from "@/lib/dmc/formato";
import {
  abierto, desde12m, edadH, esPrueba, estadoOf, inicioMes, inicioMesAnterior, resueltoT, serieMeses, serieSemanas, tipoOf,
  type Ticket, type Tienda,
} from "@/lib/dmc/tickets";
import { Menu, Pestanas } from "../controles";
import { Icono } from "../iconos";
import { NuevaSolicitud, useNuevaSolicitud, type DatosSolicitud } from "../solicitud/nueva-solicitud";
import { useToast } from "../toast";
import { GraficoMeses, GraficoResolucion, GraficoTipos, RankingTiendas } from "./graficos";
import { ResumenTicket } from "./resumen";

type Filtro = "todos" | "vigentes" | "sin_asignar" | "sla" | "resueltos_mes";
type Delta = { txt: string; antes?: string; cls: "up" | "down" | "neu" | "warn" };

const flecha = (d: number) => (d > 0 ? "▲" : "▼");

function deltaN(actual: number, previo: number, buenoSiSube: boolean, lbl: string): Delta {
  const d = actual - previo;
  if (!d) return { txt: `Igual que ${lbl} (${previo})`, cls: "neu" };
  return { txt: `${flecha(d)} ${Math.abs(d)}`, antes: `vs. ${lbl} (${previo})`, cls: d > 0 === buenoSiSube ? "up" : "down" };
}

function delta(actual: number | null, previo: number | null, buenoSiSube: boolean, lbl: string): Delta {
  if (actual === null) return { txt: "Sin datos este mes", cls: "neu" };
  if (!previo) return { txt: `Sin datos de ${lbl}`, cls: "neu" };
  const p = Math.round(((actual - previo) / previo) * 100);
  if (!p) return { txt: `Igual que ${lbl}`, cls: "neu" };
  return { txt: `${flecha(p)} ${Math.abs(p)}%`, antes: `vs. ${lbl}`, cls: p > 0 === buenoSiSube ? "up" : "down" };
}

/** Lo que el servidor entrega al Panel (ver app/(dmc)/portal/page.tsx). */
export type DatosPanel = {
  ahora: number;
  usuario: string;
  tiendas: Tienda[];
  tiendaPrueba: Tienda;
  tickets: Ticket[];
  solicitud: DatosSolicitud;
};

export function Panel({ datos }: { datos: DatosPanel }) {
  const { ahora, tiendas, tickets, usuario } = datos;
  const toast = useToast();
  const router = useRouter();
  const [actualizando, actualizar] = useTransition();
  const ns = useNuevaSolicitud();
  const [tienda, setTienda] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [tipo, setTipo] = useState<TipoFalla | null>(null);
  const [busca, setBusca] = useState("");
  const [resumen, setResumen] = useState<{ id: string; abierto: boolean } | null>(null);
  const ultimos = useRef<HTMLElement>(null);

  const tiendaOf = (id: string) => tiendas.find((t) => t.id === id) ?? datos.tiendaPrueba;
  const prueba = (t: Ticket) => esPrueba(t, tiendaOf(t.tienda).nombre);
  const reales = tickets.filter((t) => !prueba(t));
  const alcance = reales.filter((t) => !tienda || t.tienda === tienda);
  const nombreAlcance = tienda ? tiendaOf(tienda).nombre : "Todas las tiendas";
  const abrir = (id: string) => setResumen({ id, abierto: true });

  // Indicadores
  const abiertos = alcance.filter((t) => abierto(t, ahora));
  const haceUnMes = new Date(ahora);
  haceUnMes.setUTCMonth(haceUnMes.getUTCMonth() - 1);
  const ini = inicioMes(ahora);
  const iniPrevio = inicioMesAnterior(ahora);
  const lblPrevio = MES[new Date(iniPrevio).getUTCMonth()];
  const enEsteMes = (t: Ticket) => resueltoT(t, ahora) && t.resuelto! >= ini;
  const resMes = alcance.filter(enEsteMes);
  const resPrevio = alcance.filter((t) => t.resuelto !== null && t.resuelto >= iniPrevio && t.resuelto <= +haceUnMes);
  const promedio = (l: Ticket[]) => (l.length ? l.reduce((s, t) => s + (t.resuelto! - t.creado) / H, 0) / l.length : null);
  const sinTecnico = abiertos.filter((t) => !t.tecnico);
  const viejo = [...abiertos].sort((a, b) => a.creado - b.creado)[0];
  const ultimo = [...alcance].sort((a, b) => b.creado - a.creado)[0];
  const promedioMes = promedio(resMes);

  type Indicador = { l: string; v: string | number; s: string; t?: string; d?: Delta; alerta?: boolean; filtro?: Filtro; ticket?: string };
  const indicadores: Indicador[] = [
    { l: "Tickets vigentes", v: abiertos.length, s: plural(abiertos.length, "abierto", "abiertos"), filtro: "vigentes",
      d: deltaN(abiertos.length, alcance.filter((t) => abierto(t, +haceUnMes)).length, false, "hace un mes") },
    { l: "Con técnico asignado", v: abiertos.length - sinTecnico.length, s: `de ${abiertos.length} vigentes`, filtro: "sin_asignar",
      d: !abiertos.length ? { txt: "Sin tickets abiertos", cls: "neu" }
        : sinTecnico.length ? { txt: `${sinTecnico.length} ${plural(sinTecnico.length, "espera", "esperan")} técnico`, cls: "warn" }
        : { txt: "Todos con técnico", cls: "up" } },
    { l: "Resueltos este mes", v: resMes.length, s: `${MES_L[new Date(ahora).getUTCMonth()]} ${new Date(ahora).getUTCFullYear()}`, filtro: "resueltos_mes",
      d: deltaN(resMes.length, resPrevio.length, true, lblPrevio) },
    { l: "Tiempo de resolución", v: promedioMes === null ? "—" : durFmt(promedioMes), s: "promedio del mes",
      d: delta(promedioMes, promedio(resPrevio), false, lblPrevio) },
    viejo
      ? { l: "Más antiguo abierto", v: durFmt(edadH(viejo, ahora)), s: viejo.id, t: `${viejo.id} · ${tiendaOf(viejo.tienda).nombre}`, ticket: viejo.id,
          alerta: edadH(viejo, ahora) > SLA_H,
          d: edadH(viejo, ahora) > SLA_H
            ? { txt: `SLA vencido hace ${durFmt(edadH(viejo, ahora) - SLA_H)}`, cls: "down" }
            : { txt: `Quedan ${durFmt(SLA_H - edadH(viejo, ahora))} de SLA`, cls: "up" } }
      : { l: "Más antiguo abierto", v: "—", s: "No hay tickets abiertos", d: { txt: "Todo al día", cls: "up" } },
    ultimo
      ? { l: "Último ticket ingresado", v: durFmt((ahora - ultimo.creado) / H), s: ultimo.id, t: `${ultimo.id} · ${tiendaOf(ultimo.tienda).nombre}`, ticket: ultimo.id,
          d: { txt: `hace ${durFmt((ahora - ultimo.creado) / H)} · ${ESTADOS[estadoOf(ultimo, ahora)].toLowerCase()}`, cls: "neu" } }
      : { l: "Último ticket ingresado", v: "—", s: "Sin tickets" },
  ];

  const elegirIndicador = (k: Indicador) => {
    if (k.ticket) return abrir(k.ticket);
    setFiltro(filtro === k.filtro ? "todos" : k.filtro!);
    ultimos.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // Gráficos
  const meses = serieMeses(alcance, ahora);
  const creados = meses.reduce((a, d) => a + d.cre, 0);
  const resueltos = meses.reduce((a, d) => a + d.res, 0);
  const d12 = desde12m(ahora);
  const del12m = alcance.filter((t) => t.creado >= d12);
  const porTipo: Partial<Record<TipoFalla, number>> = {};
  for (const t of del12m) porTipo[t.tipo] = (porTipo[t.tipo] ?? 0) + 1;
  const ranking = tiendas
    .map((s) => ({ id: s.id, nombre: s.nombre, v: reales.filter((t) => t.creado >= d12 && t.tienda === s.id).length }))
    .sort((a, b) => b.v - a.v);

  // Últimos tickets (los de prueba se muestran marcados, pero no cuentan)
  const FILTROS: Record<Filtro, [string, (t: Ticket) => boolean]> = {
    todos: ["Todos", () => true],
    vigentes: ["Vigentes", (t) => abierto(t, ahora)],
    sin_asignar: ["Sin técnico", (t) => abierto(t, ahora) && !t.tecnico],
    sla: ["SLA vencido", (t) => abierto(t, ahora) && edadH(t, ahora) > SLA_H],
    resueltos_mes: ["Resueltos este mes", enEsteMes],
  };
  // "Ver todos" lleva la tienda, el tipo y el filtro activos a la lista de tickets.
  const hrefLista = (() => {
    const q = new URLSearchParams();
    if (tienda) q.set("tienda", tienda);
    if (tipo) q.set("tipo", tipo);
    if (filtro === "vigentes" || filtro === "sla") q.set("sit", filtro);
    else if (filtro === "sin_asignar") q.set("tab", "ingresado");
    else if (filtro === "resueltos_mes") q.set("sit", "resueltos");
    const x = q.toString();
    return `/portal/tickets${x ? `?${x}` : ""}`;
  })();
  const deTipo = tickets.filter((t) => (!tienda || t.tienda === tienda) && (!tipo || t.tipo === tipo));
  const filas = deTipo.filter(FILTROS[filtro][1]).sort((a, b) => b.creado - a.creado);
  const visibles = filas.slice(0, 8);
  const nPrueba = filas.filter(prueba).length;

  // Menú de tiendas
  const vigentes = reales.filter((t) => abierto(t, ahora));
  const opciones = [{ id: null as string | null, nombre: "Todas las tiendas" }, ...[...tiendas].sort((a, b) => a.nombre.localeCompare(b.nombre))]
    .filter((t) => !busca || normalizar(t.nombre).includes(normalizar(busca)));

  const elTicket = resumen ? (tickets.find((t) => t.id === resumen.id) ?? null) : null;

  return (
    <>
      <div className="ph">
        <div>
          <p className="eyebrow">
            Panel de operación · {nombreAlcance}
            {tienda && <> <button type="button" className="lnk" onClick={() => setTienda(null)}>Ver todas</button></>}
          </p>
          <h1>Estado del servicio EAS</h1>
          <p className="ph-meta">
            <span>Actualizado {stamp(ahora)}</span>
            <button type="button" className="lnk" disabled={actualizando} onClick={() => actualizar(() => { router.refresh(); toast("Panel actualizado"); })}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M20 11a8 8 0 0 0-14.9-3.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.9 3.9L20 16M20 20v-4h-4" />
              </svg>
              Actualizar
            </button>
          </p>
        </div>
        <div className="ph-act">
          <Menu
            idMenu="mnStore"
            boton={<><Icono nombre="tienda" grosor={1.8} /><span>{nombreAlcance}</span><Icono nombre="abajo" className="chev" /></>}
          >
            {(cerrar) => (
              <>
                <div className="menu-h">
                  <input className="input" placeholder="Buscar tienda" aria-label="Buscar tienda" autoComplete="off" style={{ height: 36 }} value={busca} onChange={(e) => setBusca(e.target.value)} />
                </div>
                <div className="menu-scroll">
                  {opciones.map((o) => {
                    const n = o.id ? vigentes.filter((x) => x.tienda === o.id).length : vigentes.length;
                    return (
                      <button key={o.id ?? ""} type="button" className={tienda === o.id ? "menu-i on" : "menu-i"} onClick={() => { cerrar(); setBusca(""); setTienda(o.id); }}>
                        {o.nombre}
                        <span className="n" title="Tickets vigentes">{n || ""}</span>
                      </button>
                    );
                  })}
                  {!opciones.length && <div className="sr-none">Sin resultados</div>}
                </div>
              </>
            )}
          </Menu>
          {datos.solicitud.puede && (
            <button type="button" className="btn-pri" onClick={() => ns.abrir({ tienda: tienda ?? undefined })}>
              <Icono nombre="mas" grosor={2.2} />
              Nueva solicitud
            </button>
          )}
        </div>
      </div>

      <div className="tk-kpis">
        {indicadores.map((k) => {
          const clase = `tk-k${k.alerta ? " alert" : ""}${k.filtro && k.filtro === filtro ? " on" : ""}`;
          const dentro = (
            <>
              <span className="tk-k-l">{k.l}</span>
              <span className="tk-k-v">{k.v}</span>
              <span className="tk-k-s" title={k.t ?? k.s}>{k.s}</span>
              {k.d && <span className={`tk-d ${k.d.cls}`}>{k.d.txt}{k.d.antes && <> <em>{k.d.antes}</em></>}</span>}
            </>
          );
          return k.filtro || k.ticket
            ? <button key={k.l} type="button" className={clase} onClick={() => elegirIndicador(k)}>{dentro}</button>
            : <div key={k.l} className={clase}>{dentro}</div>;
        })}
      </div>

      <div className="tk-grid">
        <article className="card">
          <div className="card-h"><h3>Tickets creados vs. resueltos</h3><span className="sub">Últimos 12 meses</span></div>
          <div className="bx-sum">
            <div><span><i style={{ background: "var(--s-cre)" }} />Creados</span><b>{creados}</b></div>
            <div><span><i style={{ background: "var(--s-res)" }} />Resueltos</span><b>{resueltos}</b></div>
            <div><span>Tasa de resolución</span><b>{pct(resueltos, creados)}%<small>resueltos / creados</small></b></div>
          </div>
          <GraficoMeses datos={meses} />
          <p className="foot">* {MES_L[new Date(ahora).getUTCMonth()]} en curso, al {dmy(ahora)}.</p>
        </article>
        <article className="card">
          <div className="card-h"><h3>Distribución por tipo de falla</h3><span className="sub">Últimos 12 meses</span></div>
          <GraficoTipos conteo={porTipo} total={del12m.length} elegido={tipo} onElegir={setTipo} />
        </article>
        <article className="card">
          <div className="card-h">
            <h3>Tiempo promedio de resolución</h3>
            <div className="leg"><span><i style={{ background: "var(--s-out)" }} />Promedio semanal</span><span><i className="ln" />SLA 48 h</span></div>
          </div>
          <GraficoResolucion datos={serieSemanas(alcance, ahora)} />
          <p className="foot">Últimas 12 semanas. Los puntos rojos son semanas sobre el SLA comprometido.</p>
        </article>
        <article className="card">
          <div className="card-h"><h3>Tiendas con más incidencias</h3><span className="sub">Top 8 · 12 meses</span></div>
          <RankingTiendas filas={ranking} elegida={tienda} onElegir={setTienda} />
        </article>
      </div>

      <article className="card tk-last" ref={ultimos}>
        <div className="card-h">
          <h3>Últimos tickets</h3>
          <Link href={hrefLista} className="lnk">Ver todos los tickets <Icono nombre="flecha" /></Link>
        </div>
        <div className="tk-bar">
          <Pestanas
            etiqueta="Filtrar tickets"
            valor={filtro}
            onCambiar={setFiltro}
            opciones={(Object.keys(FILTROS) as Filtro[]).map((k) => ({
              k, n: FILTROS[k][0],
              cuenta: k === "todos" ? undefined : deTipo.filter((t) => !prueba(t)).filter(FILTROS[k][1]).length,
              alerta: k === "sla",
            }))}
          />
          <div>
            {tipo && (
              <button type="button" className="chip-x" onClick={() => setTipo(null)}>
                Tipo: {tipoOf(tipo).n} <Icono nombre="cerrar" />
              </button>
            )}
          </div>
        </div>
        <table className="tk-tbl">
          <thead>
            <tr><th>N° ticket</th><th>Estado</th><th>Prioridad</th><th>Tienda</th><th>Tipo de falla</th><th>Antigüedad</th><th>Técnico</th></tr>
          </thead>
          <tbody>
            {visibles.map((t) => {
              const estado = estadoOf(t, ahora);
              const e = edadH(t, ahora);
              const abiertoT = !resueltoT(t, ahora);
              const pr = PRIOS[t.prio];
              const tp = tipoOf(t.tipo);
              const prioridad = <span className="prio"><i style={{ background: pr.c }} />{pr.n}</span>;
              const edad = abiertoT
                ? <span className={e > SLA_H ? "tk-age sla" : "tk-age"}>{durFmt(e)}{e > SLA_H ? " · SLA vencido" : ""}</span>
                : <span className="tk-age">Resuelto en {durFmt(e)}</span>;
              const tecnico = t.tecnico
                ? <span className="tk-tec"><span className="av">{iniciales(t.tecnico)}</span>{t.tecnico}</span>
                : <span className="tk-tec none">Sin asignar</span>;
              return (
                <tr
                  key={t.id}
                  tabIndex={0}
                  aria-label={`Abrir ${t.id}`}
                  onClick={() => abrir(t.id)}
                  onKeyDown={(ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); abrir(t.id); } }}
                >
                  <td className="c-id">
                    <span className="tk-id">{t.id}</span>
                    {prueba(t) && <> <span className="flag test" title="Dato de prueba en producción">Prueba</span></>}
                    <span className="tk-sm">{dmy(t.creado)} · {hm(t.creado)}</span>
                  </td>
                  <td className="c-st"><span className={`pill st-${estado}`}>{ESTADOS[estado]}</span></td>
                  <td className="c-pr">{prioridad}</td>
                  <td className="c-ti">{tiendaOf(t.tienda).nombre}</td>
                  <td className="c-tf"><span className="tk-tf"><i style={{ background: tp.c }} />{tp.n}</span></td>
                  <td className="c-ag">{edad}</td>
                  <td className="c-te">{tecnico}</td>
                  <td className="c-me">{prioridad}{edad}{tecnico}</td>
                </tr>
              );
            })}
            {!visibles.length && <tr><td colSpan={7} className="tk-empty">No hay tickets con este filtro.</td></tr>}
          </tbody>
        </table>
        <p className="tk-more">
          <span>
            {filas.length > visibles.length ? `Mostrando ${visibles.length} de ${filas.length}` : `${filas.length} ${plural(filas.length, "ticket", "tickets")}`}
            {nPrueba ? ` · ${nPrueba} ${plural(nPrueba, "dato de prueba marcado, no cuenta", "datos de prueba marcados, no cuentan")} en los indicadores` : ""}
          </span>
          {filas.length > visibles.length && <Link className="lnk" href={hrefLista}>Ver todos</Link>}
        </p>
      </article>

      <ResumenTicket
        ticket={elTicket}
        tienda={elTicket ? tiendaOf(elTicket.tienda) : null}
        ahora={ahora}
        usuario={usuario}
        solucion={elTicket?.solucion ?? ""}
        prueba={elTicket ? prueba(elTicket) : false}
        abierto={!!resumen?.abierto}
        onCerrar={() => setResumen((r) => r && { ...r, abierto: false })}
      />
      {datos.solicitud.puede && <NuevaSolicitud datos={datos.solicitud} estado={ns.estado} onCerrar={ns.cerrar} />}
    </>
  );
}
