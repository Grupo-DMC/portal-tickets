import "server-only";
import { exigirConexionSql, fuenteDatos } from "@/lib/env";
import type { Repositorio } from "./repositorio";

export { DatoPendienteError, SoloLecturaError, type Repositorio } from "./repositorio";

/**
 * El adaptador de datos vigente, según DATA_SOURCE. Los módulos se cargan bajo
 * demanda: con `mock` no se importa el driver de SQL Server ni se abre ninguna
 * conexión, y con `db` no se carga la semilla de demostración.
 */
export async function repo(): Promise<Repositorio> {
  if (fuenteDatos() === "mock") return (await import("./mock")).repoMock;
  exigirConexionSql();
  return (await import("./db")).repoDb;
}
