"use client";

import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useOptimistic, useRef, useState, useTransition, type KeyboardEvent, type MouseEvent } from "react";
import { asignarAction } from "@/app/actions/mesa";
import { PRIOS, type Prioridad } from "@/lib/dmc/catalogos";
import { FILTROS_MESA, POR_TANDA, aQueryMesa, textoCarga, type FilaMesa, type FiltrosMesa, type OpcionTecnico, type VistaBandeja } from "@/lib/dmc/mesa";
import type { FichaPedida } from "@/lib/dmc/mesa-ficha";
import { Combo, type OpcionCombo } from "../combo";
import { Pestanas } from "../controles";
import { Icono } from "../iconos";
import { PillEstado, PillSla } from "../ui";
import { PanelFicha } from "./ficha";
import { useAccion, useFicha } from "./usar";

// Bandeja de la mesa de ayuda. Los filtros viven en la URL: se pueden enlazar, el botón
// "atrás" funciona y quien filtra y ordena es el servidor (lib/dmc/mesa.ts).

const PRIORIDADES = (Object.keys(PRIOS) as Prioridad[]).reverse();
const OPCIONES_PRIO: OpcionCombo[] = [{ valor: "", texto: "Toda prioridad" }, ...PRIORIDADES.map((k) => ({ valor: k, texto: PRIOS[k].n, color: PRIOS[k].c }))];

type Pop = { folio: string; boton: HTMLElement };

export function BandejaMesa({ vista, ficha }: { vista: VistaBandeja; ficha: FichaPedida | null }) {
  const router = useRouter();
  const [pendiente, transicion] = useTransition();
  const [f, elegir] = useOptimistic<FiltrosMesa>(vista.filtros);
  const panel = useFicha(`/mesa${aQueryMesa(vista.filtros)}`, ficha);
  const [pop, setPop] = useState<Pop | null>(null);

  const ir = (cambios: Partial<FiltrosMesa>, reemplazar = false) => {
    const siguiente = { ...f, ...cambios };
    transicion(() => {
      elegir(siguiente);
      router[reemplazar ? "replace" : "push"](`/mesa${aQueryMesa(siguiente)}`, { scroll: false });
    });
  };

  // El buscador escribe en la URL con una pausa. Lo que llega del servidor solo pisa el
  // campo si cambió por otra vía (atrás, "Quitar todo", un indicador).
  const [q, setQ] = useState(vista.filtros.q);
  const [enviado, setEnviado] = useState(vista.filtros.q);
  const [visto, setVisto] = useState(vista.filtros.q);
  if (vista.filtros.q !== visto) {
    setVisto(vista.filtros.q);
    if (vista.filtros.q !== enviado) { setQ(vista.filtros.q); setEnviado(vista.filtros.q); }
  }
  const buscar = useRef(ir);
  useEffect(() => { buscar.current = ir; });
  useEffect(() => {
    if (q === enviado) return;
    const reloj = setTimeout(() => { setEnviado(q); buscar.current({ q, lim: POR_TANDA }, true); }, 250);
    return () => clearTimeout(reloj);
  }, [q, enviado]);

  /** Los indicadores y "Quitar todo" parten de los filtros por defecto. */
  const reiniciar = (query: string) => {
    setQ("");
    setEnviado("");
    transicion(() => { router.push(`/mesa${query}`, { scroll: false }); });
  };

  const cerrarPop = (devolverFoco = false) => {
    if (devolverFoco) pop?.boton.focus();
    setPop(null);
  };

  return (
    <>
      <div className="ad-h">
        <div>
          <p className="ad-eye">Mesa de ayuda · {vista.fecha}</p>
          <h1>Bandeja</h1>
          <p className="ad-sub">Tickets de todos los clientes, del más urgente al menos urgente.</p>
        </div>
      </div>

      <div className="ad-kpis">
        {vista.indicadores.map((k) => {
          const dentro = <><span>{k.etiqueta}</span><b className={k.clase || undefined}>{k.valor}</b><small>{k.sub}</small></>;
          return k.destino === null ? (
            <div key={k.k} className="ad-k static">{dentro}</div>
          ) : (
            <button key={k.k} type="button" className={k.activo ? "ad-k on" : "ad-k"} aria-pressed={k.activo} onClick={() => reiniciar(k.destino!)}>{dentro}</button>
          );
        })}
      </div>

      <section className="ad-card" aria-busy={pendiente}>
        <div className="ad-tools">
          <Pestanas etiqueta="Estado" opciones={vista.pestanas} valor={f.tab} onCambiar={(tab) => ir({ tab, lim: POR_TANDA })} />
          <div className="ad-f">
            <label className="srch ad-q">
              <Icono nombre="buscar" />
              <span className="sr">Buscar</span>
              <input type="search" autoComplete="off" maxLength={120} placeholder="N°, cliente, tienda, técnico o falla" value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
            <label className="sr" htmlFor="adFCli">Cliente</label>
            <Combo className="input ad-sel" id="adFCli" etiqueta="Cliente" valor={f.cli} onCambiar={(cli) => ir({ cli, lim: POR_TANDA })}
              opciones={[{ valor: "", texto: "Todos los clientes" }, ...vista.clientes.map((c) => ({ valor: c.id, texto: c.nombre }))]} />
            <label className="sr" htmlFor="adFTec">Técnico</label>
            <Combo className="input ad-sel" id="adFTec" etiqueta="Técnico" valor={f.tec} onCambiar={(tec) => ir({ tec, lim: POR_TANDA })}
              opciones={[{ valor: "", texto: "Todos los técnicos" }, ...vista.tecnicos.map((t) => ({ valor: t.id, texto: t.nombre }))]} />
            <label className="sr" htmlFor="adFPrio">Prioridad</label>
            <Combo className="input ad-sel" id="adFPrio" etiqueta="Prioridad" valor={f.prio} onCambiar={(prio) => ir({ prio: prio as FiltrosMesa["prio"], lim: POR_TANDA })}
              opciones={OPCIONES_PRIO} />
          </div>
          {vista.chips.length > 0 && (
            <div className="ad-chips">
              {vista.chips.map(([k, texto]) => (
                <button key={k} type="button" aria-label={`Quitar filtro ${texto}`} onClick={() => ir({ [k]: FILTROS_MESA[k], lim: POR_TANDA })}>
                  {texto}<Icono nombre="cerrar" />
                </button>
              ))}
              <button type="button" className="lnk" onClick={() => reiniciar("")}>Quitar todo</button>
            </div>
          )}
        </div>

        {vista.filas.length > 0 ? (
          <table className="ad-tbl">
            <thead>
              <tr><th>Ticket</th><th>Cliente y tienda</th><th>Prioridad</th><th>Técnico</th><th>Estado</th><th>Plazo</th><th><span className="sr">Abrir</span></th></tr>
            </thead>
            <tbody>
              {vista.filas.map((t) => (
                <Fila key={t.id} t={t} onAbrir={() => { setPop(null); panel.abrir(t.id); }}
                  onAsignar={(boton) => setPop(pop?.folio === t.id ? null : { folio: t.id, boton })} />
              ))}
            </tbody>
          </table>
        ) : (
          <div className="lp-rp-empty"><span><Icono nombre="check" /></span><p>{vista.vacio}</p></div>
        )}
        {vista.restantes > 0 && (
          <div className="lp-rp-more">
            <button type="button" className="btn-out" disabled={pendiente} onClick={() => ir({ lim: f.lim + POR_TANDA }, true)}>
              Ver {Math.min(POR_TANDA, vista.restantes)} más <small>· quedan {vista.restantes}</small>
            </button>
          </div>
        )}
      </section>

      {pop && <MenuAsignar key={pop.folio} pop={pop} opciones={vista.opciones} onCerrar={cerrarPop} />}
      <PanelFicha folio={panel.folio} ficha={ficha} onCerrar={panel.cerrar} />
    </>
  );
}

function Fila({ t, onAbrir, onAsignar }: { t: FilaMesa; onAbrir: () => void; onAsignar: (boton: HTMLElement) => void }) {
  const tecla = (e: KeyboardEvent<HTMLTableRowElement>) => {
    if ((e.key === "Enter" || e.key === " ") && e.target === e.currentTarget) { e.preventDefault(); onAbrir(); }
  };
  const asignar = (e: MouseEvent<HTMLButtonElement>) => { e.stopPropagation(); onAsignar(e.currentTarget); };
  return (
    <tr className={`ad-r sl-${t.sla.cls}`} tabIndex={0} aria-label={`Abrir ${t.id}`} onClick={onAbrir} onKeyDown={tecla}>
      <td className="ad-c-tk">
        <b>{t.id}{t.prueba && <em className="flag test ad-prueba">Prueba</em>}</b>
        <span><i style={{ background: t.color }} />{t.tipos}</span>
      </td>
      <td className="ad-c-cl"><b>{t.cliente}</b><span>{t.tienda}{t.desdeTienda ? " · desde la tienda" : ""}</span></td>
      <td className="ad-c-pr"><span className="prio"><i style={{ background: t.prio.c }} />{t.prio.n}</span></td>
      <td className="ad-c-tec">
        {t.tecnico ? (
          <span className="tk-tec"><span className="av">{t.iniciales}</span>{t.tecnico}</span>
        ) : t.abierto ? (
          <button type="button" className="ad-asg" aria-haspopup="menu" data-asignar={t.id} onClick={asignar}><Icono nombre="mas" />Asignar</button>
        ) : (
          <span>Sin técnico</span>
        )}
      </td>
      <td className="ad-c-st"><PillEstado estado={t.estado} texto={t.estadoN} /></td>
      <td className="ad-c-sl"><PillSla clase={t.sla.cls}>{t.sla.txt}</PillSla><span>{t.edad}</span></td>
      <td className="ad-c-go"><Icono nombre="derecha" /></td>
    </tr>
  );
}

/** Asignar desde la fila, con la carga de cada técnico (`.ad-pop`). */
function MenuAsignar({ pop, opciones, onCerrar }: { pop: Pop; opciones: OpcionTecnico[]; onCerrar: (devolverFoco?: boolean) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const { pendiente, ejecutar } = useAccion();
  const cerrar = useRef(onCerrar);
  useEffect(() => { cerrar.current = onCerrar; });

  useLayoutEffect(() => {
    const p = ref.current;
    if (!p) return;
    const r = pop.boton.getBoundingClientRect();
    p.style.left = `${Math.max(8, Math.min(r.left, window.innerWidth - p.offsetWidth - 8))}px`;
    const abajo = r.bottom + 6;
    p.style.top = `${Math.max(8, abajo + p.offsetHeight > window.innerHeight ? r.top - p.offsetHeight - 6 : abajo)}px`;
    p.querySelector("button")?.focus({ preventScroll: true });
  }, [pop]);

  useEffect(() => {
    const desde = performance.now();
    const fuera = (e: globalThis.MouseEvent) => {
      const el = e.target as Node;
      if (!ref.current?.contains(el) && !pop.boton.contains(el)) cerrar.current();
    };
    const tecla = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") cerrar.current(true); };
    const rueda = (e: Event) => { if (performance.now() - desde > 250 && !ref.current?.contains(e.target as Node)) cerrar.current(); };
    document.addEventListener("click", fuera, true);
    document.addEventListener("keydown", tecla);
    window.addEventListener("scroll", rueda, { passive: true, capture: true });
    return () => {
      document.removeEventListener("click", fuera, true);
      document.removeEventListener("keydown", tecla);
      window.removeEventListener("scroll", rueda, true);
    };
  }, [pop]);

  const elegir = (id: string) => ejecutar(() => asignarAction(pop.folio, Number(id)), { exito: () => cerrar.current() });

  return (
    <div className="ad-pop" ref={ref} role="menu" aria-label={`Asignar ${pop.folio}`}>
      <p>{opciones.length ? `Asignar ${pop.folio} a` : "No hay técnicos activos registrados."}</p>
      <div className="ad-pop-l">
        {opciones.map((o) => (
          <button key={o.id} type="button" role="menuitem" disabled={pendiente} onClick={() => elegir(o.id)}>
            <span className="av">{o.iniciales}</span>
            <span><b>{o.nombre}</b><small>{textoCarga(o.carga)}{o.sugerido ? " · sugerido" : ""}</small></span>
            <i className={o.lleno ? "ad-load full" : "ad-load"}><i style={{ width: `${o.ancho}%` }} /></i>
          </button>
        ))}
      </div>
    </div>
  );
}
