"use client";

import { useCallback, useState, useSyncExternalStore, type MouseEvent, type FocusEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { SLA_H, TIPOS, type TipoFalla } from "@/lib/dmc/catalogos";
import { DIA, durFmt, pad, pct, plural } from "@/lib/dmc/formato";
import type { serieMeses, serieSemanas } from "@/lib/dmc/tickets";

// Gráficos del panel, con el mismo SVG del prototipo.

const sinSuscripcion = () => () => {};

/** Ancho disponible del contenedor, para dibujar el SVG a escala 1:1. */
function useAncho() {
  const [ancho, setAncho] = useState(0);
  const ref = useCallback((el: HTMLDivElement | null) => {
    if (!el) return;
    const medir = () => setAncho(Math.max(280, el.clientWidth - 24));
    medir();
    const o = new ResizeObserver(medir);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return [ref, ancho] as const;
}

/** Globo informativo (`#tip`) que sigue al cursor o al foco. */
function useGlobo(contenido: (i: number) => ReactNode) {
  const montado = useSyncExternalStore(sinSuscripcion, () => true, () => false);
  const [tip, setTip] = useState<{ i: number; x: number; y: number } | null>(null);

  const indice = (destino: EventTarget) => (destino as Element).closest("[data-i]");
  const eventos = {
    onMouseMove: (e: MouseEvent) => {
      const g = indice(e.target);
      setTip(g ? { i: Number(g.getAttribute("data-i")), x: e.clientX, y: e.clientY } : null);
    },
    onMouseLeave: () => setTip(null),
    onFocus: (e: FocusEvent) => {
      const g = indice(e.target);
      if (!g) return;
      const r = g.getBoundingClientRect();
      setTip({ i: Number(g.getAttribute("data-i")), x: r.left + r.width / 2, y: r.top + 20 });
    },
    onBlur: () => setTip(null),
  };

  const colocar = (el: HTMLDivElement | null) => {
    if (!el || !tip) return;
    const r = el.getBoundingClientRect();
    let left = tip.x + 14;
    let top = tip.y - r.height - 10;
    if (left + r.width > window.innerWidth - 8) left = tip.x - r.width - 14;
    if (top < 8) top = tip.y + 16;
    el.style.left = `${Math.max(8, left)}px`;
    el.style.top = `${top}px`;
  };
  const globo = montado && tip
    ? createPortal(<div id="tip" className="on" role="presentation" ref={colocar}>{contenido(tip.i)}</div>, document.body)
    : null;

  return { eventos, globo };
}

const paso = (v: number) => {
  const p = 10 ** Math.floor(Math.log10(v || 1));
  const f = v / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
};
const marcas = (desde: number, hasta: number, salto: number) => Array.from({ length: Math.round((hasta - desde) / salto) + 1 }, (_, i) => desde + i * salto);

export function GraficoMeses({ datos }: { datos: ReturnType<typeof serieMeses> }) {
  const [ref, W] = useAncho();
  const { eventos, globo } = useGlobo((i) => {
    const d = datos[i];
    const n = d.cre - d.res;
    return (
      <>
        <b>{d.full}</b>
        <div className="r"><i style={{ background: "var(--s-cre)" }} />Creados {d.cre}</div>
        <div className="r"><i style={{ background: "var(--s-res)" }} />Resueltos {d.res}</div>
        <span style={{ opacity: 0.75 }}>
          {n > 0 ? `Quedaron ${n} más por resolver` : n < 0 ? `Se resolvieron ${-n} más de los que entraron` : "Se resolvió lo mismo que entró"}
        </span>
      </>
    );
  });

  const alto = 220;
  const m = { t: 12, r: 6, b: 26, l: 30 };
  const iw = W - m.l - m.r;
  const ih = alto - m.t - m.b;
  const mx = Math.max(1, ...datos.flatMap((d) => [d.cre, d.res]));
  const salto = paso(mx / 4);
  const tope = Math.ceil(mx / salto) * salto;
  const y = (v: number) => m.t + ih - (ih * v) / tope;
  const bw = iw / datos.length;
  const barra = Math.max(5, Math.min(16, bw * 0.27));
  const cada = bw < 26 ? 2 : 1;
  // Barra con esquinas superiores redondeadas y base recta sobre el eje
  const forma = (x: number, h: number) => {
    if (h <= 0) return "";
    const r = Math.min(4, barra / 2, h);
    const yb = m.t + ih;
    const yt = yb - h;
    return `M${x} ${yb}V${yt + r}Q${x} ${yt} ${x + r} ${yt}H${x + barra - r}Q${x + barra} ${yt} ${x + barra} ${yt + r}V${yb}Z`;
  };

  return (
    <div className="chart" ref={ref} {...eventos}>
      {W > 0 && (
        <svg width={W} height={alto} role="img" aria-label="Tickets creados y resueltos por mes, últimos 12 meses">
          {marcas(salto, tope, salto).map((v) => (
            <g key={v}>
              <line className="gl" x1={m.l} x2={W - m.r} y1={y(v)} y2={y(v)} />
              <text className="ax" x={m.l - 8} y={y(v) + 4} textAnchor="end">{v}</text>
            </g>
          ))}
          {datos.map((d, i) => {
            const x0 = m.l + bw * i;
            const cx = x0 + bw / 2;
            const actual = i === datos.length - 1;
            return (
              <g key={d.full} className="hit" data-i={i} tabIndex={0} aria-label={`${d.full}: ${d.cre} creados, ${d.res} resueltos`} opacity={actual ? 0.6 : undefined}>
                <rect className="band" x={x0 + 1} y={m.t} width={bw - 2} height={ih} rx={6} />
                <path d={forma(cx - barra - 1, (ih * d.cre) / tope)} fill="var(--s-cre)" />
                <path d={forma(cx + 1, (ih * d.res) / tope)} fill="var(--s-res)" />
                {i % cada === (datos.length - 1) % cada && (
                  <text className="ax" x={cx} y={alto - 8} textAnchor="middle">{d.lbl}{actual ? "*" : ""}</text>
                )}
              </g>
            );
          })}
          <line className="base" x1={m.l} x2={W - m.r} y1={y(0)} y2={y(0)} />
          <text className="ax" x={m.l - 8} y={y(0) + 4} textAnchor="end">0</text>
        </svg>
      )}
      {globo}
    </div>
  );
}

export function GraficoTipos({ conteo, total, elegido, onElegir }: {
  conteo: Partial<Record<TipoFalla, number>>;
  total: number;
  elegido: TipoFalla | null;
  onElegir: (k: TipoFalla | null) => void;
}) {
  const [encima, setEncima] = useState<TipoFalla | null>(null);
  const resaltado = elegido ?? encima;
  const filas = TIPOS.map((t) => ({ ...t, v: conteo[t.k] ?? 0 }))
    .filter((f) => f.v || f.k === elegido)
    .sort((a, b) => Number(a.k === "otro") - Number(b.k === "otro") || b.v - a.v);
  const S = 168;
  const r = 64;
  const grosor = 20;
  const C = 2 * Math.PI * r;
  const conDatos = filas.filter((f) => f.v);
  const hueco = conDatos.length > 1 ? 2 : 0;
  const segmentos = conDatos.map((f, i) => ({
    ...f,
    largo: (C * f.v) / total,
    desde: (C * conDatos.slice(0, i).reduce((s, x) => s + x.v, 0)) / total,
  }));

  return (
    <div className="tk-donut">
      <svg width={S} height={S} className={resaltado ? "hl" : undefined} role="img" aria-label={`${total} fallas en 12 meses`}>
        <circle cx={S / 2} cy={S / 2} r={r} fill="none" stroke="var(--track)" strokeWidth={grosor} />
        {segmentos.map((s) => (
          <circle
            key={s.k}
            className={resaltado === s.k ? "sg on" : "sg"}
            cx={S / 2} cy={S / 2} r={r} fill="none" stroke={s.c} strokeWidth={grosor}
            strokeDasharray={`${Math.max(0, s.largo - hueco)} ${C}`}
            strokeDashoffset={-s.desde}
            transform={`rotate(-90 ${S / 2} ${S / 2})`}
          />
        ))}
        <text className="dn-n" x={S / 2} y={S / 2 + 6} textAnchor="middle">{total}</text>
        <text className="dn-l" x={S / 2} y={S / 2 + 24} textAnchor="middle">FALLAS · 12 M</text>
      </svg>
      <ul className="tk-tl">
        {filas.map((f) => (
          <li key={f.k}>
            <button
              type="button"
              className={elegido === f.k ? "on" : undefined}
              aria-pressed={elegido === f.k}
              title={`Filtrar últimos tickets por ${f.n}`}
              onMouseEnter={() => setEncima(f.k)}
              onMouseLeave={() => setEncima(null)}
              onClick={() => onElegir(elegido === f.k ? null : f.k)}
            >
              <i style={{ background: f.c }} />
              <span>{f.n}</span>
              <b>{f.v}</b>
              <em>{pct(f.v, total)}%</em>
            </button>
          </li>
        ))}
        {!filas.length && <li className="tk-empty">Sin fallas en el período</li>}
      </ul>
    </div>
  );
}

const diaMes = (ms: number) => `${pad(new Date(ms).getUTCDate())}/${pad(new Date(ms).getUTCMonth() + 1)}`;

export function GraficoResolucion({ datos }: { datos: ReturnType<typeof serieSemanas> }) {
  const [ref, W] = useAncho();
  const { eventos, globo } = useGlobo((i) => {
    const d = datos[i];
    return (
      <>
        <b>Semana {diaMes(d.a)} – {diaMes(d.a + 6 * DIA)}{d.actual ? " (en curso)" : ""}</b>
        <br />
        {d.v === null ? "Sin tickets resueltos" : `${durFmt(d.v)} promedio · ${d.n} ${plural(d.n, "ticket", "tickets")}`}
        {d.v !== null && d.v > SLA_H && (<><br /><span style={{ color: "#FFB4AE" }}>Sobre el SLA</span></>)}
      </>
    );
  });

  const alto = 230;
  const m = { t: 14, r: 14, b: 26, l: 34 };
  const iw = W - m.l - m.r;
  const ih = alto - m.t - m.b;
  const mx = Math.max(SLA_H * 1.25, ...datos.map((d) => d.v ?? 0));
  const salto = paso(mx / 4);
  const tope = Math.ceil(mx / salto) * salto;
  const x = (i: number) => m.l + (iw * i) / (datos.length - 1);
  const y = (v: number) => m.t + ih - (ih * v) / tope;
  const cada = iw / datos.length < 40 ? 2 : 1;
  const cw = iw / (datos.length - 1);
  // La línea se corta en las semanas sin resueltos
  const linea = datos.map((d, i) => (d.v === null ? "" : `${i && datos[i - 1].v !== null ? "L" : "M"}${x(i).toFixed(1)} ${y(d.v).toFixed(1)}`)).join("");

  return (
    <div className="chart" ref={ref} {...eventos}>
      {W > 0 && (
        <svg width={W} height={alto} role="img" aria-label="Tiempo promedio de resolución por semana">
          {marcas(0, tope, salto).map((v) => (
            <g key={v}>
              <line className={v ? "gl" : "base"} x1={m.l} x2={W - m.r} y1={y(v)} y2={y(v)} />
              <text className="ax" x={m.l - 8} y={y(v) + 4} textAnchor="end">{v}h</text>
            </g>
          ))}
          <line x1={m.l} x2={W - m.r} y1={y(SLA_H)} y2={y(SLA_H)} stroke="var(--red)" strokeWidth={1.5} strokeDasharray="5 4" />
          <path d={linea} fill="none" stroke="var(--s-out)" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {datos.map((d, i) => {
            const sobre = d.v !== null && d.v > SLA_H;
            return (
              <g key={d.a} className="hit" data-i={i} tabIndex={0} aria-label={`Semana del ${diaMes(d.a)}: ${d.v === null ? "sin tickets resueltos" : `${durFmt(d.v)} promedio`}`}>
                <rect className="band" x={x(i) - cw / 2} y={m.t} width={cw} height={ih} rx={6} />
                {d.v !== null && (
                  <circle cx={x(i)} cy={y(d.v)} r={sobre ? 4.5 : 3.5} fill={sobre ? "var(--red)" : "var(--paper)"} stroke={sobre ? "var(--red)" : "var(--s-out)"} strokeWidth={2} />
                )}
                {i % cada === (datos.length - 1) % cada && (
                  <text className="ax" x={x(i)} y={alto - 8} textAnchor="middle">{diaMes(d.a)}</text>
                )}
              </g>
            );
          })}
        </svg>
      )}
      {globo}
    </div>
  );
}

export function RankingTiendas({ filas, elegida, onElegir }: {
  /** Todas las tiendas, ordenadas de más a menos incidencias. */
  filas: { id: string; nombre: string; v: number }[];
  elegida: string | null;
  onElegir: (id: string | null) => void;
}) {
  const mx = Math.max(1, filas[0]?.v ?? 0);
  const posicion = filas.findIndex((f) => f.id === elegida);
  const fila = (f: (typeof filas)[number], i: number) => (
    <li key={f.id}>
      <button type="button" className={elegida === f.id ? "on" : undefined} title={`Ver el panel de ${f.nombre}`} onClick={() => onElegir(elegida === f.id ? null : f.id)}>
        <span className="rk">{i + 1}</span>
        <span className="nm">{f.nombre}</span>
        <span className="tr"><i style={{ width: `${pct(f.v, mx)}%` }} /></span>
        <b>{f.v}</b>
      </button>
    </li>
  );
  return (
    <ul className={elegida ? "tk-top has-sel" : "tk-top"}>
      {filas.slice(0, 8).map(fila)}
      {posicion >= 8 && (<><li className="gap" aria-hidden="true" />{fila(filas[posicion], posicion)}</>)}
    </ul>
  );
}
