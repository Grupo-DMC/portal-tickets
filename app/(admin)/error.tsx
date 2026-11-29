"use client";

/* Red de seguridad de las pantallas del portal: un error al leer datos (base
   inalcanzable, variable de entorno ausente) no deja la pantalla en blanco ni
   muestra detalles internos. El detalle va al log del servidor. */
export default function ErrorApp({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <section className="panel mx-auto mt-10 max-w-[520px] px-6 py-7 text-center">
      <div className="kicker">Algo no salió bien</div>
      <h3 className="page-title mb-2">No pudimos cargar esta pantalla</h3>
      <p className="mb-4 text-[13px] text-mute">
        Reintenta en unos segundos. Si el problema continúa, avisa a tu ejecutivo de cuenta de DMC.
      </p>
      {error.digest && <p className="mb-4 text-[11.5px] text-mute-3">Código de referencia: {error.digest}</p>}
      <button type="button" className="btn btn-primary" onClick={reset}>Reintentar</button>
    </section>
  );
}
