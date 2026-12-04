import { ingresarReporte } from "@/lib/adjuntos/ingreso";

// POST /api/local/reportes/solicitud: «Nueva solicitud» del portal del cliente. Cuelga de
// /api/local/reportes porque es el tramo que proxy.ts no intercepta (con la carpeta del
// servidor los archivos viajan en el cuerpo). Solo cuentas de cliente que no son de
// tienda, con permiso para reportar y sobre una tienda de su alcance.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = (req: Request) => ingresarReporte(req, "portal");
