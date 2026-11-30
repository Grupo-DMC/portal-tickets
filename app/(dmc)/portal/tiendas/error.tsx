"use client";

export default function ErrorTiendas({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <article className="card">
      <div className="tl-empty">
        <b>No pudimos cargar las tiendas</b>
        Reintenta en unos segundos. Si continúa, contacta a tu ejecutivo de cuenta de DMC.
        {error.digest && <><br />Código de referencia: {error.digest}</>}
        <p><button type="button" className="btn-pri" onClick={reset}>Reintentar</button></p>
      </div>
    </article>
  );
}
