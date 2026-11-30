import Link from "next/link";

/* Folio inexistente o de otra empresa: mismo mensaje, sin revelar cuál de los dos. */
export default function NoEncontrado() {
  return (
    <div className="empty-v">
      <h2>No encontramos ese ticket</h2>
      <p>Revisa el número o búscalo en la lista de tickets.</p>
      <p><Link href="/portal/tickets" className="lnk">Volver a Tickets</Link></p>
    </div>
  );
}
