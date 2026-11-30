import { ICONOS } from "../iconos";

// Íconos del prototipo (viewBox 24×24, trazo 2) y piezas compartidas del portal de tienda.

export const P = {
  check: ICONOS.check,
  clock: ICONOS.reloj,
  x: ICONOS.cerrar,
  mas: ICONOS.mas,
  file: ICONOS.archivo,
  flecha: ICONOS.flecha,
  izq: ICONOS.izquierda,
  der: ICONOS.derecha,
  enviar: ICONOS.enviar,
  buscar: ICONOS.buscar,
  tel: "M5 4h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
  repetir: "M4 4v6h6M20 20v-6h-6M5.5 15a7 7 0 0 0 12.3 2.3M18.5 9A7 7 0 0 0 6.2 6.7",
  camara: ICONOS.camara,
  video: "M3 7h12v10H3zM15 10l6-3v10l-6-3",
  subir: "M12 4v11M7 9l5-5 5 5M4 20h16",
  play: "M8 5v14l11-7z",
  duda: "M12 17h.01M9.1 9a3 3 0 1 1 4 2.8c-.7.4-1.1 1-1.1 1.7V14",
} as const;

export const Ic = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);
