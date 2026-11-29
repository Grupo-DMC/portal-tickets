import type { ReactNode } from "react";

/** Indicador del resumen. `tono` pinta el valor: "bad" cuando hay algo que atender. */
export function Kpi({ titulo, valor, detalle, tono }: { titulo: string; valor: string; detalle?: string; tono?: "bad" | "warn" | "ok" }) {
  const color = tono === "bad" ? "#a3312b" : tono === "warn" ? "#85570c" : tono === "ok" ? "#1f6b45" : "#2b2823";
  return (
    <div className="panel flex flex-col gap-1.5 px-3.5 py-[13px]" style={tono === "bad" ? { boxShadow: "inset 0 0 0 1px #f6d3cf" } : undefined}>
      <div className="min-h-[26px] text-[10.5px] leading-[1.3] tracking-[.06em] text-mute-2 uppercase">{titulo}</div>
      <div className="text-[27px] leading-[1.1] font-medium tracking-[-.02em] whitespace-nowrap" style={{ color }}>{valor}</div>
      <div className="truncate text-[11px] text-mute-2">{detalle ?? " "}</div>
    </div>
  );
}

/** Aviso en línea (no bloquea): para datos que aún no llegan de la base. */
export function Aviso({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div role="status" className="mb-3.5 rounded-[10px] bg-[#fbf1d9] px-4 py-3 shadow-[inset_0_0_0_1px_#f5e3bd]">
      <div className="text-[13px] font-medium text-[#85570c]">{titulo}</div>
      <div className="mt-0.5 text-[12.5px] text-mute">{children}</div>
    </div>
  );
}
