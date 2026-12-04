import { NextResponse } from "next/server";
import { getSesion } from "@/lib/auth";
import { esBaseNoDisponible } from "@/lib/db/errores";
import { leerFoto } from "@/lib/dmc/servidor/cuenta";
import { FOTO_TIPOS } from "@/lib/dmc/cuenta";
import { log } from "@/lib/log";

// GET /api/cuenta/foto: la foto de la cuenta de la SESIÓN. No recibe qué cuenta
// (el `?v=` solo sirve para romper la caché): no hay forma de pedir la de otra.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// sys_clientes guarda en la misma tabla JPEG, PNG o WebP.
const MIMES: ReadonlySet<string> = new Set(FOTO_TIPOS);

export async function GET() {
  const sesion = await getSesion();
  if (!sesion || sesion.usuario.tipo !== "cliente" || sesion.usuario.clienteId === null) {
    return new NextResponse(null, { status: 404 });
  }
  try {
    const foto = await leerFoto({ cuentaId: sesion.usuario.idReal, clienteId: sesion.usuario.clienteId });
    if (!foto || !MIMES.has(foto.mime)) return new NextResponse(null, { status: 404 });
    return new NextResponse(new Uint8Array(foto.contenido), {
      headers: {
        "Content-Type": foto.mime, "Cache-Control": "private, max-age=300", Vary: "Cookie",
        "X-Content-Type-Options": "nosniff", "Content-Disposition": "inline",
      },
    });
  } catch (err) {
    if (!esBaseNoDisponible(err)) log.error("cuenta.foto", { err });
    return new NextResponse(null, { status: 503 });
  }
}
