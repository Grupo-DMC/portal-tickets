"use client";

import { Fragment, useEffect, useRef, useState, type KeyboardEvent } from "react";
import {
  GRUPOS_DE_REGLAS, VALORES, cuando, esAviso, grupoDia, pestanas, recomendadas, sinLeer,
  type Aviso, type Pestana, type Preferencias, type ReglaAviso, type ValorRegla, type VistaAvisos,
} from "@/lib/dmc/avisos";
import { mayus, plural } from "@/lib/dmc/formato";
import { Icono } from "../iconos";
import { Sheet } from "../sheet";
import { useToast } from "../toast";
import { guardarAvisosDelEquipo, pedirPermiso, prepararSonido } from "./equipo";
import type { Avisos } from "./usar-avisos";

// Panel «Notificaciones» del prototipo: la lista y «Qué quiero ver».

const AJUSTES = "M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M14 4v4M8 10v4M16 16v4";
const PESTANAS: [Pestana, string][] = [["todo", "Todo"], ["avisos", "Avisos"], ["mios", "Mis cambios"]];

type Borrador = Preferencias & { navegador: boolean };

export function PanelAvisos({ avisos, abierto, onCerrar, onVer }: {
  avisos: Avisos;
  abierto: boolean;
  onCerrar: () => void;
  /** Ir al ticket de un aviso. */
  onVer: (folio: string) => void;
}) {
  const { vista, fallo, equipo, refrescar, marcarUno, marcarTodo, guardar } = avisos;
  const toast = useToast();
  const [tab, setTab] = useState<Pestana>("todo");
  const [borrador, setBorrador] = useState<Borrador | null>(null);
  const [guardando, setGuardando] = useState(false);
  const atras = useRef<HTMLButtonElement>(null);
  const ajustes = useRef<HTMLButtonElement>(null);
  const foco = useRef<"atras" | "ajustes" | null>(null);

  // Cada vez que se abre, parte en la lista.
  useEffect(() => { if (abierto) setBorrador(null); }, [abierto]);
  useEffect(() => {
    if (foco.current === "atras") atras.current?.focus();
    if (foco.current === "ajustes") ajustes.current?.focus();
    foco.current = null;
  }, [borrador]);

  const verAjustes = () => {
    if (!vista) return;
    foco.current = "atras";
    setBorrador({ ...structuredClone(vista.prefs), navegador: equipo });
  };
  const verLista = () => { foco.current = "ajustes"; setBorrador(null); };

  const guardarAjustes = async () => {
    if (!borrador || guardando) return;
    setGuardando(true);
    let navegador = borrador.navegador;
    if (borrador.sonido) prepararSonido();
    if (navegador && !equipo) {
      const p = await pedirPermiso();
      if (p !== "ok") {
        navegador = false;
        setBorrador({ ...borrador, navegador });
        toast(p === "denegado" ? "El navegador no dio permiso para mostrar avisos" : "Este navegador no permite avisos");
      }
    }
    guardarAvisosDelEquipo(navegador);
    const r = await guardar({ propios: borrador.propios, sonido: borrador.sonido, reglas: borrador.reglas });
    setGuardando(false);
    if (r.ok) { verLista(); toast(r.aviso); }
  };

  const abrirAviso = (n: Aviso) => {
    if (n.id !== null && !n.leido) void marcarUno(n.id);
    if (!n.folio) return;
    onCerrar();
    onVer(n.folio);
  };

  const cerrar = (
    <button type="button" className="ibtn" data-close aria-label="Cerrar">
      <Icono nombre="cerrar" />
    </button>
  );

  return (
    <Sheet abierto={abierto} onCerrar={onCerrar} id="shNtf" etiquetadoPor="ntT">
      {borrador ? (
        <>
          <div className="m-head">
            <div className="nt-h" style={{ alignItems: "center" }}>
              <button ref={atras} type="button" className="ibtn" aria-label="Volver a las notificaciones" onClick={verLista}>
                <Icono nombre="izquierda" />
              </button>
              <h2 id="ntT" style={{ flex: 1 }}>Qué quiero ver</h2>
              {cerrar}
            </div>
          </div>
          <p className="nt-leg">
            <b style={{ background: "var(--purple)" }}>Avisar</b> suma al número rojo. <b style={{ background: "var(--ink)" }}>Mostrar</b> lo deja en la lista sin avisar.{" "}
            <b style={{ background: "var(--grey)" }}>Ocultar</b> no lo muestra.
          </p>
          <Ajustes borrador={borrador} onCambio={setBorrador} />
          <div className="m-foot">
            <button type="button" className="btn-out" onClick={() => { setBorrador({ ...recomendadas(), navegador: false }); toast("Volviste a lo recomendado. Falta guardar."); }}>
              Volver a lo recomendado
            </button>
            <button type="button" className="btn-pri" disabled={guardando} onClick={() => void guardarAjustes()}>Guardar</button>
          </div>
        </>
      ) : (
        <Lista
          vista={vista}
          fallo={fallo}
          tab={tab}
          onTab={setTab}
          cerrar={cerrar}
          ajustes={ajustes}
          onAjustes={verAjustes}
          onTodo={() => void marcarTodo()}
          onAbrir={abrirAviso}
          onReintentar={() => void refrescar()}
        />
      )}
    </Sheet>
  );
}

function Lista({ vista, fallo, tab, onTab, cerrar, ajustes, onAjustes, onTodo, onAbrir, onReintentar }: {
  vista: VistaAvisos | null;
  fallo: boolean;
  tab: Pestana;
  onTab: (t: Pestana) => void;
  cerrar: React.ReactNode;
  ajustes: React.Ref<HTMLButtonElement>;
  onAjustes: () => void;
  onTodo: () => void;
  onAbrir: (n: Aviso) => void;
  onReintentar: () => void;
}) {
  const un = vista ? sinLeer(vista.lista, vista.prefs) : 0;
  const grupos = vista ? pestanas(vista.lista, vista.prefs) : null;
  const lista = grupos?.[tab] ?? [];
  let ultimo = "";
  return (
    <>
      <div className="m-head">
        <div className="nt-h">
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 id="ntT">Notificaciones</h2>
            <p aria-live="polite">
              {!vista ? (fallo ? "Sin conexión" : "Cargando tus avisos…") : un ? (
                <>
                  {un} {plural(un, "aviso sin leer", "avisos sin leer")}
                  <button type="button" className="lnk" onClick={onTodo}>Marcar todo como leído</button>
                </>
              ) : "Estás al día"}
            </p>
          </div>
          <div className="nt-hb">
            {vista?.disponible && (
              <button ref={ajustes} type="button" className="ibtn" aria-label="Qué quiero ver" title="Qué quiero ver" onClick={onAjustes}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={AJUSTES} /></svg>
              </button>
            )}
            {cerrar}
          </div>
        </div>
      </div>
      <div className="us-tabs nt-tabs" role="tablist" aria-label="Filtrar notificaciones">
        {PESTANAS.map(([k, nombre]) => {
          const n = k === "avisos" ? un : k === "todo" ? (grupos?.todo.length ?? 0) : 0;
          return (
            <button key={k} type="button" role="tab" id={`nt-tab-${k}`} aria-controls="ntBody" aria-selected={tab === k} onClick={() => onTab(k)}>
              {nombre}
              {n > 0 && <> <b className={k === "avisos" ? "red" : undefined}>{n}</b></>}
            </button>
          );
        })}
      </div>
      <div className="m-body nt-body" id="ntBody" role="tabpanel" aria-labelledby={`nt-tab-${tab}`}>
        {vista && lista.map((n) => {
          const grupo = grupoDia(n.fecha, vista.ahora);
          const titulo = grupo !== ultimo ? grupo : null;
          ultimo = grupo;
          const nuevo = esAviso(n, vista.prefs) && !n.leido;
          return (
            <Fragment key={n.clave}>
              {titulo && <p className="nt-day">{titulo}</p>}
              <button type="button" className={nuevo ? "nt-it new" : "nt-it"} onClick={() => onAbrir(n)}>
                <span className={`nt-av ${n.clase}${n.av.length > 2 ? " sm" : ""}`} aria-hidden="true">{n.av}</span>
                <span>
                  <span className="nt-tx">{n.texto.map((x, i) => (x.b ? <b key={i}>{x.t}</b> : <Fragment key={i}>{x.t}</Fragment>))}</span>
                  {n.sub && <span className="nt-sub">{n.sub}</span>}
                  {n.cita && <span className="nt-q">{n.cita}</span>}
                  <span className="nt-meta">
                    {cuando(n.fecha, vista.ahora)}
                    {n.etiqueta && <span className={`nt-tag t-${n.cat}`}>{n.etiqueta}</span>}
                    {nuevo && <span className="nt-new">Nuevo</span>}
                  </span>
                </span>
              </button>
            </Fragment>
          );
        })}
        {!lista.length && (vista || fallo) && (
          <div className="nt-empty">
            {!vista ? (
              <>
                <b>No pudimos cargar tus avisos</b>
                <button type="button" className="lnk" onClick={onReintentar}>Reintentar</button>
              </>
            ) : (
              <>
                <b>{tab === "avisos" ? "Sin avisos" : tab === "mios" ? "Aún no hay cambios tuyos" : "Sin notificaciones"}</b>
                {tab === "mios" && !vista.prefs.propios ? "Activa “Mostrar mis propios cambios” en Qué quiero ver." : "Aquí aparece lo que pasa con tus tickets."}
              </>
            )}
          </div>
        )}
      </div>
    </>
  );
}

const CASILLAS: ["propios" | "navegador" | "sonido", string, string][] = [
  ["propios", "Mostrar mis propios cambios", "Lo que ingresas, comentas, confirmas o reabres, en “Mis cambios”. Nunca suma al número."],
  ["navegador", "Avisos del navegador en este equipo", "Un aviso en pantalla con lo que es “Avisar”, aunque estés en otra pestaña."],
  ["sonido", "Sonido al llegar un aviso", "Un “ding” corto con lo que es “Avisar”."],
];

/** Flechas dentro de cada grupo de opciones, como cualquier grupo de radio. */
function flechas(e: KeyboardEvent<HTMLSpanElement>, actual: ValorRegla, elegir: (v: ValorRegla) => void) {
  const paso = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
  if (!paso) return;
  e.preventDefault();
  const v = VALORES[(VALORES.indexOf(actual) + paso + VALORES.length) % VALORES.length];
  elegir(v);
  e.currentTarget.querySelector<HTMLButtonElement>(`[data-v="${v}"]`)?.focus();
}

function Ajustes({ borrador, onCambio }: { borrador: Borrador; onCambio: (b: Borrador) => void }) {
  const regla = (k: ReglaAviso, v: ValorRegla) => onCambio({ ...borrador, reglas: { ...borrador.reglas, [k]: v } });
  return (
    <div className="m-body nt-body">
      <div style={{ paddingTop: 8 }}>
        {CASILLAS.map(([k, titulo, detalle]) => (
          <label className="nt-chk" key={k}>
            <input type="checkbox" checked={borrador[k]} onChange={(e) => onCambio({ ...borrador, [k]: e.target.checked })} />
            <span>
              <b>{titulo}</b>
              <small>{detalle}</small>
            </span>
          </label>
        ))}
      </div>
      {GRUPOS_DE_REGLAS.map(({ g, items }) => (
        <Fragment key={g}>
          <p className="nt-g">{g}</p>
          {items.map(([k, nombre]) => (
            <div className="nt-r" key={k}>
              <span id={`ntl-${k}`}>{nombre}</span>
              <span className="nt-seg" role="radiogroup" aria-labelledby={`ntl-${k}`} onKeyDown={(e) => flechas(e, borrador.reglas[k], (v) => regla(k, v))}>
                {VALORES.map((v) => (
                  <button key={v} type="button" role="radio" data-v={v} aria-checked={borrador.reglas[k] === v} tabIndex={borrador.reglas[k] === v ? 0 : -1} onClick={() => regla(k, v)}>
                    {mayus(v)}
                  </button>
                ))}
              </span>
            </div>
          ))}
        </Fragment>
      ))}
      <div style={{ height: 12 }} />
    </div>
  );
}
