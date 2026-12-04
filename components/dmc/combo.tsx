"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { normalizar } from "@/lib/dmc/formato";

// Desplegable que filtra mientras se escribe (patrón ARIA combobox + listbox). Reemplaza a
// los <select> del sistema. La lista se ubica con `position: fixed` bajo el campo (o
// sobre él si abajo no cabe), así no la recortan las tarjetas con overflow ni el
// cuerpo con scroll de los paneles laterales. Estilos en estilos/19-combo.css.

export type OpcionCombo = { valor: string; texto: string; detalle?: string; color?: string };

const ALTO_MAX = 280;
const MARGEN = 8;

export function Combo({ opciones, valor, onCambiar, etiqueta, id, placeholder, className = "", deshabilitado, invalido, describedBy, compacto }: {
  opciones: readonly OpcionCombo[];
  /** Valor elegido ("" es válido, p. ej. "Todas las tiendas"). */
  valor: string;
  onCambiar: (valor: string) => void;
  /** aria-label del campo. */
  etiqueta: string;
  /** id del campo, para <label htmlFor>. */
  id?: string;
  /** Texto cuando ninguna opción coincide con `valor`. */
  placeholder?: string;
  /** Clases del contenedor ("input", "input ad-sel"...): conservan el estilo del select. */
  className?: string;
  deshabilitado?: boolean;
  invalido?: boolean;
  describedBy?: string;
  /** Variante pequeña (p. ej. "Filas 20/50/100"). */
  compacto?: boolean;
}) {
  const base = useId();
  const idCampo = id ?? `${base}c`;
  const idLista = `${base}l`;
  const idOpcion = (i: number) => `${base}o${i}`;
  const caja = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLUListElement>(null);
  /** La opción activa cambió por teclado o al abrir: hay que dejarla a la vista. */
  const desplazar = useRef(false);
  const [abierto, setAbierto] = useState(false);
  /** Lo escrito para filtrar; null = sin filtro (muestra el texto elegido). */
  const [consulta, setConsulta] = useState<string | null>(null);
  const [activo, setActivo] = useState(-1);

  const elegida = opciones.find((o) => o.valor === valor);
  const q = normalizar((consulta ?? "").trim());
  const visibles = q ? opciones.filter((o) => normalizar(o.texto).includes(q)) : opciones;
  // Como un select: el campo toma el ancho de la opción más larga (salvo que el CSS fije otro).
  const largo = Math.min(36, Math.max(3, placeholder?.length ?? 0, ...opciones.map((o) => o.texto.length)) + 1);

  const abrir = () => {
    if (deshabilitado) return;
    desplazar.current = true;
    setAbierto(true);
    setConsulta(null);
    setActivo(Math.max(0, elegida ? opciones.indexOf(elegida) : 0));
  };
  const cerrar = () => {
    setAbierto(false);
    setConsulta(null);
    setActivo(-1);
  };
  const elegir = (o: OpcionCombo) => {
    cerrar();
    if (o.valor !== valor) onCambiar(o.valor);
  };

  const tecla = (e: KeyboardEvent<HTMLInputElement>) => {
    const n = visibles.length;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!abierto) return abrir();
      if (!n) return;
      const paso = e.key === "ArrowDown" ? 1 : -1;
      desplazar.current = true;
      setActivo((a) => (a < 0 ? (paso > 0 ? 0 : n - 1) : Math.min(n - 1, Math.max(0, a + paso))));
    } else if (e.key === "Enter") {
      // Nunca envía el formulario: como en un select, Enter abre o elige.
      e.preventDefault();
      if (!abierto) return abrir();
      if (visibles[activo]) elegir(visibles[activo]);
    } else if (e.key === "Tab") {
      if (abierto) cerrar();
    }
  };

  // Escape se atiende en el propio campo para que no llegue al panel lateral (Sheet), que
  // escucha en document y se cerraría entero.
  useEffect(() => {
    const el = caja.current;
    if (!abierto || !el) return;
    const esc = (e: globalThis.KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      e.stopPropagation();
      setAbierto(false);
      setConsulta(null);
      setActivo(-1);
    };
    el.addEventListener("keydown", esc);
    return () => el.removeEventListener("keydown", esc);
  }, [abierto]);

  // Ubica la lista bajo el campo (o encima si abajo no cabe) y la sigue al hacer scroll.
  useLayoutEffect(() => {
    if (!abierto) return;
    const ubicar = () => {
      const c = caja.current, ul = lista.current;
      if (!c || !ul) return;
      const r = c.getBoundingClientRect();
      const vv = window.visualViewport;
      const arribaV = vv?.offsetTop ?? 0;
      const abajoV = vv ? vv.offsetTop + vv.height : window.innerHeight;
      const anchoV = document.documentElement.clientWidth;
      const abajo = abajoV - r.bottom - MARGEN;
      const arriba = r.top - arribaV - MARGEN;
      const subir = abajo < 200 && arriba > abajo;
      const ancho = Math.min(Math.max(r.width, compacto ? 0 : 200), anchoV - MARGEN * 2);
      ul.style.left = `${Math.max(MARGEN, Math.min(r.left, anchoV - ancho - MARGEN))}px`;
      ul.style.width = `${ancho}px`;
      ul.style.maxHeight = `${Math.max(120, Math.min(ALTO_MAX, subir ? arriba : abajo) - 4)}px`;
      ul.style.top = subir ? "" : `${r.bottom + 4}px`;
      ul.style.bottom = subir ? `${document.documentElement.clientHeight - r.top + 4}px` : "";
      // Si el campo salió de la pantalla, la lista no queda flotando sola.
      ul.style.visibility = r.bottom < arribaV || r.top > abajoV ? "hidden" : "";
    };
    ubicar();
    const alScroll = (e: Event) => { if (e.target !== lista.current) ubicar(); };
    document.addEventListener("scroll", alScroll, true);
    window.addEventListener("resize", ubicar);
    window.visualViewport?.addEventListener("resize", ubicar);
    window.visualViewport?.addEventListener("scroll", ubicar);
    return () => {
      document.removeEventListener("scroll", alScroll, true);
      window.removeEventListener("resize", ubicar);
      window.visualViewport?.removeEventListener("resize", ubicar);
      window.visualViewport?.removeEventListener("scroll", ubicar);
    };
  }, [abierto, compacto]);

  // Deja la opción activa a la vista dentro de la lista (sin mover la página).
  useLayoutEffect(() => {
    if (!abierto || !desplazar.current) return;
    desplazar.current = false;
    const ul = lista.current;
    const li = ul?.children[activo] as HTMLElement | undefined;
    if (!ul || !li) return;
    const arriba = li.offsetTop, abajo = arriba + li.offsetHeight;
    if (arriba < ul.scrollTop) ul.scrollTop = arriba - 6;
    else if (abajo > ul.scrollTop + ul.clientHeight) ul.scrollTop = abajo - ul.clientHeight + 6;
  }, [abierto, activo, consulta]);

  const clases = [
    "cb", className,
    compacto && "compacto",
    abierto && "abierto",
    invalido && "bad",
    elegida?.color && "con-color",
  ].filter(Boolean).join(" ");

  return (
    <div ref={caja} className={clases}>
      {elegida?.color && <i className="cb-dot" style={{ background: elegida.color }} aria-hidden="true" />}
      <input
        id={idCampo}
        className="cb-in"
        type="text"
        role="combobox"
        aria-label={etiqueta}
        aria-expanded={abierto}
        aria-controls={idLista}
        aria-haspopup="listbox"
        aria-autocomplete="list"
        aria-activedescendant={abierto && visibles[activo] ? idOpcion(activo) : undefined}
        aria-invalid={invalido || undefined}
        aria-describedby={describedBy}
        autoComplete="off"
        autoCapitalize="off"
        spellCheck={false}
        size={largo}
        disabled={deshabilitado}
        placeholder={consulta !== null && elegida ? elegida.texto : placeholder}
        value={consulta ?? elegida?.texto ?? ""}
        // Al entrar queda todo seleccionado: lo que se escribe reemplaza y filtra.
        onFocus={(e) => e.currentTarget.select()}
        onClick={(e) => { if (!abierto) { abrir(); e.currentTarget.select(); } }}
        onChange={(e) => {
          desplazar.current = true;
          setConsulta(e.target.value);
          setAbierto(true);
          setActivo(0);
        }}
        onKeyDown={tecla}
        onBlur={() => { if (abierto) cerrar(); }}
      />
      <svg className="cb-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 9l6 6 6-6" />
      </svg>
      <ul
        ref={lista}
        id={idLista}
        role="listbox"
        aria-label={etiqueta}
        className="cb-list"
        tabIndex={-1}
        hidden={!abierto}
        // El campo no pierde el foco al tocar la lista.
        onMouseDown={(e) => e.preventDefault()}
      >
        {abierto && (visibles.length > 0 ? visibles.map((o, i) => (
          <li
            key={o.valor}
            id={idOpcion(i)}
            role="option"
            aria-selected={o.valor === valor}
            className={i === activo ? "cb-op on" : "cb-op"}
            onMouseMove={() => { if (i !== activo) setActivo(i); }}
            onClick={() => elegir(o)}
          >
            {o.color && <i style={{ background: o.color }} aria-hidden="true" />}
            <span>{o.texto}</span>
            {o.detalle && <small>{o.detalle}</small>}
          </li>
        )) : (
          <li className="cb-vacio" role="option" aria-disabled="true" aria-selected="false">Sin coincidencias</li>
        ))}
      </ul>
    </div>
  );
}
