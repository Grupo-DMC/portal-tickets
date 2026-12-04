"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { plural } from "@/lib/dmc/formato";
import type { FilaTienda, FiltrosTiendas } from "@/lib/dmc/tiendas";
import { Combo } from "../combo";
import { Icono } from "../iconos";
import { useToast } from "../toast";

// Listado de tiendas (#tiendas). Filtra y ordena el servidor a partir de la URL.

type Kpi = { k: FiltrosTiendas["f"]; l: string; v: number; s: string; c: string };

const ORDENES: { valor: FiltrosTiendas["orden"]; texto: string }[] = [
  { valor: "estado", texto: "Primero las que necesitan atención" },
  { valor: "tickets", texto: "Más tickets" },
  { valor: "visita", texto: "Visita más antigua" },
  { valor: "nombre", texto: "Nombre" },
];

export function ListaTiendas({ filtros, filas, kpis, zonas, sub }: {
  filtros: FiltrosTiendas; filas: FilaTienda[]; kpis: Kpi[]; zonas: string[]; sub: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pendiente, transicion] = useTransition();
  const [q, setQ] = useState(filtros.q);
  const reloj = useRef<ReturnType<typeof setTimeout>>(undefined);
  const buscador = useRef<HTMLInputElement>(null);

  const ir = (c: Partial<FiltrosTiendas>) => {
    const x = { ...filtros, ...c };
    const p = new URLSearchParams();
    if (x.q) p.set("q", x.q);
    if (x.zona) p.set("zona", x.zona);
    if (x.f) p.set("f", x.f);
    if (x.orden !== "estado") p.set("orden", x.orden);
    const s = p.toString();
    transicion(() => router.push(`/portal/tiendas${s ? `?${s}` : ""}`, { scroll: false }));
  };
  useEffect(() => setQ(filtros.q), [filtros.q]);
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "/" || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? "")) return;
      e.preventDefault(); e.stopPropagation(); buscador.current?.focus();
    };
    window.addEventListener("keydown", tecla, true);
    return () => window.removeEventListener("keydown", tecla, true);
  }, []);

  const chips: [keyof FiltrosTiendas, string][] = [];
  if (filtros.f) chips.push(["f", kpis.find((k) => k.k === filtros.f)!.l]);
  if (filtros.zona) chips.push(["zona", filtros.zona]);
  const abrir = (id: string) => router.push(`/portal/tiendas/${encodeURIComponent(id)}`);

  return (
    <>
      <div className="ph">
        <div><h1 className="tl-h1">Tiendas</h1><p className="tl-sub">{sub}</p></div>
        <div className="ph-act">
          <button type="button" className="btn-out" onClick={() => { window.location.assign(new URL("/portal/tiendas/exportar", window.location.href).toString()); toast(`${kpis[0].v} tiendas exportadas`); }}>
            <Icono nombre="descargar" grosor={1.8} />Exportar (.csv)
          </button>
        </div>
      </div>
      <div className="ti-kpis">
        {kpis.map((k) => (
          <button key={k.l} type="button" className={`ti-k ${k.c}${filtros.f === k.k ? " on" : ""}`} aria-pressed={filtros.f === k.k} onClick={() => ir({ f: filtros.f === k.k ? "" : k.k })}>
            <span>{k.l}</span><b>{k.v}</b><small>{k.s}</small>
          </button>
        ))}
      </div>
      <article className="card" aria-busy={pendiente} style={pendiente ? { opacity: 0.6, transition: "opacity .15s" } : undefined}>
        <div className="ti-bar">
          <label className="srch ti-q">
            <Icono nombre="buscar" />
            <span className="sr">Buscar tienda</span>
            <input ref={buscador} type="search" autoComplete="off" placeholder="Buscar tienda, mall, zona o serie de equipo" value={q}
              onChange={(e) => { setQ(e.target.value); clearTimeout(reloj.current); const v = e.target.value; reloj.current = setTimeout(() => ir({ q: v.trim() }), 250); }} />
            <kbd>/</kbd>
          </label>
          <label className="sr" htmlFor="tiZona">Zona</label>
          <Combo className="input ti-sel" id="tiZona" etiqueta="Zona" valor={filtros.zona} onCambiar={(zona) => ir({ zona })}
            opciones={[{ valor: "", texto: "Todas las zonas" }, ...zonas.map((z) => ({ valor: z, texto: z }))]} />
          <label className="sr" htmlFor="tiOrden">Ordenar</label>
          <Combo className="input ti-sel" id="tiOrden" etiqueta="Ordenar" valor={filtros.orden} onCambiar={(orden) => ir({ orden: orden as FiltrosTiendas["orden"] })}
            opciones={ORDENES} />
          <span className="ti-n">{filas.length} {plural(filas.length, "tienda", "tiendas")}</span>
        </div>
        {chips.length > 0 && (
          <div className="tl-chips">
            {chips.map(([k, n]) => <button key={k} type="button" className="chip-x" onClick={() => ir({ [k]: "" })}>{n} <Icono nombre="cerrar" /></button>)}
          </div>
        )}
        <table className="ti-tbl">
          <colgroup><col /><col className="c-eq" style={{ width: 240 }} /><col style={{ width: 100 }} /><col style={{ width: 230 }} /><col style={{ width: 170 }} /><col style={{ width: 140 }} /><col style={{ width: 36 }} /></colgroup>
          <thead><tr><th>Tienda</th><th className="c-eq">Equipos</th><th className="n">Tickets 12 m</th><th>Última intervención</th><th>Próxima visita</th><th>Estado</th><th className="c-go"><span className="sr">Abrir</span></th></tr></thead>
          <tbody>
            {filas.map((i) => (
              <tr key={i.id} tabIndex={0} aria-label={`Abrir ${i.nombre}`} onClick={() => abrir(i.id)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); abrir(i.id); } }}>
                <td className="c-ti"><span className="ti-b">{i.nombre}</span><span className="ti-s">{i.lugar}</span></td>
                <td className="c-eq">
                  <span className="ti-b" style={{ fontWeight: 500, fontSize: 13 }}>{i.equipos}</span>
                  {i.eqMalos ? <span className="ti-s" style={{ color: "var(--red)", fontWeight: 600 }}>{i.eqMalos} con falla repetida</span> : <span className="ti-s">Sin fallas repetidas</span>}
                </td>
                <td className="n c-tk ti-num" data-l="Tickets 12 m">
                  <b>{i.tk12}</b>
                  <span className="ti-s">{i.abiertos ? `${i.abiertos} ${plural(i.abiertos, "abierto", "abiertos")}` : "al día"}</span>
                  <span className="ti-s" title="Resueltos dentro de 48 h, últimos 12 meses">{i.aTiempo} a tiempo</span>
                </td>
                <td className="c-ul" data-l="Última intervención">
                  {i.ult
                    ? <><span className="ti-b" style={{ fontWeight: 500 }}>{i.ult.fecha} <small style={{ color: "var(--muted)" }}>· {i.ult.hace}</small></span><span className="ti-s">{i.ult.sub}</span></>
                    : <span className="ti-s">Sin visitas</span>}
                </td>
                <td className="c-px" data-l="Próxima visita">
                  {i.prox
                    ? <><span className="ti-b" style={{ fontWeight: 500 }}>{i.prox.fecha}</span><span className="ti-s">{i.prox.tipo}</span></>
                    : <span className="ti-s" style={{ color: "var(--amber)", fontWeight: 600 }}>Sin programar</span>}
                </td>
                <td className="c-es"><span className={`ti-est ${i.est[0]}`}>{i.est[1]}</span></td>
                <td className="c-go"><Icono nombre="derecha" /></td>
              </tr>
            ))}
            {filas.length === 0 && (
              <tr><td colSpan={7} className="tl-empty"><b>Ninguna tienda coincide</b>
                <button type="button" className="lnk" onClick={() => { setQ(""); ir({ q: "", zona: "", f: "" }); }}>Limpiar filtros</button>
              </td></tr>
            )}
          </tbody>
        </table>
      </article>
    </>
  );
}
