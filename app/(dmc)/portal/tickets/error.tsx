"use client";

/* Error al leer los tickets: se queda dentro del portal y deja reintentar. */
export default function ErrorTickets({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <article className="card tl-card">
      <div className="tl-empty">
        <b>No pudimos cargar los tickets</b>
        Reintenta en unos segundos. Si continúa, contacta a tu ejecutivo de cuenta de DMC.
        {error.digest && <><br />Código de referencia: {error.digest}</>}
        <p><button type="button" className="btn-pri" onClick={reset}>Reintentar</button></p>
      </div>
    </article>
  );
}
