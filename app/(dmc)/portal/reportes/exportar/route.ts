import { CABECERA_TICKETS, csv, filasTickets, slug } from "@/lib/dmc/exportar";
import { MES_L, durFmt, iso, plural } from "@/lib/dmc/formato";
import { indiceRepetidas, metricas, pctTxt, sinPrueba } from "@/lib/dmc/metricas";
import { contexto } from "@/lib/dmc/portal";
import { analizar, leerFiltrosRp, rango, ticketsDelMes } from "@/lib/dmc/reportes";
import { datosPortalVista } from "@/lib/dmc/servidor/datos";
import { generarPdf, respuestaCsv, respuestaPdf, type BloquePdf } from "@/lib/dmc/servidor/pdf";

// GET /portal/reportes/exportar?informe=mes|tiendas|tickets|analisis&formato=csv|pdf&mes=AAAA-MM&per=&zona=&tienda=
// Todo sale de los datos de la empresa de la sesión, con las mismas métricas de la pantalla.
export async function GET(req: Request) {
  const { datos } = await datosPortalVista();
  const url = new URL(req.url);
  const informe = url.searchParams.get("informe");
  const formato = url.searchParams.get("formato") === "pdf" ? "pdf" : "csv";
  const c = contexto(datos);
  const emp = slug(datos.empresa.nombre);

  if (informe === "mes") {
    const r = ticketsDelMes(datos, url.searchParams.get("mes") ?? "");
    if (!r) return new Response("Mes inválido", { status: 400 });
    const mes = new Date(r.m0);
    const nombreMes = `${MES_L[mes.getUTCMonth()]} ${mes.getUTCFullYear()}`;
    const archivo = `informe-${emp}-${iso(r.m0).slice(0, 7)}`;
    if (formato === "csv") return respuestaCsv(csv([CABECERA_TICKETS, ...filasTickets(r.lista, c.tiendaOf, datos.ahora)]), `${archivo}.csv`);
    const reales = sinPrueba(datos.tickets, c.nombreTienda);
    const rep = indiceRepetidas(reales, datos.ahora);
    const m = metricas(r.lista, datos.ahora, rep);
    const porTienda = datos.tiendas.filter((t) => t.activa).map((tn) => {
      const x = metricas(r.lista.filter((t) => t.tienda === tn.id), datos.ahora, rep);
      return [tn.nombre, String(x.n), String(x.abiertos), pctTxt(x.sla), x.res == null ? "—" : durFmt(x.res), String(x.rep)];
    }).filter((f) => f[1] !== "0");
    return respuestaPdf(await generarPdf(`Informe ${nombreMes}`, datos.empresa.nombre, datos.ahora, [
      { k: "titulo", texto: `Informe mensual · ${nombreMes}`, sub: `${datos.empresa.nombre} · todas las tiendas` },
      { k: "kpis", items: [["Tickets", String(m.n)], ["Resueltos a tiempo", pctTxt(m.sla)], ["Asignación prom.", m.asig == null ? "—" : durFmt(m.asig)], ["Resolución prom.", m.res == null ? "—" : durFmt(m.res)], ["Fallas repetidas", String(m.rep)]] },
      { k: "tabla", titulo: "Por tienda", cabecera: ["Tienda", "Tickets", "Abiertos", "A tiempo", "Resolución", "Repetidas"], anchos: [34, 10, 10, 12, 12, 10], filas: porTienda },
      { k: "nota", texto: "A tiempo: resuelto en 48 h o menos desde el ingreso. Los datos de prueba no se cuentan." },
    ]), `${archivo}.pdf`);
  }

  const a = analizar(datos, leerFiltrosRp(url.searchParams));
  const [ini] = rango(datos.ahora, a.f.per, 0);
  const tag = `${iso(ini).slice(0, 7)}_${iso(datos.ahora).slice(0, 7)}`;
  if (informe === "tickets") {
    return respuestaCsv(csv([CABECERA_TICKETS, ...filasTickets(a.lista, c.tiendaOf, datos.ahora)]), `tickets-${emp}-${tag}.csv`);
  }
  const filasT = a.filas.map((r) => [r.nombre, r.mall || "Tienda de calle", r.zona, r.n, r.abiertos, r.ok, r.bad, r.sla ?? "", r.asig == null ? "" : r.asig.toFixed(1), r.res == null ? "" : r.res.toFixed(1), r.top ? r.top.n : "", r.rep]);
  if (informe === "tiendas") {
    return respuestaCsv(csv([["Tienda", "Mall", "Zona", "Tickets", "Abiertos", "A tiempo", "Fuera de plazo", "% a tiempo", "Asignación prom. (h)", "Resolución prom. (h)", "Falla más común", "Repetidas"], ...filasT]), `reporte-tiendas-${emp}-${tag}.csv`);
  }
  if (informe === "analisis") {
    const filtro = [a.f.tienda ? a.tiendasZ.find((t) => t.id === a.f.tienda)?.nombre : "", a.f.zona].filter(Boolean).join(", ") || "todas las tiendas";
    const bloques: BloquePdf[] = [
      { k: "titulo", texto: `Análisis del período · ${datos.empresa.nombre}`, sub: `${a.rangoTxt} · ${filtro}` },
      { k: "kpis", items: a.kpis.map((k) => [k.l, k.v] as [string, string]) },
      { k: "tabla", titulo: "Cumplimiento por mes", cabecera: ["Mes", "Tickets", "A tiempo", "Fuera de plazo", "Abiertos en plazo", "% a tiempo"], anchos: [20, 12, 12, 14, 16, 12],
        filas: a.sla.map((s) => [`${s.nombre} ${s.anio}${s.cur ? " (en curso)" : ""}`, String(s.n), String(s.ok), String(s.bad), String(s.pend), s.txt]) },
      { k: "tabla", titulo: "Fallas más frecuentes", cabecera: ["Falla", "Tickets", "%", "Tiendas afectadas"], anchos: [30, 12, 10, 18],
        filas: a.fallas.map((f) => [f.n, String(f.v), `${f.p}%`, String(f.tiendas)]) },
      { k: "tabla", titulo: "Detalle por tienda", cabecera: ["Tienda", "Zona", "Tickets", "Abiertos", "% a tiempo", "Resolución", "Falla más común", "Repetidas"], anchos: [24, 14, 8, 8, 9, 10, 16, 8],
        filas: a.filas.map((r) => [r.nombre, r.zona, String(r.n), String(r.abiertos), pctTxt(r.sla), r.res == null ? "—" : durFmt(r.res), r.top ? r.top.n : "—", String(r.rep)]) },
      { k: "nota", texto: `${a.nRep} ${plural(a.nRep, "equipo volvió", "equipos volvieron")} a fallar dentro de 30 días. A tiempo: resuelto en 48 h o menos. Sin datos de prueba.` },
    ];
    return respuestaPdf(await generarPdf("Análisis del período", datos.empresa.nombre, datos.ahora, bloques), `reporte-${emp}-${tag}.pdf`);
  }
  return new Response("Informe desconocido", { status: 400 });
}
