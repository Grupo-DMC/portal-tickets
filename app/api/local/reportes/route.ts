import { ingresarReporte } from "@/lib/adjuntos/ingreso";

// POST /api/local/reportes: crea el reporte de una falla desde el portal de tienda, con
// sus fotos y videos (multipart, o JSON con las claves ya subidas a R2). Es una ruta y
// no una Server Action porque en multipart el cuerpo puede pesar hasta 6 × 50 MB:
// proxy.ts no la intercepta y la sesión se comprueba en lib/adjuntos/ingreso.ts.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = (req: Request) => ingresarReporte(req, "tienda");
