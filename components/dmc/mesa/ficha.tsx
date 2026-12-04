"use client";

import { useOptimistic, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { asignarAction, escribirAction, llegadaAction, prioridadAction, reabrirMesaAction, resolverAction } from "@/app/actions/mesa";
import type { Prioridad } from "@/lib/dmc/catalogos";
import { textoCarga, type OpcionTecnico } from "@/lib/dmc/mesa";
import { OPCIONES_PRIORIDAD, type FichaPedida, type VistaFicha } from "@/lib/dmc/mesa-ficha";
import { MENSAJE_MAX, SOLUCION_MAX, validarMensaje, validarSolucion } from "@/lib/dmc/mesa-reglas";
import { ListaAdjuntos } from "../adjuntos";
import { Combo } from "../combo";
import { Segmentado } from "../controles";
import { Icono, type NombreIcono } from "../iconos";
import { Sheet } from "../sheet";
import { PillEstado, PillSla } from "../ui";
import { useAccion } from "./usar";

// Ficha del ticket en la mesa de ayuda (panel lateral del prototipo, `#shAd`).

type Modo = "cli" | "int";
type Accion = ReturnType<typeof useAccion>;

export function PanelFicha({ folio, ficha, onCerrar }: {
  /** El ticket pedido; null con el panel cerrado. */
  folio: string | null;
  /** Lo último que entregó el servidor. */
  ficha: FichaPedida | null;
  onCerrar: () => void;
}) {
  // El modo del mensaje se mantiene al pasar de un ticket a otro.
  const [modo, setModo] = useState<Modo>("cli");
  // Mientras el panel se cierra sigue mostrando lo que tenía.
  const [ultima, setUltima] = useState(ficha);
  if (ficha && ficha !== ultima) setUltima(ficha);

  const mostrar = folio ? (ficha?.folio === folio ? ficha : null) : ultima;
  return (
    <Sheet abierto={folio !== null} onCerrar={onCerrar} etiquetadoPor="adShT" id="shAd" className="ad-sheet">
      {mostrar?.vista ? (
        <Contenido key={mostrar.folio} v={mostrar.vista} modo={modo} onModo={setModo} />
      ) : (
        <>
          <Cabecera eyebrow="Mesa de ayuda" titulo={folio ?? mostrar?.folio ?? ""} />
          <div className="m-body ad-sh-b">
            <p className="ad-none" role="status">{mostrar ? "No encontramos ese ticket." : "Cargando…"}</p>
          </div>
        </>
      )}
    </Sheet>
  );
}

function Cabecera({ eyebrow, titulo, children }: { eyebrow: string; titulo: string; children?: ReactNode }) {
  return (
    <div className="m-head">
      <div>
        <p className="ad-sh-k">{eyebrow}</p>
        <h2 id="adShT">{titulo}</h2>
        {children}
      </div>
      <button type="button" className="ibtn" data-close aria-label="Cerrar"><Icono nombre="cerrar" /></button>
    </div>
  );
}

function Contenido({ v, modo, onModo }: { v: VistaFicha; modo: Modo; onModo: (m: Modo) => void }) {
  const accion = useAccion();
  const [, transicion] = useTransition();
  const [prioridad, elegirPrioridad] = useOptimistic<Prioridad>(v.prioridad);
  const cambiarPrioridad = (k: Prioridad) => {
    if (k === prioridad || accion.pendiente) return;
    transicion(() => { elegirPrioridad(k); accion.ejecutar(() => prioridadAction(v.folio, k)); });
  };

  return (
    <>
      <Cabecera eyebrow={`${v.cliente} · ${v.tienda}`} titulo={v.folio}>
        <div className="ad-sh-tags">
          <PillEstado estado={v.estado} texto={v.estadoN} />
          <PillSla clase={v.sla.cls}>{v.sla.txt}</PillSla>
          <span className="ad-tag">{v.tipos}</span>
          {v.prueba && <span className="flag test">Prueba</span>}
        </div>
      </Cabecera>
      <div className="m-body ad-sh-b">
        {/* Cada panel parte de cero: al cambiar de estado no arrastra lo escrito antes. */}
        <PanelAccion key={v.accion.k} v={v} accion={accion} />
        <div className="fr ad-prio">
          <span className="lbl">Prioridad</span>
          <Segmentado etiqueta="Prioridad" opciones={OPCIONES_PRIORIDAD.map((p) => ({ k: p.k, n: p.n, color: p.c }))} valor={prioridad} onCambiar={cambiarPrioridad} />
        </div>
        <dl className="rs-rows ad-dl">
          <div><dt>Cliente</dt><dd>{v.cliente}<small>{v.razon}</small></dd></div>
          <div><dt>Tienda</dt><dd>{v.tienda}<small>{v.lugar}</small></dd></div>
          <div><dt>Equipo</dt><dd>{v.equipo.titulo}{v.equipo.serie && <small>Serie {v.equipo.serie}</small>}</dd></div>
          <div><dt>Reportado</dt><dd>{v.reportado.fecha}{v.reportado.por && <small>{v.reportado.por}</small>}</dd></div>
          <div>
            <dt>Recibe al técnico</dt>
            <dd>
              {v.contacto ? v.contacto.nombre : "No indicado"}
              {v.contacto?.tel && <small><a href={`tel:+56${v.contacto.tel}`}>{v.contacto.telTxt}</a></small>}
            </dd>
          </div>
        </dl>
        <div className="ad-desc">
          <span className="lbl">Lo que reportaron</span>
          <p>{v.desc.txt}</p>
          {v.desc.hit && <small>Ocultamos una clave que venía en el texto.</small>}
          <ListaAdjuntos adjuntos={v.adjuntos} />
        </div>
        <h3 className="ad-sh-h">Conversación</h3>
        <ol className="td-chat ad-chat">
          {v.chat.map((x, i) =>
            x.k === "dia" ? <li key={i} className="td-day">{x.txt}</li>
            : x.k === "sys" ? (
              <li key={i} className={x.hecho ? "td-sys ok" : "td-sys"}>
                <Icono nombre={x.hecho ? "check" : "reloj"} />
                <span>{x.txt} · {x.hora}</span>
              </li>
            ) : (
              <li key={i} className={`td-msg ${x.clase}${x.nota ? " ad-nota" : ""}`}>
                <span className="av">{x.av}</span>
                <div>
                  <div className="td-bub"><span className="td-bub-h"><b>{x.quien}</b> · {x.hora}</span>{x.txt}</div>
                  <ListaAdjuntos adjuntos={x.adjuntos} />
                </div>
              </li>
            ),
          )}
        </ol>
        {!v.cerrado && <Mensaje folio={v.folio} cliente={v.cliente} modo={modo} onModo={onModo} />}
      </div>
      <div className="m-foot"><button type="button" className="btn-out" data-close>Cerrar</button></div>
    </>
  );
}

function Titulo({ icono, children }: { icono: NombreIcono; children: ReactNode }) {
  return <h3><Icono nombre={icono} />{children}</h3>;
}

function Selector({ opciones, valor, onCambiar }: { opciones: OpcionTecnico[]; valor: string; onCambiar: (id: string) => void }) {
  return (
    <>
      <label className="sr" htmlFor="adTecSel">Técnico</label>
      <Combo className="input" id="adTecSel" etiqueta="Técnico" valor={valor} onCambiar={onCambiar}
        opciones={opciones.map((o) => ({ valor: o.id, texto: o.nombre, detalle: `${textoCarga(o.carga)}${o.lleno ? " (lleno)" : ""}` }))} />
    </>
  );
}

function PanelAccion({ v, accion }: { v: VistaFicha; accion: Accion }) {
  const a = v.accion;
  const { pendiente, ejecutar } = accion;
  const [elegido, setElegido] = useState("");
  const [solucion, setSolucion] = useState("");
  const [error, setError] = useState("");

  const opciones = a.k === "sin_tecnico" || a.k === "asignado" ? a.opciones : [];
  const tecnico = opciones.some((o) => o.id === elegido) ? elegido : (opciones[0]?.id ?? "");
  const asignar = () => { if (tecnico) ejecutar(() => asignarAction(v.folio, Number(tecnico)), { exito: () => setElegido("") }); };
  const reabrir = (
    <div className="ad-act-row">
      <button type="button" className="btn-out" disabled={pendiente} onClick={() => ejecutar(() => reabrirMesaAction(v.folio))}>Reabrir</button>
    </div>
  );

  if (a.k === "sin_tecnico") {
    return (
      <div className="ad-act warn">
        <Titulo icono="alerta">Falta asignar técnico</Titulo>
        {a.sugerido
          ? <p>Lleva {a.espera} esperando. Sugerido: <b>{a.sugerido}</b>, el con menos tickets abiertos.</p>
          : <p>Lleva {a.espera} esperando. No hay técnicos activos registrados.</p>}
        {a.sugerido && (
          <div className="ad-act-row">
            <Selector opciones={a.opciones} valor={tecnico} onCambiar={setElegido} />
            <button type="button" className="btn-pri" disabled={pendiente} onClick={asignar}>Asignar</button>
          </div>
        )}
      </div>
    );
  }
  if (a.k === "asignado") {
    return (
      <div className="ad-act">
        <Titulo icono="usuario">Asignado a {a.tecnico}</Titulo>
        <p>{a.desde && `Desde ${a.desde}. `}Cuando el técnico llegue, márcalo para que el cliente lo vea.</p>
        <div className="ad-act-row">
          <button type="button" className="btn-pri" disabled={pendiente} onClick={() => ejecutar(() => llegadaAction(v.folio))}>
            <Icono nombre="tienda" />Técnico llegó a la tienda
          </button>
        </div>
        {a.opciones.length > 0 && (
          <details className="ad-re">
            <summary>Cambiar técnico</summary>
            <div className="ad-act-row">
              <Selector opciones={a.opciones} valor={tecnico} onCambiar={setElegido} />
              <button type="button" className="btn-out" disabled={pendiente} onClick={asignar}>Reasignar</button>
            </div>
          </details>
        )}
      </div>
    );
  }
  if (a.k === "en_visita") {
    const resolver = () => {
      const r = validarSolucion(solucion);
      if (!r.ok) { setError(r.error); document.getElementById("adSol")?.focus(); return; }
      setError("");
      ejecutar(() => resolverAction(v.folio, solucion), { error: setError });
    };
    return (
      <div className="ad-act blue">
        <Titulo icono="tienda">{a.tecnico} está en la tienda</Titulo>
        <p>{a.llego && `Llegó ${a.llego}. `}Al terminar, cuenta qué se hizo: el cliente lo lee y confirma si quedó funcionando.</p>
        <div className="fr">
          <label htmlFor="adSol">Qué se hizo</label>
          <textarea className={error ? "input bad" : "input"} id="adSol" rows={3} maxLength={SOLUCION_MAX} value={solucion}
            onChange={(e) => { setSolucion(e.target.value); setError(""); }} />
          <div className="msg" role="alert">{error}</div>
        </div>
        <div className="ad-act-row">
          <button type="button" className="btn-pri" disabled={pendiente} onClick={resolver}><Icono nombre="check" />Marcar resuelto</button>
        </div>
      </div>
    );
  }
  if (a.k === "resuelto") {
    return (
      <div className="ad-act ok">
        <Titulo icono="check">Resuelto, esperando al cliente</Titulo>
        <p>{a.solucion}</p>
        <p className="ad-act-s">Se cierra solo en {a.cierraEn} si nadie lo reabre.</p>
        {reabrir}
      </div>
    );
  }
  return (
    <div className="ad-act done">
      <Titulo icono="check">Cerrado</Titulo>
      <p>{a.solucion}</p>
      {a.resumen && <p className="ad-act-s">{a.resumen}</p>}
      {reabrir}
    </div>
  );
}

function Mensaje({ folio, cliente, modo, onModo }: { folio: string; cliente: string; modo: Modo; onModo: (m: Modo) => void }) {
  const { pendiente, ejecutar } = useAccion();
  const [texto, setTexto] = useState("");
  const [error, setError] = useState("");
  const interno = modo === "int";
  const enviar = (e?: FormEvent) => {
    e?.preventDefault();
    if (pendiente) return;
    const r = validarMensaje(texto);
    if (!r.ok) { setError(r.error); return; }
    setError("");
    ejecutar(() => escribirAction(folio, texto, interno), { exito: () => setTexto(""), error: setError });
  };
  return (
    <form id="adCm" className="ad-cm" onSubmit={enviar}>
      <Segmentado className="ad-modo" etiqueta="Tipo de mensaje" valor={modo} onCambiar={onModo}
        opciones={[{ k: "cli", n: "Al cliente" }, { k: "int", n: "Nota interna" }]} />
      <div className={interno ? "td-cm int" : "td-cm"}>
        <label className="sr" htmlFor="adCmTxt">Mensaje</label>
        <textarea id="adCmTxt" rows={2} maxLength={MENSAJE_MAX} value={texto}
          placeholder={interno ? "Solo lo ve el equipo de DMC" : `Lo ve ${cliente} en su portal`}
          onChange={(e) => { setTexto(e.target.value); setError(""); }}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviar(); } }} />
        <button className="td-send" aria-label="Enviar" disabled={pendiente}><Icono nombre="enviar" /></button>
      </div>
      <div className="msg" role="alert">{error}</div>
    </form>
  );
}
