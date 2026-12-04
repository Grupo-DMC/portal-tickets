"use client";

// Avance del envío, con la barra del prototipo (`.lr-pg`) y la salida para cancelarlo.

export function AvanceEnvio({ avance, onCancelar }: { avance: number | null; onCancelar: () => void }) {
  const pct = avance === null ? null : Math.floor(avance * 100);
  return (
    <div className="ad-av">
      <div className="lr-pg" role="progressbar" aria-label="Avance del envío" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined}>
        <i className={pct === null ? "ad-ind" : undefined} style={{ width: `${pct ?? 100}%` }} />
      </div>
      <p aria-live="polite">
        <span>{pct === null ? "Guardando…" : `Subiendo archivos… ${pct}%`}</span>
        {pct !== null && <button type="button" className="lnk" onClick={onCancelar}>Cancelar envío</button>}
      </p>
    </div>
  );
}
