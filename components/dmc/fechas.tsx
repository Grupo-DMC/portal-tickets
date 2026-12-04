"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { MES, MES_L, pad } from "@/lib/dmc/formato";
import { Icono } from "./iconos";

// Selector de un rango de fechas (el dpCal del prototipo, como en sys_clientes):
// atajos a la izquierda, mes con flechas, primer toque = inicio y segundo = fin,
// flechas del teclado, Limpiar/Aplicar. Se abre junto al campo (fijo abajo en
// pantallas chicas), se cierra con Escape o al tocar afuera y devuelve el foco.
// Las fechas son días en hora local (medianoche); "hoy" lo entrega el servidor.

const dia0 = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** 'AAAA-MM-DD' → fecha local a medianoche (null si no es una fecha válida). */
export function deTexto(v: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3]);
  return d.getMonth() === +m[2] - 1 ? d : null;
}

/** Fecha local → 'AAAA-MM-DD'. */
export const aTexto = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const corto = (d: Date, anio: boolean) => `${d.getDate()} ${MES[d.getMonth()]}${anio ? ` ${d.getFullYear()}` : ""}`;

/** «3 nov – 25 nov 2026». */
export function textoRango(a: Date, b: Date | null) {
  if (!b || +a === +b) return corto(a, true);
  return `${corto(a, a.getFullYear() !== b.getFullYear())} – ${corto(b, true)}`;
}

export type Atajo = { etiqueta: string; rango: () => [Date, Date] };

/** Atajos habituales para filtrar por fecha de creación, todos hasta hoy como máximo. */
export function atajosRango(hoy: Date): Atajo[] {
  const h = dia0(hoy);
  const atras = (n: number) => new Date(h.getFullYear(), h.getMonth(), h.getDate() - n);
  return [
    { etiqueta: "Hoy", rango: () => [h, h] },
    { etiqueta: "Últimos 7 días", rango: () => [atras(6), h] },
    { etiqueta: "Últimos 30 días", rango: () => [atras(29), h] },
    { etiqueta: "Este mes", rango: () => [new Date(h.getFullYear(), h.getMonth(), 1), h] },
    { etiqueta: "Mes anterior", rango: () => [new Date(h.getFullYear(), h.getMonth() - 1, 1), new Date(h.getFullYear(), h.getMonth(), 0)] },
  ];
}

type PropsCalendario = {
  /** Hoy a medianoche (hora local). */
  hoy: Date;
  a: Date | null;
  b: Date | null;
  min?: Date;
  max?: Date;
  atajos?: Atajo[];
  onAplicar: (a: Date | null, b: Date | null) => void;
};

const PASOS: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

/** El calendario en sí (.vc + .vc-f), sin el contenedor flotante. */
export function Calendario({ hoy, a: a0, b: b0, min, max, atajos, onAplicar }: PropsCalendario) {
  // Con solo uno de los extremos, ese queda como inicio y falta elegir el final.
  const ini = a0 ?? b0;
  const [a, setA] = useState<Date | null>(ini ? dia0(ini) : null);
  const [b, setB] = useState<Date | null>(a0 && b0 ? dia0(b0) : null);
  const ref0 = b ?? a ?? (max && max < hoy ? max : hoy);
  const [y, setY] = useState(ref0.getFullYear());
  const [m, setM] = useState(ref0.getMonth());
  const [focoDia, setFocoDia] = useState<number | null>(null);
  const grid = useRef<HTMLDivElement>(null);

  const tMax = max ? +dia0(max) : Infinity;
  const tMin = min ? +dia0(min) : -Infinity;
  const hoy0 = +dia0(hoy);
  const off = (new Date(y, m, 1).getDay() + 6) % 7;
  const nd = new Date(y, m + 1, 0).getDate();
  const iniMes = +new Date(y, m, 1);
  const finMes = +new Date(y, m + 1, 0);
  const ta = a ? +a : null;
  const tb = b ? +b : null;

  useEffect(() => {
    if (focoDia == null) return;
    grid.current?.querySelector<HTMLButtonElement>(`[data-dpd="${focoDia}"]:not(:disabled)`)?.focus({ preventScroll: true });
  }, [focoDia, y, m]);

  const mover = (dm: number) => {
    const f = new Date(y, m + dm, 1);
    setY(f.getFullYear());
    setM(f.getMonth());
  };

  const tocar = (f: Date) => {
    if (!a || b) {
      setA(f);
      setB(null);
    } else if (f < a) {
      setB(a);
      setA(f);
    } else setB(f);
    setFocoDia(+f);
  };

  const tecla = (e: React.KeyboardEvent, t: number) => {
    const paso = PASOS[e.key];
    if (!paso) return;
    e.preventDefault();
    const f = new Date(t);
    f.setDate(f.getDate() + paso);
    if (+f > tMax || +f < tMin) return;
    if (f.getMonth() !== m || f.getFullYear() !== y) {
      setY(f.getFullYear());
      setM(f.getMonth());
    }
    setFocoDia(+f);
  };

  const activo = (atajos ?? []).find((p) => {
    const [x, z] = p.rango();
    return ta === +dia0(x) && tb === +dia0(z);
  });
  const estado = !a ? "Elige el día de inicio" : !b ? "Ahora elige el día final" : textoRango(a, b);

  const celdas: ReactNode[] = [];
  for (let i = 0; i < off; i++) celdas.push(<button key={`o${i}`} type="button" className="vc-d out" tabIndex={-1} disabled aria-hidden="true" />);
  for (let d = 1; d <= nd; d++) {
    const t = +new Date(y, m, d);
    const fuera = t > tMax || t < tMin;
    const cls = [
      "vc-d",
      t === hoy0 && "hoy",
      ta !== null && t === ta && "a",
      (tb !== null ? t === tb : ta !== null && t === ta) && "b",
      ta !== null && tb !== null && t > ta && t < tb && "in",
    ].filter(Boolean).join(" ");
    // Un solo día enfocable con Tab: el inicio elegido, o hoy, o el 1 si hoy no está en este mes.
    const enfocable = ta !== null ? t === ta : t === hoy0 || (d === 1 && (hoy0 < iniMes || hoy0 > finMes));
    celdas.push(
      <button
        key={t}
        type="button"
        className={cls}
        data-dpd={t}
        disabled={fuera}
        tabIndex={enfocable ? 0 : -1}
        aria-label={`${d} de ${MES_L[m]} de ${y}`}
        aria-pressed={(ta !== null && t === ta) || (tb !== null && t === tb)}
        onClick={() => tocar(new Date(t))}
        onKeyDown={(e) => tecla(e, t)}
      >
        <span>{d}</span>
      </button>,
    );
  }

  return (
    <>
      <div className={atajos?.length ? "vc" : "vc solo"}>
        {!!atajos?.length && (
          <div className="vc-pre" role="group" aria-label="Atajos">
            {atajos.map((p) => (
              <button
                key={p.etiqueta}
                type="button"
                aria-pressed={activo === p}
                onClick={() => {
                  const [x, z] = p.rango();
                  onAplicar(dia0(x), dia0(z));
                }}
              >
                {p.etiqueta}
              </button>
            ))}
          </div>
        )}
        <div className="vc-main">
          <div className="vc-h">
            <button type="button" className="vc-nav" aria-label="Mes anterior" disabled={iniMes <= tMin} onClick={() => mover(-1)}>
              <Icono nombre="izquierda" />
            </button>
            <b aria-live="polite">{cap(MES_L[m])} {y}</b>
            <button type="button" className="vc-nav" aria-label="Mes siguiente" disabled={finMes >= tMax} onClick={() => mover(1)}>
              <Icono nombre="derecha" />
            </button>
          </div>
          <div className="vc-g" ref={grid}>
            {["L", "M", "M", "J", "V", "S", "D"].map((w, i) => <span key={i} className="wd" aria-hidden="true">{w}</span>)}
            {celdas}
          </div>
        </div>
      </div>
      <div className="vc-f">
        <small aria-live="polite">{estado}</small>
        <div>
          <button type="button" className="btn-out sm" onClick={() => onAplicar(null, null)}>Limpiar</button>
          <button type="button" className="btn-pri sm" disabled={!a} onClick={() => a && onAplicar(a, b ?? a)}>Aplicar</button>
        </div>
      </div>
    </>
  );
}

type PropsSelector = PropsCalendario & {
  id?: string;
  /** id de la etiqueta visible del campo. */
  etiquetadoPor?: string;
  placeholder?: string;
};

/** Campo con aspecto de input (.dp-in) que abre el calendario flotante (.dp-cal). */
export function SelectorFechas({ id, etiquetadoPor, placeholder = "Elige las fechas", ...cal }: PropsSelector) {
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  const caja = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left?: number; top?: number }>({});

  const ubicar = useCallback(() => {
    const el = caja.current;
    const b = boton.current;
    if (!el || !b) return;
    if (innerWidth <= 640) return setPos({});
    const r = b.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    setPos({
      left: Math.max(8, Math.min(innerWidth - w - 8, r.left)),
      top: r.bottom + 6 + h > innerHeight - 8 && r.top - h - 6 > 8 ? r.top - h - 6 : Math.max(8, Math.min(r.bottom + 6, innerHeight - h - 8)),
    });
  }, []);

  useLayoutEffect(() => {
    if (abierto) ubicar();
  }, [abierto, ubicar]);

  useEffect(() => {
    if (!abierto) return;
    const t = setTimeout(() => {
      const el = caja.current;
      (el?.querySelector<HTMLButtonElement>(".vc-d.a:not(:disabled)")
        ?? el?.querySelector<HTMLButtonElement>(".vc-d.hoy:not(:disabled)")
        ?? el?.querySelector<HTMLButtonElement>(".vc-d:not(:disabled):not(.out)"))?.focus({ preventScroll: true });
    }, 10);
    const clic = (e: MouseEvent) => {
      if (!caja.current?.contains(e.target as Node) && !boton.current?.contains(e.target as Node)) setAbierto(false);
    };
    // En captura: Escape cierra solo el calendario, no el panel que lo contiene.
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      setAbierto(false);
      boton.current?.focus();
    };
    document.addEventListener("mousedown", clic, true);
    document.addEventListener("keydown", tecla, true);
    addEventListener("resize", ubicar);
    addEventListener("scroll", ubicar, true);
    return () => {
      clearTimeout(t);
      document.removeEventListener("mousedown", clic, true);
      document.removeEventListener("keydown", tecla, true);
      removeEventListener("resize", ubicar);
      removeEventListener("scroll", ubicar, true);
    };
  }, [abierto, ubicar]);

  const aplicar = (a: Date | null, b: Date | null) => {
    setAbierto(false);
    boton.current?.focus();
    cal.onAplicar(a, b);
  };

  const texto = cal.a && cal.b ? textoRango(cal.a, cal.b) : cal.a ? `Desde ${corto(cal.a, true)}` : cal.b ? `Hasta ${corto(cal.b, true)}` : null;
  const idValor = id ? `${id}-v` : undefined;
  return (
    <>
      <button
        ref={boton} id={id} type="button" className="input dp-in"
        aria-haspopup="dialog" aria-expanded={abierto}
        aria-labelledby={etiquetadoPor && idValor ? `${etiquetadoPor} ${idValor}` : undefined}
        onClick={() => setAbierto(!abierto)}
      >
        <span id={idValor} className={texto ? undefined : "ph"}>{texto ?? placeholder}</span>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 6h16v15H4zM4 10h16M8 3v4M16 3v4" />
        </svg>
      </button>
      {abierto && (
        <div ref={caja} className="dp-cal" role="dialog" aria-label="Elegir fechas" style={pos}>
          <Calendario {...cal} onAplicar={aplicar} />
        </div>
      )}
    </>
  );
}
