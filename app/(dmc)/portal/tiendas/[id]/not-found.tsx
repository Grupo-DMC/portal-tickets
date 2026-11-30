import Link from "next/link";

/* Tienda inexistente o de otra empresa: mismo mensaje, sin revelar cuál de los dos. */
export default function NoEncontrada() {
  return (
    <div className="empty-v">
      <h2>No encontramos esa tienda</h2>
      <p>Revisa el enlace o búscala en la lista de tiendas.</p>
      <p><Link href="/portal/tiendas" className="lnk">Volver a Tiendas</Link></p>
    </div>
  );
}
