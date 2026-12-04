"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { CIERRE_H, ESTADOS, PRIOS, SLA_H, iniciales } from "@/lib/dmc/catalogos";
import { H, dmy, durFmt, hm, stamp, telFmt } from "@/lib/dmc/formato";
import {
  claseSla, cierreOf, edadH, estadoOf, movimientos, ocultarClaves, resueltoT, textoPlazo, tipoOf,
  type Ticket, type Tienda,
} from "@/lib/dmc/tickets";
import { Icono, ICONOS, type NombreIcono } from "../iconos";
import { Sheet } from "../sheet";

// Resumen rápido de un ticket: el panel que se abre a la derecha.

const Svg = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d={d} />
  </svg>
);

const D = {
  equipo: "M12 12h.01M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7",
  prioridad: "M4 20V4M4 4h12l-2 4 2 4H4",
  telefono: "M5 4h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
  fecha: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  reporte: "M4 5h16v11H8l-4 4z",
  pulso: "M3 12h4l3-8 4 16 3-8h4",
};

const CHIP = { ok: "En plazo", warn: "Por vencer", bad: "Vencido", done: "Cumplido", miss: "No cumplido" } as const;

const Fila = ({ d, etiqueta, children }: { d: string; etiqueta: string; children: ReactNode }) => (
  <div>
    <dt><Svg d={d} />{etiqueta}</dt>
    <dd>{children}</dd>
  </div>
);

const Caja = ({ d, titulo, extra, className = "", children }: { d: string; titulo: string; extra?: ReactNode; className?: string; children: ReactNode }) => (
  <section className={`rs-box ${className}`.trim()}>
    <div className="rs-box-h">
      <h3><Svg d={d} />{titulo}</h3>
      {extra}
    </div>
    {children}
  </section>
);

export function ResumenTicket({ ticket: t, tienda, ahora, usuario, solucion, abierto, prueba, onCerrar }: {
  ticket: Ticket | null;
  tienda: Tienda | null;
  ahora: number;
  usuario: string;
  solucion: string;
  abierto: boolean;
  prueba: boolean;
  onCerrar: () => void;
}) {
  return (
    <Sheet abierto={abierto} onCerrar={onCerrar} id="shTk" etiquetadoPor="shTkT">
      {t && tienda && <Contenido t={t} tienda={tienda} ahora={ahora} usuario={usuario} solucion={solucion} prueba={prueba} />}
      <div className="m-foot">
        <button type="button" className="btn-out" data-close>Cerrar</button>
        {t ? (
          <Link className="btn-pri" href={`/portal/tickets/${t.id}`}>
            Ver ticket completo
            <Icono nombre="flecha" />
          </Link>
        ) : null}
      </div>
    </Sheet>
  );
}

function Contenido({ t, tienda, ahora, usuario, solucion, prueba }: {
  t: Ticket; tienda: Tienda; ahora: number; usuario: string; solucion: string; prueba: boolean;
}) {
  const estado = estadoOf(t, ahora);
  const abierto = !resueltoT(t, ahora);
  const e = edadH(t, ahora);
  const sla = claseSla(t, ahora);
  const prio = PRIOS[t.prio];
  const tipo = tipoOf(t.tipo);
  const equipo = t.serie ? (tienda.equipos.find((x) => x.serie === t.serie) ?? null) : null;
  const cierre = cierreOf(t, ahora);

  const AHORA_TXT: Record<typeof estado, [NombreIcono, string, string]> = {
    ingresado: ["usuario", "Esperando técnico", "DMC recibió la solicitud y está por asignar un técnico."],
    asignado: ["usuario", "Técnico asignado", `${t.tecnico} tiene el ticket y coordina la visita con la tienda.`],
    en_visita: ["tienda", "Técnico en la tienda", `${t.tecnico} está revisando el equipo en ${tienda.nombre}.`],
    resuelto: ["check", "Resuelto, falta tu confirmación", `Confírmalo o reábrelo desde el detalle. Si no respondes, se cierra solo el ${t.resuelto ? stamp(t.resuelto + CIERRE_H * H) : ""}.`],
    cerrado: ["check", "Ticket cerrado", `Se cerró el ${cierre ? stamp(cierre) : ""}${t.cerradoPor ? ` con la confirmación de ${t.cerradoPor}` : t.cerrado != null && !t.cierreAuto ? " por DMC" : " automáticamente, sin reclamos"}.`],
  };
  const [icono, titulo, detalle] = AHORA_TXT[estado];
  const vence = t.creado + SLA_H * H;
  const color = e > SLA_H ? "var(--red)" : !abierto ? "var(--green)" : sla === "warn" ? "var(--amber-bar)" : "var(--purple)";
  const ultimos = movimientos(t, ahora, usuario).slice(-3).reverse();

  return (
    <>
      <div className="m-head">
        <div>
          <h2 id="shTkT">
            {t.id}
            <span className={`pill st-${estado}`}>{ESTADOS[estado]}</span>
            {prueba && <span className="flag test">Prueba</span>}
          </h2>
          <p>Resumen del ticket · {tienda.nombre}</p>
        </div>
        <button type="button" className="ibtn" data-close aria-label="Cerrar"><Icono nombre="cerrar" /></button>
      </div>
      <div className="m-body">
        <div className={`rs-now ${estado}`}>
          <span className="ic"><Icono nombre={icono} /></span>
          <div><small>Ahora</small><b>{titulo}</b><p>{detalle}</p></div>
        </div>

        <Caja d={ICONOS.reloj} titulo="Plazo de atención" extra={<span className={`sla-p ${sla}`}>{CHIP[sla]}</span>}>
          <p className={`rs-big ${sla}`}>{textoPlazo(t, ahora)}</p>
          <div className="td-bar"><i style={{ width: `${abierto ? Math.min(100, (e / SLA_H) * 100) : 100}%`, background: color }} /></div>
          <div className="rs-scale">
            <span>Ingresó {dmy(t.creado)} {hm(t.creado)}</span>
            <span>{abierto ? `Vence ${stamp(vence)}` : `Resuelto ${stamp(t.resuelto!)}`}</span>
          </div>
          <p className="rs-help">El compromiso de DMC es resolver cada reporte en {SLA_H} horas desde que se ingresa.</p>
        </Caja>

        {!abierto && (
          <Caja d={ICONOS.check} titulo="Solución de DMC" className="rs-sol">
            <p>{solucion}</p>
            <small>{t.tecnico ? `${t.tecnico} · ` : ""}{stamp(t.resuelto!)}</small>
          </Caja>
        )}

        <Caja d={ICONOS.archivo} titulo="Datos del ticket">
          <dl className="rs-rows">
            <Fila d={ICONOS.tienda} etiqueta="Tienda">
              {tienda.id ? <a className="lnk" href={`/portal/tiendas/${encodeURIComponent(tienda.id)}`}>{tienda.nombre}</a> : tienda.nombre}
              <small>{[tienda.mall && tienda.mall !== tienda.nombre ? tienda.mall : tienda.mall ? "" : "Tienda de calle", tienda.zona].filter(Boolean).join(" · ")}</small>
            </Fila>
            <Fila d={D.equipo} etiqueta="Equipo">
              {equipo ? `${equipo.modelo} · ${equipo.ubic}` : "Equipo no informado"}
              {equipo && <small>Serie {equipo.serie}</small>}
            </Fila>
            <Fila d={ICONOS.alerta} etiqueta="Tipo de falla">
              <span className="tk-tf" style={{ marginRight: 10 }}><i style={{ background: tipo.c }} />{tipo.n}</span>
            </Fila>
            <Fila d={D.prioridad} etiqueta="Prioridad">
              <span className="prio"><i style={{ background: prio.c }} />{prio.n}</span>
              <small>{prio.h}</small>
            </Fila>
            <Fila d={ICONOS.usuario} etiqueta="Técnico DMC">
              {t.tecnico ?? <span style={{ color: "var(--amber)" }}>Sin asignar todavía</span>}
            </Fila>
            <Fila d={D.telefono} etiqueta="Contacto en tienda">
              {t.contacto.nombre}
              <small>+56 {telFmt(t.contacto.tel)}</small>
            </Fila>
            <Fila d={D.fecha} etiqueta="Ingresado">
              {stamp(t.creado)}
              <small>Hace {durFmt((ahora - t.creado) / H)}</small>
            </Fila>
          </dl>
        </Caja>

        <Caja d={D.reporte} titulo="Lo que se reportó">
          <p className="rs-q">{ocultarClaves(t.desc)}</p>
        </Caja>

        <Caja d={D.pulso} titulo="Últimos movimientos" extra={<span className="tk-sm" style={{ margin: 0 }}>El más reciente arriba</span>}>
          <ul className="rs-ev">
            {ultimos.map((x) => {
              const hace = `${stamp(x.fecha)} · hace ${durFmt(Math.max((ahora - x.fecha) / H, 1 / 60))}`;
              return x.k === "sys" ? (
                <li key={`${x.fecha}${x.txt}`} className={x.hecho ? "ok" : undefined}>
                  <span className="ic"><Icono nombre={x.hecho ? "check" : "reloj"} /></span>
                  <div><b>{x.txt}</b><span>{hace}</span></div>
                </li>
              ) : (
                <li key={`${x.fecha}${x.txt}`} className="msg">
                  <span className="ic">{x.rol === "dmc" ? "DMC" : iniciales(x.autor)}</span>
                  <div>
                    <b>Mensaje de {x.rol === "dmc" ? x.autor : "ti"}</b>
                    <q>{ocultarClaves(x.txt)}</q>
                    <span>{hace}</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </Caja>
      </div>
    </>
  );
}
