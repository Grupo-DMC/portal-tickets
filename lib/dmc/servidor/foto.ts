import "server-only";
import { versionDeFoto, type Titular } from "./cuenta";

/**
 * Ruta de la foto de la cuenta para el menú y «Mi cuenta», o undefined si no tiene.
 * El parámetro `v` cambia con cada foto, para que el navegador no muestre la anterior;
 * la ruta no lo lee: siempre entrega la foto de la cuenta de la sesión.
 */
export async function rutaFoto(cuenta: Titular): Promise<string | undefined> {
  const version = await versionDeFoto(cuenta);
  return version ? `/api/cuenta/foto?v=${version}` : undefined;
}
