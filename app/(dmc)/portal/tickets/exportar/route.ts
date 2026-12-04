import { PRIOS } from "@/lib/dmc/catalogos";
import { CABECERA_TICKETS, csv, filasTickets, slug } from "@/lib/dmc/exportar";
import { iso, plural } from "@/lib/dmc/formato";
import { aplicar, leerFiltros } from "@/lib/dmc/lista";
import { contexto } from "@/lib/dmc/portal";
import { datosPortalVista } from "@/lib/dmc/servidor/datos";
import { generarPdf, respuestaCsv, respuestaPdf } from "@/lib/dmc/servidor/pdf";

// GET /portal/tickets/exportar?formato=csv|pdf&<filtros de la lista>[&ids=TKT-…,TKT-…]
// Exporta lo que se ve (mismos filtros, sin paginar) o lo seleccionado. Solo
// tickets de la empresa de la sesión: un id ajeno en `ids` simplemente no existe.
export async function GET(req: Request) {
  const { datos } = await datosPortalVista();
  const url = new URL(req.url);
  const c = contexto(datos);
  const ids = (url.searchParams.get("ids") ?? "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 5000);
  const lista = ids.length
    ? (() => { const s = new Set(ids); return datos.tickets.filter((t) => s.has(t.id)).sort((a, b) => b.creado - a.creado); })()
    : aplicar(datos.tickets, leerFiltros(url.searchParams), c).lista;
  const nombre = `tickets-${slug(datos.empresa.nombre)}-${iso(datos.ahora)}`;

  if (url.searchParams.get("formato") === "pdf") {
    const filas = filasTickets(lista, c.tiendaOf, datos.ahora).map((r) => [r[0], r[1], r[2], r[3], r[6], r[7], r[8], r[11]]);
    const bytes = await generarPdf(`Tickets ${datos.empresa.nombre}`, datos.empresa.nombre, datos.ahora, [
      { k: "titulo", texto: `Tickets · ${datos.empresa.nombre}`, sub: `${lista.length} ${plural(lista.length, "ticket", "tickets")}${ids.length ? " seleccionados" : " de la lista"}` },
      { k: "tabla", cabecera: ["N° ticket", "Estado", "Prioridad", "Tienda", "Tipo de falla", "Técnico", "Creado", "SLA"], anchos: [12, 9, 8, 20, 18, 14, 12, 12], filas },
      { k: "nota", texto: `Prioridades: ${Object.values(PRIOS).map((p) => p.n).join(", ")}. SLA de 48 h desde el ingreso.` },
    ]);
    return respuestaPdf(bytes, `${nombre}.pdf`);
  }
  return respuestaCsv(csv([CABECERA_TICKETS, ...filasTickets(lista, c.tiendaOf, datos.ahora)]), `${nombre}.csv`);
}
