import Link from "next/link";
import { HORARIO_SOPORTE, hrefReportes, type LineaSoporte, type ReportesSoporte } from "@/lib/dmc/local";
import { ChatSoporte, TabsSoporte } from "./chat-soporte";
import { Ic, P } from "./ic";
import { FilaReporteLocal } from "./piezas";

// Soporte (lpSoporte del prototipo): chat con la mesa de ayuda, horario y la lista de
// reportes de la tienda con pestañas En curso / Anteriores. Si el chat todavía no existe
// en la base (sql/007), queda solo "Llamar", el horario y la lista de reportes.

export function SoporteLocal({ chat, lineas, hayNuevos, reportes, tab, telefono, nombre, soloLectura = false }: {
  chat: boolean;
  lineas: LineaSoporte[];
  hayNuevos: boolean;
  reportes: ReportesSoporte;
  tab: "abiertos" | "otros";
  telefono: string | null;
  nombre: string;
  /** Un admin mirando con «Ver como tienda»: se ve la conversación, sin escribir ni marcar leído. */
  soloLectura?: boolean;
}) {
  const lista = tab === "abiertos" ? reportes.abiertos : reportes.otros;
  const llamar = telefono && (
    <a className="btn-out sm" href={`tel:${telefono}`}><Ic d={P.tel} />Llamar</a>
  );
  return (
    <>
      <h1 className="lp-h1">Soporte</h1>
      <p className="lp-sub">Habla con la mesa de ayuda de DMC.</p>
      <div className="lp-sgrid">
        {chat ? (
          <ChatSoporte lineas={lineas} hayNuevos={hayNuevos} nombre={nombre} llamar={llamar || null} soloLectura={soloLectura} />
        ) : (
          <section className="lp-card">
            <h3>Mesa de ayuda DMC</h3>
            <p style={{ margin: "0 0 14px", fontSize: 14, color: "#5F5766", lineHeight: 1.6 }}>
              El chat todavía no está disponible. Si necesitas ayuda, llama a la mesa de ayuda{telefono ? "" : " (el teléfono aparecerá aquí cuando esté configurado)"}.
            </p>
            {llamar}
          </section>
        )}
        <aside>
          <div className="lp-side-tip">
            <b>¿Es una falla?</b><br />Repórtala en <Link href="/local/reportar">Reportar</Link> para que quede con número y plazo de atención. Por aquí respondemos dudas.
          </div>
          <section className="lp-card lp-sop-tk" style={{ marginTop: 16 }}>
            <h3>Tus reportes<small>{reportes.total}</small></h3>
            <TabsSoporte tab={tab} nAbiertos={reportes.nAbiertos} nOtros={reportes.nOtros} />
            <div className="lp-sop-l">
              {lista.length ? lista.map((t) => <FilaReporteLocal key={t.id} t={t} compacta fecha={t.corta} />)
                : <p className="lp-empty" style={{ padding: 8 }}>{tab === "abiertos" ? "Ninguno en curso." : "Aún no hay reportes anteriores."}</p>}
            </div>
            <p className="lp-sop-hint">Toca un reporte para verlo o escribir sobre él. Si una falla vuelve, ábrelo y repórtala de nuevo.</p>
            <Link className="btn-out sm lp-sop-all" href={hrefReportes({})}>Ver todos mis reportes<Ic d={P.flecha} /></Link>
          </section>
          <section className="lp-card">
            <h3>Horario</h3>
            <p style={{ margin: 0, fontSize: 13, color: "#5F5766", lineHeight: 1.6 }}>{HORARIO_SOPORTE[0]}<br />{HORARIO_SOPORTE[1]}</p>
          </section>
        </aside>
      </div>
    </>
  );
}
