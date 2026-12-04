"use client";

import { unstable_rethrow, useRouter } from "next/navigation";
import { useCallback, useOptimistic, useTransition } from "react";
import type { ResultadoMesa } from "@/app/actions/mesa";
import { conTicket } from "@/lib/dmc/mesa";
import type { FichaPedida } from "@/lib/dmc/mesa-ficha";
import { useToast } from "../toast";

/** Abre y cierra la ficha cambiando la URL (?ticket=FOLIO), para que se pueda enlazar. */
export function useFicha(base: string, ficha: FichaPedida | null) {
  const router = useRouter();
  const [, transicion] = useTransition();
  const [folio, pedir] = useOptimistic<string | null>(ficha?.folio ?? null);
  const abrir = (f: string) => transicion(() => { pedir(f); router.push(conTicket(base, f), { scroll: false }); });
  const cerrar = () => transicion(() => { pedir(null); router.replace(base, { scroll: false }); });
  return { folio, abrir, cerrar };
}

/** Ejecuta una acción de la mesa: avisa el resultado y, si la pantalla quedó atrasada, la vuelve a leer. */
export function useAccion() {
  const router = useRouter();
  const toast = useToast();
  const [pendiente, transicion] = useTransition();
  const ejecutar = useCallback(
    (accion: () => Promise<ResultadoMesa>, al: { exito?: () => void; error?: (mensaje: string) => void } = {}) => {
      transicion(async () => {
        try {
          const r = await accion();
          if (r.ok) {
            if (r.aviso) toast(r.aviso);
            al.exito?.();
            return;
          }
          if (r.error && al.error) al.error(r.error);
          else toast(r.aviso);
          if (r.recargar) router.refresh();
        } catch (err) {
          unstable_rethrow(err);
          toast("No se pudo guardar. Revisa tu conexión e intenta de nuevo.");
        }
      });
    },
    [router, toast],
  );
  return { pendiente, ejecutar };
}
