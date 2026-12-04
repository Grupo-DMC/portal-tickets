"use client";

import { contadorTxt, sinLeer, type VistaAvisos } from "@/lib/dmc/avisos";
import { plural } from "@/lib/dmc/formato";
import { Icono } from "../iconos";

/** La campanita con su número de avisos sin leer. */
export function Campana({ vista, onAbrir }: { vista: VistaAvisos | null; onAbrir: () => void }) {
  const un = vista ? sinLeer(vista.lista, vista.prefs) : 0;
  return (
    <div className="dd">
      <button
        type="button"
        className="icon-btn"
        id="ntBtn"
        aria-haspopup="dialog"
        aria-controls="shNtf"
        aria-label={un ? `Notificaciones, ${un} ${plural(un, "aviso sin leer", "avisos sin leer")}` : "Notificaciones"}
        onClick={onAbrir}
      >
        <Icono nombre="campana" grosor={1.8} />
        {un > 0 && <span className="nt-badge" id="ntDot" aria-hidden="true">{contadorTxt(un)}</span>}
      </button>
    </div>
  );
}
