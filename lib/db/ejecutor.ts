import "server-only";
import sql from "mssql";
import { log } from "@/lib/log";
import { clienteDe, contextoDe } from "./contexto";
import { BaseNoDisponible, esBaseNoDisponible, esErrorTransitorio, resumenDeError } from "./errores";
import { exigirEscrituraAcotada, exigirSoloLectura } from "./guardias";
import { getPool, reiniciarPool } from "./pool";

// ÚNICO punto por el que el portal habla con SQL Server.
//
//   leer(texto, params)      SELECT parametrizado, con reintento en errores
//                            transitorios de conexión.
//   transaccion(fn)          Varias sentencias atómicas (escrituras). Solo se
//                            reintenta si la conexión falla ANTES de empezar:
//                            una vez abierta, un corte revierte todo y se avisa,
//                            nunca se repite una escritura a medias.
//
// Todo valor va como parámetro (`@nombre`): nunca se interpola en el texto SQL.
// Si la base no responde se lanza `BaseNoDisponible` (la pantalla muestra un
// mensaje claro) y el detalle del driver va al log del servidor, sin parámetros.
//
// Las pruebas reemplazan este módulo por un doble (`fijarEjecutor`): nunca se
// conectan a una base.

export type TipoSql = sql.ISqlType | (() => sql.ISqlType);
export type Parametro = [nombre: string, tipo: TipoSql, valor: unknown];

/** Lo que se puede hacer dentro de una transacción. */
export interface ContextoTransaccion {
  /** Cualquier sentencia permitida (INSERT/UPDATE/SELECT/folio). Devuelve el primer recordset. */
  consultar<T = Record<string, unknown>>(texto: string, params?: Parametro[]): Promise<T[]>;
}

export interface OpcionesLectura {
  /** Búsqueda de la cuenta al ingresar: todavía no se sabe de qué cliente es (ver contexto.ts). */
  login?: boolean;
  /** Mesa de ayuda: ve todos los clientes. SOLO después de exigirAdmin (ver contexto.ts). */
  admin?: boolean;
}

export interface Ejecutor {
  leer<T = Record<string, unknown>>(texto: string, params?: Parametro[], opciones?: OpcionesLectura): Promise<T[]>;
  transaccion<R>(fn: (tx: ContextoTransaccion) => Promise<R>, opciones?: Pick<OpcionesLectura, "admin">): Promise<R>;
}

const INTENTOS_DE_LECTURA = 3;
const ESPERA_BASE_MS = 250;
const esperar = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Registra el fallo (sin parámetros ni texto SQL) y lo vuelve BaseNoDisponible si la base no responde. */
function traducir(contexto: string, err: unknown): unknown {
  if (esBaseNoDisponible(err)) {
    log.error(contexto, { err: resumenDeError(err), motivo: "base no disponible" });
    return err instanceof BaseNoDisponible ? err : new BaseNoDisponible(err);
  }
  log.error(contexto, { err: resumenDeError(err) });
  return err;
}

function pedir(req: sql.Request, params: Parametro[]): sql.Request {
  for (const [nombre, tipo, valor] of params) req.input(nombre, tipo, valor);
  return req;
}

const real: Ejecutor = {
  async leer<T>(texto: string, params: Parametro[] = [], opciones: OpcionesLectura = {}): Promise<T[]> {
    exigirSoloLectura(texto);
    // El contexto se antepone DESPUÉS del guardia: es texto fijo del portal, no de la consulta.
    const contexto = contextoDe(params, opciones.login, opciones.admin);
    let ultimo: unknown;
    for (let intento = 0; intento < INTENTOS_DE_LECTURA; intento++) {
      try {
        const pool = await getPool();
        const r = await pedir(pool.request(), [...contexto.params, ...params]).query<T>(contexto.texto + texto);
        return r.recordset ?? [];
      } catch (err) {
        ultimo = err;
        if (!esErrorTransitorio(err) || intento === INTENTOS_DE_LECTURA - 1) break;
        // La conexión se cortó: se arma un pool nuevo antes de repetir.
        await reiniciarPool();
        await esperar(ESPERA_BASE_MS * 2 ** intento);
      }
    }
    throw traducir("db.leer", ultimo);
  },

  async transaccion<R>(fn: (tx: ContextoTransaccion) => Promise<R>, opciones: Pick<OpcionesLectura, "admin"> = {}): Promise<R> {
    let tx: sql.Transaction | null = null;
    let ultimo: unknown;
    for (let intento = 0; intento < 2 && !tx; intento++) {
      try {
        const t = new sql.Transaction(await getPool());
        await t.begin();
        tx = t;
      } catch (err) {
        ultimo = err;
        if (!esErrorTransitorio(err)) break;
        await reiniciarPool();
        await esperar(ESPERA_BASE_MS);
      }
    }
    if (!tx) throw traducir("db.transaccion", ultimo);

    const abierta = tx;
    try {
      // La conexión viene del pool: se borra lo que haya declarado la petición anterior.
      const limpio = contextoDe([], false, opciones.admin);
      await pedir(new sql.Request(abierta), limpio.params).query(limpio.texto);
      const resultado = await fn({
        async consultar<T>(texto: string, params: Parametro[] = []) {
          exigirEscrituraAcotada(texto);
          // Solo una sentencia con @cliente cambia el contexto; las demás de la transacción lo conservan.
          const contexto = clienteDe(params) === null ? { texto: "", params: [] } : contextoDe(params, false, opciones.admin);
          const r = await pedir(new sql.Request(abierta), [...contexto.params, ...params]).query<T>(contexto.texto + texto);
          return r.recordset ?? [];
        },
      });
      await abierta.commit();
      return resultado;
    } catch (err) {
      try { await abierta.rollback(); } catch { /* ya revertida */ }
      // Los errores propios de la operación (TicketNoEncontrado…) pasan tal cual.
      if (esBaseNoDisponible(err)) throw traducir("db.transaccion", err);
      throw err;
    }
  },
};

let doble: Ejecutor | null = null;

/** Solo para pruebas: reemplaza la conexión real por un doble. Fuera de `test` lanza. */
export function fijarEjecutor(e: Ejecutor | null): void {
  if (process.env.NODE_ENV !== "test") throw new Error("fijarEjecutor es solo para pruebas.");
  doble = e;
}

export const ejecutor = (): Ejecutor => doble ?? real;
