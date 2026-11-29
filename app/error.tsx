"use client";

/* Último recurso: errores fuera del layout de la plataforma (p. ej. el login). */
export default function ErrorRaiz({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="grid min-h-screen place-items-center bg-bg p-6 text-ink">
      <section className="panel max-w-[460px] px-6 py-7 text-center">
        <h3 className="page-title mb-2">No pudimos cargar la plataforma</h3>
        <p className="mb-4 text-[13px] text-mute">Reintenta en unos segundos. Si continúa, contacta a tu ejecutivo de cuenta de DMC.</p>
        {error.digest && <p className="mb-4 text-[11.5px] text-mute-3">Código de referencia: {error.digest}</p>}
        <button type="button" className="btn btn-primary" onClick={reset}>Reintentar</button>
      </section>
    </div>
  );
}
