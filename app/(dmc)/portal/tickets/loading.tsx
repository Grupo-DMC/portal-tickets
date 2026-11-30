/* Mientras el servidor arma la lista: mismo encabezado y un aviso, sin saltos. */
export default function Cargando() {
  return (
    <>
      <div className="ph"><div><h1 className="tl-h1">Tickets</h1><p className="tl-sub">Cargando tickets…</p></div></div>
      <article className="card tl-card" aria-busy="true">
        <div className="tl-empty"><b>Cargando tickets</b>Estamos trayendo la información de tus tiendas.</div>
      </article>
    </>
  );
}
