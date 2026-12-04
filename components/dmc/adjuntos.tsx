import type { AdjuntoVista } from "@/lib/dmc/adjunto-vista";

// Adjuntos de un ticket, con las clases `.td-files` del prototipo. Cada uno abre en una
// pestaña nueva a través de /api/adjuntos/{id}.

export function ListaAdjuntos({ adjuntos }: { adjuntos: AdjuntoVista[] }) {
  if (!adjuntos.length) return null;
  return (
    <div className="td-files">
      {adjuntos.map((a) => (
        <a key={a.id} href={`/api/adjuntos/${a.id}`} target="_blank" rel="noopener">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={a.mime.startsWith("video/") ? "M3 7h12v10H3zM15 10l6-3v10l-6-3" : "M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4"} />
          </svg>
          {a.nombre}
        </a>
      ))}
    </div>
  );
}
