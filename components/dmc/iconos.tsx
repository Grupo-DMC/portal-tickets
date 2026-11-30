// Trazos de los íconos del prototipo (viewBox 24×24). El tamaño lo da el CSS de cada contexto.

export const ICONOS = {
  panel: "M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z",
  tickets: "M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4zM14 5v2M14 11v2M14 17v2",
  reportes: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  tienda: "M3 9l1.5-5h15L21 9M4 9v11h16V9M3 9h18M9 20v-6h6v6",
  salir: "M15 4h4v16h-4M10 17l5-5-5-5M15 12H3",
  cerrar: "M18 6 6 18M6 6l12 12",
  menu: "M4 6h16M4 12h16M4 18h16",
  buscar: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM20 20l-4-4",
  campana: "M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10 21a2 2 0 0 0 4 0",
  inicio: "M3 11l9-7 9 7v9h-6v-6H9v6H3z",
  mas: "M12 5v14M5 12h14",
  misReportes: "M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v3a2 2 0 0 0 0 4v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-3a2 2 0 0 0 0-4z",
  chat: "M4 5h16v11H8l-4 4z",
  bandeja: "M3 13h5l2 3h4l2-3h5M5 5h14l2 8v6H3v-6z",
  tecnicos: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM2 21a7 7 0 0 1 14 0M17 3.5a4 4 0 0 1 0 7M22 21a7 7 0 0 0-4-6.3",
  clientes: "M3 21h18M5 21V7l7-4 7 4v14M9 9h1M14 9h1M9 13h1M14 13h1M9 17h6",
  alerta: "M12 3 2 20h20L12 3zM12 10v4M12 17h.01",
  check: "M5 12l5 5 9-10",
  reloj: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2",
  usuario: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  archivo: "M6 3h8l4 4v14H6zM14 3v4h4",
  camara: "M4 8h3l2-3h6l2 3h3v11H4zM12 10a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z",
  descargar: "M12 4v11M7 10l5 5 5-5M4 20h16",
  filtros: "M4 6h16M7 12h10M10 18h4",
  abajo: "M6 9l6 6 6-6",
  izquierda: "M15 6l-6 6 6 6",
  derecha: "M9 6l6 6-6 6",
  flecha: "M5 12h14M13 6l6 6-6 6",
  enviar: "M4 12l16-8-6 16-2-7z",
  candado: "M6 11V8a6 6 0 1 1 12 0v3M5 11h14v10H5z",
} as const;
export type NombreIcono = keyof typeof ICONOS;

export function Icono({ nombre, grosor = 2, className }: { nombre: NombreIcono; grosor?: number; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={grosor} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONOS[nombre]} />
    </svg>
  );
}
