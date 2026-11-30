"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

// Controles interactivos del prototipo: segmentado, chips, pestañas y menú desplegable.

type Opcion<K extends string> = { k: K; n: ReactNode; color?: string };

export function Segmentado<K extends string>({ opciones, valor, onCambiar, etiqueta, className = "" }: {
  opciones: readonly Opcion<K>[];
  valor: K;
  onCambiar: (k: K) => void;
  etiqueta: string;
  className?: string;
}) {
  return (
    <div className={`seg ${className}`.trim()} role="radiogroup" aria-label={etiqueta}>
      {opciones.map((o) => (
        <button key={o.k} type="button" role="radio" aria-checked={o.k === valor} onClick={() => onCambiar(o.k)}>
          {o.color && <i style={{ background: o.color }} />}
          {o.n}
        </button>
      ))}
    </div>
  );
}

/** Chips de selección múltiple (`.mot-opts`). Con `tipos`, usa la grilla de "Nueva solicitud" y marca el principal. */
export function Chips<K extends string>({ opciones, valores, onCambiar, etiqueta, tipos = false, id }: {
  opciones: readonly Opcion<K>[];
  valores: readonly K[];
  onCambiar: (siguientes: K[]) => void;
  etiqueta: string;
  tipos?: boolean;
  /** Los filtros usan "fTipo" o "fPrio": el CSS marca los elegidos por ese id. */
  id?: string;
}) {
  return (
    <div id={id} className={tipos ? "mot-opts ns-tipos" : "mot-opts"} role="group" aria-label={etiqueta}>
      {opciones.map((o) => {
        const i = valores.indexOf(o.k);
        return (
          <button
            key={o.k}
            type="button"
            className="mot-opt"
            aria-pressed={i >= 0}
            onClick={() => onCambiar(i >= 0 ? valores.filter((x) => x !== o.k) : [...valores, o.k])}
          >
            {o.color && <i style={{ background: o.color }} />}
            {o.n}
            {tipos && i === 0 && valores.length > 1 && <span className="pp">Principal</span>}
          </button>
        );
      })}
    </div>
  );
}

export function Pestanas<K extends string>({ opciones, valor, onCambiar, etiqueta, className = "" }: {
  opciones: readonly { k: K; n: string; cuenta?: number; alerta?: boolean }[];
  valor: K;
  onCambiar: (k: K) => void;
  etiqueta: string;
  className?: string;
}) {
  return (
    <div className={`us-tabs ${className}`.trim()} role="tablist" aria-label={etiqueta}>
      {opciones.map((o) => (
        <button key={o.k} type="button" role="tab" aria-selected={o.k === valor} onClick={() => onCambiar(o.k)}>
          {o.n}
          {o.cuenta !== undefined && <> <b className={o.alerta && o.cuenta ? "red" : undefined}>{o.cuenta}</b></>}
        </button>
      ))}
    </div>
  );
}

export function Menu({ boton, claseBoton = "btn-out", idMenu, children }: {
  boton: ReactNode;
  claseBoton?: string;
  idMenu?: string;
  /** Recibe `cerrar` para que cada opción cierre el menú. */
  children: (cerrar: () => void) => ReactNode;
}) {
  const [abierto, setAbierto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!abierto) return;
    const fuera = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setAbierto(false); };
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") setAbierto(false); };
    document.addEventListener("click", fuera);
    document.addEventListener("keydown", tecla);
    return () => { document.removeEventListener("click", fuera); document.removeEventListener("keydown", tecla); };
  }, [abierto]);

  return (
    <div className="dd" ref={ref}>
      <button type="button" className={claseBoton} aria-expanded={abierto} onClick={() => setAbierto((a) => !a)}>{boton}</button>
      <div id={idMenu} className={abierto ? "menu open" : "menu"}>{children(() => setAbierto(false))}</div>
    </div>
  );
}
