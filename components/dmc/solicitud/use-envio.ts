"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { enviarReporte, type PedidoEnvio, type ResultadoEnvio } from "@/lib/adjuntos/envio-navegador";

// Estado del envío de un reporte: avance de la subida, un solo envío a la vez, cancelar
// y aviso del navegador si se intenta salir mientras se envía.

export function useEnvio() {
  const [enviando, setEnviando] = useState(false);
  const [avance, setAvance] = useState<number | null>(null);
  const candado = useRef(false);
  const corte = useRef<AbortController | null>(null);

  useEffect(() => () => corte.current?.abort(), []);
  useEffect(() => {
    if (!enviando) return;
    const salir = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", salir);
    return () => window.removeEventListener("beforeunload", salir);
  }, [enviando]);

  /** null si ya había un envío en curso (doble clic, doble Enter). */
  const enviar = useCallback(async (p: Omit<PedidoEnvio, "alAvanzar" | "senal">): Promise<ResultadoEnvio | null> => {
    if (candado.current) return null;
    candado.current = true;
    const control = new AbortController();
    corte.current = control;
    setEnviando(true);
    setAvance(null);
    try {
      return await enviarReporte({ ...p, alAvanzar: setAvance, senal: control.signal });
    } finally {
      candado.current = false;
      setEnviando(false);
      setAvance(null);
    }
  }, []);

  const cancelar = useCallback(() => corte.current?.abort(), []);

  return { enviando, avance, enviar, cancelar };
}
