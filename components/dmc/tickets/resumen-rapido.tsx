"use client";

import { useCallback, useState } from "react";
import { esPrueba, type Ticket, type Tienda } from "@/lib/dmc/tickets";
import { ResumenTicket } from "../panel/resumen";

// Clic en un ticket: resumen a la derecha (openTicket del prototipo). Lo usan la ficha
// de la tienda y el historial del detalle; solo con los tickets que la página ya tiene.

export type DatosResumen = { tickets: Ticket[]; tiendas: Tienda[]; ahora: number; usuario: string };

export function useResumenRapido(d: DatosResumen) {
  const [abierto, setAbierto] = useState<{ id: string; on: boolean } | null>(null);
  /** false si el ticket no está en la página (quien llama navega al detalle). */
  const ver = useCallback((id: string) => {
    if (!d.tickets.some((t) => t.id === id)) return false;
    setAbierto({ id, on: true });
    return true;
  }, [d.tickets]);
  const t = abierto ? (d.tickets.find((x) => x.id === abierto.id) ?? null) : null;
  const tienda = t ? (d.tiendas.find((x) => x.id === t.tienda) ?? { id: t.tienda, nombre: t.tienda, mall: null, zona: "", equipos: [] }) : null;
  const hoja = (
    <ResumenTicket
      ticket={t}
      tienda={tienda}
      ahora={d.ahora}
      usuario={d.usuario}
      solucion={t?.solucion ?? ""}
      prueba={t && tienda ? esPrueba(t, tienda.nombre) : false}
      abierto={!!abierto?.on}
      onCerrar={() => setAbierto((a) => a && { ...a, on: false })}
    />
  );
  return { ver, hoja };
}
