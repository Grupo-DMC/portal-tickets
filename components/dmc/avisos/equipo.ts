"use client";

import { useSyncExternalStore } from "react";

// Lo que es de ESTE equipo y no de la cuenta: «Avisos del navegador en este equipo»
// (localStorage, como el prototipo) y el sonido al llegar un aviso.

const CLAVE = "dmc-tk-ntf";
const CAMBIO = "dmc-tk-ntf-cambio";
/** Si el navegador no deja guardar (modo privado), vale solo mientras dure la pestaña. */
let sinAlmacen: boolean | null = null;

function leer(): boolean {
  if (sinAlmacen !== null) return sinAlmacen;
  try {
    return JSON.parse(localStorage.getItem(CLAVE) ?? "{}")?.navegador === true;
  } catch {
    return false;
  }
}

export function guardarAvisosDelEquipo(activos: boolean) {
  try {
    localStorage.setItem(CLAVE, JSON.stringify({ navegador: activos }));
    sinAlmacen = null;
  } catch {
    sinAlmacen = activos;
  }
  window.dispatchEvent(new Event(CAMBIO));
}

function suscribir(avisar: () => void) {
  window.addEventListener("storage", avisar);
  window.addEventListener(CAMBIO, avisar);
  return () => {
    window.removeEventListener("storage", avisar);
    window.removeEventListener(CAMBIO, avisar);
  };
}

export const useAvisosDelEquipo = () => useSyncExternalStore(suscribir, leer, () => false);

/** Pide permiso (solo desde un clic). Devuelve el motivo si no se puede. */
export async function pedirPermiso(): Promise<"ok" | "denegado" | "sin-soporte"> {
  try {
    if (!("Notification" in window)) return "sin-soporte";
    const p = Notification.permission === "default" ? await Notification.requestPermission() : Notification.permission;
    return p === "granted" ? "ok" : "denegado";
  } catch {
    return "sin-soporte";
  }
}

export function avisoEnPantalla(titulo: string, cuerpo: string, etiqueta: string, alAbrir: () => void) {
  try {
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const n = new Notification(titulo, { body: cuerpo, tag: etiqueta });
    n.onclick = () => {
      window.focus();
      n.close();
      alAbrir();
    };
  } catch {
    // Algunos navegadores de celular no permiten crear avisos desde la página.
  }
}

let audio: AudioContext | null = null;

/** El navegador solo deja sonar después de un clic: se llama al guardar las preferencias y al abrir la campanita. */
export function prepararSonido() {
  try {
    audio ??= new AudioContext();
    if (audio.state === "suspended") void audio.resume();
  } catch {
    audio = null;
  }
}

/** Un «ding» corto. */
export function ding() {
  try {
    prepararSonido();
    if (!audio || audio.state !== "running") return;
    const t = audio.currentTime;
    const osc = audio.createOscillator();
    const vol = audio.createGain();
    osc.frequency.value = 880;
    vol.gain.setValueAtTime(0.0001, t);
    vol.gain.exponentialRampToValueAtTime(0.12, t + 0.02);
    vol.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
    osc.connect(vol).connect(audio.destination);
    osc.start(t);
    osc.stop(t + 0.36);
  } catch {
    // Sin audio disponible: el número rojo ya avisa.
  }
}
