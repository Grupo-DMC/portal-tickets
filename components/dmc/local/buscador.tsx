"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { LP_PER, hrefReportes, type Pestana, type Periodo } from "@/lib/dmc/local";
import { Ic, P } from "./ic";

/** Buscador de Mis reportes: filtra en el servidor al dejar de escribir (la búsqueda va en la dirección). */
export function BuscadorReportes({ valor, tab, per }: { valor: string; tab: Pestana; per: Periodo }) {
  const router = useRouter();
  const [q, setQ] = useState(valor);
  const reloj = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { setQ(valor); }, [valor]);
  useEffect(() => () => clearTimeout(reloj.current), []);

  const cambiar = (v: string) => {
    setQ(v);
    clearTimeout(reloj.current);
    reloj.current = setTimeout(() => router.replace(hrefReportes({ tab, per, q: v.trim() }), { scroll: false }), 300);
  };
  return (
    <label className="srch lp-rp-q">
      <Ic d={P.buscar} />
      <span className="sr">Buscar reporte</span>
      <input id="lpQ" type="search" autoComplete="off" placeholder="Buscar por N°, falla, equipo o técnico" value={q} onChange={(e) => cambiar(e.target.value)} />
    </label>
  );
}

/** Período de Mis reportes (Este mes, 3 meses, 12 meses, Todo). */
export function SelectorPeriodo({ tab, per, q }: { tab: Pestana; per: Periodo; q: string }) {
  const router = useRouter();
  return (
    <div className="seg lp-rp-per" role="radiogroup" aria-label="Período">
      {LP_PER.map(([k, l]) => (
        <button key={k} type="button" role="radio" aria-checked={per === k} onClick={() => router.replace(hrefReportes({ tab, per: k as Periodo, q }), { scroll: false })}>
          {l}
        </button>
      ))}
    </div>
  );
}
