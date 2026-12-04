"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { guardarPreferenciasAvisosAction, marcarAvisoLeidoAction, marcarTodoLeidoAction, type ResultadoAviso } from "@/app/actions/avisos";
import { conLeidos, esAviso, recienLlegados, textoPlano, type Preferencias, type VistaAvisos } from "@/lib/dmc/avisos";
import { useToast } from "../toast";
import { avisoEnPantalla, ding, useAvisosDelEquipo } from "./equipo";

// El estado de la campanita. Se refresca sin recargar la página y sin martillar la base:
// al entrar, al abrirla, al volver a la pestaña y cada dos minutos mientras se usa.

const CADA_VISIBLE = 120_000;
/** Con la pestaña en segundo plano solo se consulta si hay que avisar en pantalla o con sonido. */
const CADA_OCULTA = 180_000;
const AL_VOLVER = 20_000;
const AL_ABRIR = 5_000;
/** Sin uso por este rato se deja de consultar: una pestaña olvidada no mantiene viva la sesión. */
const INACTIVO = 60 * 60_000;
const TIC = 30_000;

export function useAvisos(abrirTicket: (folio: string) => void) {
  const toast = useToast();
  const equipo = useAvisosDelEquipo();
  const [vista, setVista] = useState<VistaAvisos | null>(null);
  const [fallo, setFallo] = useState(false);

  const ultimo = useRef(0);
  const enCurso = useRef(false);
  const actividad = useRef(0);
  /** Cambia con cada escritura: una lectura que empezó antes ya no sirve. */
  const version = useRef(0);
  const marcados = useRef(new Set<number>());
  const marcadoHasta = useRef(0);
  const conocido = useRef<number | null>(null);
  const preferencias = useRef<Preferencias | null>(null);
  const enEquipo = useRef(equipo);
  const abrir = useRef(abrirTicket);
  useEffect(() => { enEquipo.current = equipo; abrir.current = abrirTicket; });

  const llegaron = useCallback((v: VistaAvisos) => {
    // La primera lectura no avisa: es lo que ya estaba.
    if (conocido.current !== null) {
      const nuevos = recienLlegados(v, conocido.current);
      if (nuevos.length) {
        if (enEquipo.current) {
          for (const n of nuevos.slice(0, 3)) {
            avisoEnPantalla("Tickets DMC", [textoPlano(n.texto), n.sub].filter(Boolean).join("\n"), `dmc-tk-${n.id}`, () => { if (n.folio) abrir.current(n.folio); });
          }
        }
        if (v.prefs.sonido) ding();
      }
    }
    conocido.current = Math.max(conocido.current ?? 0, v.hasta);
  }, []);

  const refrescar = useCallback(async (desfase = 0) => {
    if (enCurso.current || Date.now() - ultimo.current < desfase) return;
    enCurso.current = true;
    ultimo.current = Date.now();
    const antes = version.current;
    try {
      const r = await fetch("/api/avisos", { method: "POST", cache: "no-store", credentials: "same-origin" });
      const d = r.ok ? ((await r.json()) as { ok: boolean; vista?: VistaAvisos }) : null;
      if (!d?.ok || !d.vista) { setFallo(true); return; }
      if (antes !== version.current) { ultimo.current = 0; return; }
      const v = conLeidos(d.vista, marcados.current, marcadoHasta.current);
      preferencias.current = v.prefs;
      llegaron(v);
      setVista(v);
      setFallo(false);
    } catch {
      setFallo(true);
    } finally {
      enCurso.current = false;
    }
  }, [llegaron]);

  useEffect(() => {
    actividad.current = Date.now();
    void refrescar();
    const tocar = () => { actividad.current = Date.now(); };
    const alVolver = () => {
      if (document.visibilityState !== "visible") return;
      tocar();
      void refrescar(AL_VOLVER);
    };
    const tic = setInterval(() => {
      if (Date.now() - actividad.current > INACTIVO) return;
      const oculta = document.visibilityState !== "visible";
      if (oculta && !enEquipo.current && !preferencias.current?.sonido) return;
      void refrescar(oculta ? CADA_OCULTA : CADA_VISIBLE);
    }, TIC);
    document.addEventListener("pointerdown", tocar);
    document.addEventListener("keydown", tocar);
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      clearInterval(tic);
      document.removeEventListener("pointerdown", tocar);
      document.removeEventListener("keydown", tocar);
      document.removeEventListener("visibilitychange", alVolver);
    };
  }, [refrescar]);

  const escribir = useCallback(async (accion: () => Promise<ResultadoAviso>) => {
    version.current++;
    let r: ResultadoAviso;
    try { r = await accion(); } catch { r = { ok: false, aviso: "No se pudo guardar. Revisa tu conexión." }; }
    version.current++;
    if (!r.ok) toast(r.aviso);
    return r;
  }, [toast]);

  const marcarUno = useCallback(async (id: number) => {
    marcados.current.add(id);
    setVista((v) => v && conLeidos(v, new Set([id]), 0));
    const r = await escribir(() => marcarAvisoLeidoAction(id));
    if (!r.ok) { marcados.current.delete(id); void refrescar(); }
  }, [escribir, refrescar]);

  const marcarTodo = useCallback(async () => {
    if (!vista?.hasta) return;
    const anterior = marcadoHasta.current;
    const hasta = vista.hasta;
    marcadoHasta.current = hasta;
    // Como el prototipo, solo cambia a la vista lo que sumaba al número.
    setVista({ ...vista, lista: vista.lista.map((n) => (esAviso(n, vista.prefs) ? { ...n, leido: true } : n)) });
    const r = await escribir(() => marcarTodoLeidoAction(hasta));
    if (!r.ok) { marcadoHasta.current = anterior; void refrescar(); }
  }, [vista, escribir, refrescar]);

  const guardar = useCallback(async (p: Preferencias) => {
    const r = await escribir(() => guardarPreferenciasAvisosAction(p));
    if (r.ok) {
      preferencias.current = p;
      setVista((v) => v && { ...v, prefs: p });
    }
    return r;
  }, [escribir]);

  return { vista, fallo, equipo, refrescar, alAbrir: useCallback(() => void refrescar(AL_ABRIR), [refrescar]), marcarUno, marcarTodo, guardar };
}

export type Avisos = ReturnType<typeof useAvisos>;
