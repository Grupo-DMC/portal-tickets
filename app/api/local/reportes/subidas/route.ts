import { firmarSubidas } from "@/lib/adjuntos/ingreso";

// POST /api/local/reportes/subidas: URLs firmadas para que el navegador suba los archivos
// de un reporte directo a Cloudflare R2. La función no recibe los archivos.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = (req: Request) => firmarSubidas(req);
