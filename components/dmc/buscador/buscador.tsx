"use client";

import { useRouter } from "next/navigation";
import { Fragment, useMemo, useRef, useState, type KeyboardEvent, type Ref } from "react";
import { buscar, consultaDe, resaltar, type Indice, type Resultado } from "@/lib/dmc/buscador";
import { Icono } from "../iconos";

// Buscador de la barra. El índice (solo lo del alcance de la cuenta) se pide al entrar
// al campo y se reutiliza un minuto: escribir no consulta la base.

const VIGENCIA = 60_000;
const REINTENTO = 5_000;

const Marcado = ({ texto, q }: { texto: string; q: string }) => (
  <>{resaltar(texto, q).map((x, i) => (x.m ? <mark key={i}>{x.t}</mark> : <Fragment key={i}>{x.t}</Fragment>))}</>
);

export function Buscador({ ref }: { ref?: Ref<HTMLInputElement> }) {
  const router = useRouter();
  const [texto, setTexto] = useState("");
  const [abierto, setAbierto] = useState(false);
  const [elegido, setElegido] = useState(0);
  const [indice, setIndice] = useState<Indice | null>(null);
  const [fallo, setFallo] = useState(false);
  const pedido = useRef({ hasta: 0, enCurso: false });

  const cargar = async () => {
    if (pedido.current.enCurso || Date.now() < pedido.current.hasta) return;
    pedido.current.enCurso = true;
    let nuevo: Indice | null = null;
    try {
      const r = await fetch("/api/buscador", { cache: "no-store", credentials: "same-origin" });
      const d = r.ok ? ((await r.json()) as { ok: boolean; indice?: Indice }) : null;
      nuevo = (d?.ok && d.indice) || null;
    } catch {
      // Sin conexión: se avisa abajo.
    }
    if (nuevo) setIndice(nuevo);
    setFallo(!nuevo);
    pedido.current = { hasta: Date.now() + (nuevo ? VIGENCIA : REINTENTO), enCurso: false };
  };

  const q = consultaDe(texto);
  const resultados = useMemo(() => (indice ? buscar(indice, q) : []), [indice, q]);
  const visible = abierto && q !== "";
  const activo = resultados.length ? Math.min(elegido, resultados.length - 1) : -1;
  const idDe = (i: number) => `qRes-${i}`;

  const ir = (r: Resultado, input: HTMLInputElement | null) => {
    setTexto("");
    setAbierto(false);
    input?.blur();
    router.push(r.href);
  };

  const mover = (i: number) => {
    setElegido(i);
    document.getElementById(idDe(i))?.scrollIntoView({ block: "nearest" });
  };

  const tecla = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (!visible || !resultados.length) return;
      e.preventDefault();
      mover((activo + (e.key === "ArrowDown" ? 1 : -1) + resultados.length) % resultados.length);
    } else if (e.key === "Enter") {
      if (!visible || activo < 0) return;
      e.preventDefault();
      ir(resultados[activo], e.currentTarget);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setTexto("");
      setAbierto(false);
      e.currentTarget.blur();
    }
  };

  const estado = !visible ? "" : resultados.length
    ? `${resultados.length} ${resultados.length === 1 ? "resultado" : "resultados"}`
    : indice ? `Nada coincide con “${texto.trim()}”.` : fallo ? "No pudimos buscar. Intenta de nuevo." : "Buscando…";

  return (
    <div className="srch-wrap">
      <label className="srch">
        <Icono nombre="buscar" />
        <span className="sr">Buscar</span>
        <input
          ref={ref}
          id="q"
          type="search"
          role="combobox"
          autoComplete="off"
          placeholder="Buscar ticket, tienda, serie o técnico"
          aria-controls="qRes"
          aria-expanded={visible}
          aria-autocomplete="list"
          aria-activedescendant={visible && activo >= 0 ? idDe(activo) : undefined}
          value={texto}
          onChange={(e) => { setTexto(e.target.value); setElegido(0); setAbierto(true); void cargar(); }}
          onFocus={() => { setAbierto(true); void cargar(); }}
          onBlur={() => setAbierto(false)}
          onKeyDown={tecla}
        />
        <kbd>/</kbd>
      </label>
      <div className="srch-res" id="qRes" role="listbox" aria-label="Resultados de la búsqueda" hidden={!visible}>
        {resultados.map((r, i) => (
          <button
            key={r.clave}
            id={idDe(i)}
            type="button"
            role="option"
            aria-selected={i === activo}
            tabIndex={-1}
            className={i === activo ? "sr-i act" : "sr-i"}
            // Sin esto el campo pierde el foco y la lista se cierra antes del clic.
            onMouseDown={(e) => e.preventDefault()}
            onMouseMove={() => { if (i !== activo) setElegido(i); }}
            onClick={() => ir(r, document.activeElement as HTMLInputElement | null)}
          >
            <b><Marcado texto={r.titulo} q={q} /></b>
            <span>
              {r.detalle.map((d, j) => (
                <Fragment key={j}>
                  {j > 0 && " · "}
                  <Marcado texto={d} q={q} />
                </Fragment>
              ))}
            </span>
            {r.tipo === "ticket" ? <span className={`pill st-${r.estado}`}>{r.estadoN}</span> : <span className="pill sr-tienda">Tienda</span>}
          </button>
        ))}
        {visible && !resultados.length && <div className="sr-none">{estado}</div>}
      </div>
      <span className="sr" role="status">{estado}</span>
    </div>
  );
}
