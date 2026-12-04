"use client";

import { useTransition } from "react";
import { salirVista } from "@/app/actions/vista";
import type { InfoVista } from "@/lib/dmc/servidor/vista";

// Franja fija arriba mientras un admin mira el portal de un cliente o de una tienda
// («Ver como» de la mesa de ayuda). Recuerda que es SOLO LECTURA y deja salir.

export function BarraVista({ vista }: { vista: InfoVista }) {
  const [saliendo, transicion] = useTransition();
  const quien = [vista.nombreCliente, vista.modo === "tienda" ? vista.nombreSucursal : ""].filter(Boolean).join(" · ");
  return (
    <div className="vb" role="status">
      <p className="vb-t">
        <span className="vb-dot" aria-hidden="true" />
        Estás viendo como <b>{quien || (vista.modo === "tienda" ? "una tienda" : "un cliente")}</b>
        <span className="vb-ro">Solo lectura</span>
      </p>
      <button type="button" className="vb-x" disabled={saliendo} onClick={() => transicion(async () => { await salirVista(); })}>
        {saliendo ? "Saliendo…" : "Salir"}
      </button>
    </div>
  );
}
