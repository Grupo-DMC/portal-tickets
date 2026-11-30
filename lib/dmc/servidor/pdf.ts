import "server-only";
import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import { stamp } from "../formato";

// Informe en PDF generado en el servidor (los "se genera en el servidor" del
// prototipo). Tabla simple en A4 horizontal con los colores de DMC.

export type BloquePdf =
  | { k: "titulo"; texto: string; sub?: string }
  | { k: "kpis"; items: [string, string][] }
  | { k: "tabla"; titulo?: string; cabecera: string[]; anchos: number[]; filas: string[][] }
  | { k: "nota"; texto: string };

const ANCHO = 842, ALTO = 595, M = 36;
const MORADO = rgb(0.29, 0.13, 0.4), GRIS = rgb(0.37, 0.34, 0.4), LINEA = rgb(0.9, 0.88, 0.92);

// Helvetica estándar usa WinAnsi: lo que no entra se reemplaza para no romper el PDF.
const limpio = (s: string) => s.replace(/[▲]/g, "+").replace(/[▼]/g, "-").replace(/[^\x20-\x7E -ÿ•–—…‘’“”€·]/g, "");

function cortar(f: PDFFont, s: string, tam: number, ancho: number) {
  let t = limpio(s);
  if (f.widthOfTextAtSize(t, tam) <= ancho) return t;
  while (t.length > 1 && f.widthOfTextAtSize(`${t}…`, tam) > ancho) t = t.slice(0, -1);
  return `${t}…`;
}

export async function generarPdf(titulo: string, empresa: string, ahora: number, bloques: BloquePdf[]): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(titulo);
  doc.setAuthor("DMC · Sistema de tickets");
  const f = await doc.embedFont(StandardFonts.Helvetica);
  const fb = await doc.embedFont(StandardFonts.HelveticaBold);
  let page: PDFPage = doc.addPage([ANCHO, ALTO]);
  let y = ALTO - M;
  const pie = () => {
    page.drawText(limpio(`${empresa} · Generado el ${stamp(ahora)} (hora de Santiago) · DMC Sistema de tickets`), { x: M, y: 18, size: 8, font: f, color: GRIS });
  };
  pie();
  const nueva = () => { page = doc.addPage([ANCHO, ALTO]); y = ALTO - M; pie(); };
  const espacio = (h: number) => { if (y - h < 36) nueva(); };

  for (const b of bloques) {
    if (b.k === "titulo") {
      espacio(40);
      page.drawText(limpio(b.texto), { x: M, y: y - 18, size: 18, font: fb, color: MORADO });
      y -= 26;
      if (b.sub) { page.drawText(limpio(b.sub), { x: M, y: y - 10, size: 10, font: f, color: GRIS }); y -= 18; }
      y -= 6;
    } else if (b.k === "kpis") {
      espacio(46);
      const w = (ANCHO - 2 * M) / b.items.length;
      b.items.forEach(([l, v], i) => {
        page.drawText(cortar(f, l, 8, w - 8), { x: M + i * w, y: y - 10, size: 8, font: f, color: GRIS });
        page.drawText(cortar(fb, v, 15, w - 8), { x: M + i * w, y: y - 28, size: 15, font: fb, color: rgb(0.1, 0.07, 0.13) });
      });
      y -= 44;
    } else if (b.k === "nota") {
      espacio(16);
      page.drawText(cortar(f, b.texto, 9, ANCHO - 2 * M), { x: M, y: y - 10, size: 9, font: f, color: GRIS });
      y -= 16;
    } else {
      const total = b.anchos.reduce((s, x) => s + x, 0);
      const xs = b.anchos.map((w) => (w / total) * (ANCHO - 2 * M));
      const encabezado = () => {
        espacio(20);
        page.drawRectangle({ x: M, y: y - 16, width: ANCHO - 2 * M, height: 16, color: rgb(0.96, 0.94, 0.97) });
        let x = M + 4;
        b.cabecera.forEach((h, i) => { page.drawText(cortar(fb, h, 8, xs[i] - 6), { x, y: y - 11, size: 8, font: fb, color: MORADO }); x += xs[i]; });
        y -= 18;
      };
      if (b.titulo) { espacio(40); page.drawText(limpio(b.titulo), { x: M, y: y - 12, size: 11, font: fb, color: MORADO }); y -= 20; }
      encabezado();
      for (const fila of b.filas) {
        if (y - 14 < 36) { nueva(); encabezado(); }
        let x = M + 4;
        fila.forEach((c, i) => { page.drawText(cortar(f, c, 8, xs[i] - 6), { x, y: y - 10, size: 8, font: f, color: rgb(0.1, 0.07, 0.13) }); x += xs[i]; });
        page.drawLine({ start: { x: M, y: y - 14 }, end: { x: ANCHO - M, y: y - 14 }, thickness: 0.5, color: LINEA });
        y -= 14;
      }
      y -= 10;
    }
  }
  return doc.save();
}

export const respuestaPdf = (bytes: Uint8Array, nombre: string) =>
  new Response(Buffer.from(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${nombre}"`,
      "Cache-Control": "private, no-store",
    },
  });

export const respuestaCsv = (texto: string, nombre: string) =>
  new Response(texto, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${nombre}"`,
      "Cache-Control": "private, no-store",
    },
  });
