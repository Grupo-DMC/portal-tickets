import Link from "next/link";
import type { FilaReporte, Progreso, TarjetaReporte } from "@/lib/dmc/local";
import { Ic, P } from "./ic";

// Piezas del portal de tienda que se repiten en Inicio, Mis reportes y Soporte.

/** Las cuatro etapas del reporte (lpProg del prototipo). */
export function Avance({ p }: { p: Progreso }) {
  return (
    <>
      <div className="lp-prog">{[1, 2, 3, 4].map((i) => <i key={i} className={i <= p.n ? "on" : undefined} />)}</div>
      <div className="lp-prog-l">
        <b>{p.etiqueta}</b>
        <span>{p.detalle}</span>
      </div>
    </>
  );
}

/** Reporte en curso del Inicio (lpTkCard). */
export function TarjetaEnCurso({ t }: { t: TarjetaReporte }) {
  return (
    <Link href={`/local/reportes/${t.id}`} className="lp-tk">
      <div className="lp-tk-h">
        <b>{t.id}</b>
        <span className={`pill st-${t.estado}`}>{t.estadoN}</span>
      </div>
      <p>{t.resumen}</p>
      <Avance p={t.progreso} />
    </Link>
  );
}

/** Fila de Mis reportes (lpTkRow) o, `compacta`, la angosta de la columna de Soporte. */
export function FilaReporteLocal({ t, compacta = false, fecha }: { t: FilaReporte; compacta?: boolean; fecha?: string }) {
  if (compacta) {
    return (
      <Link href={`/local/reportes/${t.id}`} className="lp-mini">
        <span className="lp-r-ic" style={{ "--c": t.tipoColor } as React.CSSProperties}><Ic d={t.tipoIc} /></span>
        <span className="lp-r-main">
          <b>{t.titulo}</b>
          <small>{t.id}{fecha ? ` · ${fecha}` : ""}</small>
        </span>
        <span className={`pill st-${t.estado}`}>{t.estadoN}</span>
      </Link>
    );
  }
  return (
    <Link href={`/local/reportes/${t.id}`} className={t.abierto ? "lp-row open" : "lp-row"}>
      <span className="lp-r-ic" style={{ "--c": t.tipoColor } as React.CSSProperties}><Ic d={t.tipoIc} /></span>
      <span className="lp-r-main">
        <span className="lp-r-t">
          <b>{t.titulo}</b>
          <span className="lp-r-id">{t.id}</span>
        </span>
        <span className="lp-r-s">{t.sub}</span>
      </span>
      <span className="lp-r-prog">
        <span className="lp-r-steps" aria-hidden="true">{[1, 2, 3, 4].map((i) => <i key={i} className={i <= t.paso ? "on" : undefined} />)}</span>
        <small>
          {t.detalle.kind === "espera" ? <span className="lp-r-wait">{t.detalle.txt}</span> : t.detalle.kind === "conf" ? <span className="lp-r-conf">{t.detalle.txt}</span> : t.detalle.txt}
        </small>
      </span>
      <span className="lp-r-st"><span className={`pill st-${t.estado}`}>{t.estadoN}</span></span>
      <span className="lp-r-go" aria-hidden="true"><Ic d={P.der} /></span>
    </Link>
  );
}
