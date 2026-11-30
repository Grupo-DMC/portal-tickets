"use client";

/* Errores del Sistema de Tickets, dentro de su propio layout y estilos. */
export default function ErrorDmc({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="empty-v">
      <h2>No pudimos cargar la plataforma</h2>
      <p>Reintenta en unos segundos. Si continúa, contacta a tu ejecutivo de cuenta de DMC.</p>
      {error.digest && <p>Código de referencia: {error.digest}</p>}
      <p>
        <button type="button" className="btn-pri" onClick={reset}>Reintentar</button>
      </p>
    </div>
  );
}
