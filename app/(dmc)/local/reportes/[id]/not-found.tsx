import Link from "next/link";

export default function NoEncontrado() {
  return (
    <div className="empty-v">
      <h2>No encontramos ese reporte</h2>
      <p>Puede que no sea de esta tienda o que el número esté mal escrito.</p>
      <p>
        <Link href="/local/reportes" className="lnk">Volver a Mis reportes</Link>
      </p>
    </div>
  );
}
