"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { comentarAction, confirmarAction, reabrirAction } from "@/app/actions/portal-tickets";
import type { Detalle } from "@/lib/dmc/detalle";
import { plural } from "@/lib/dmc/formato";
import { ListaAdjuntos } from "../adjuntos";
import { NuevaSolicitud, useNuevaSolicitud, type DatosSolicitud, type InicialSolicitud } from "../solicitud/nueva-solicitud";
import { useToast } from "../toast";
import { useResumenRapido, type DatosResumen } from "./resumen-rapido";

// Detalle del ticket (#ticket-{id}). Todo llega calculado del servidor; aquí
// solo viven los formularios: comentar, confirmar la solución y reabrir.

const P = {
  check: "M5 12l5 5 9-10",
  clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0",
  plus: "M12 5v14M5 12h14",
  store: "M3 9l1.5-5h15L21 9M4 9v11h16V9M3 9h18M9 20v-6h6v6",
  file: "M6 3h8l4 4v14H6zM14 3v4h4",
  chat: "M4 5h16v11H8l-4 4z",
  shield: "M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z",
  izq: "M15 6l-6 6 6 6",
  der: "M9 6l6 6-6 6",
  send: "M4 12l16-8-6 16-2-7z",
  tel: "M5 4h4l2 5-3 2a11 11 0 0 0 5 5l2-3 5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2",
  antena: "M12 12h.01M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.6 5.6a9 9 0 0 0 0 12.8M18.4 5.6a9 9 0 0 1 0 12.8",
  link: "M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1",
};
const PASO: Record<string, string> = {
  ingresado: "M12 5v14M5 12h14", asignado: P.user, en_visita: "M3 9l1.5-5h15L21 9M4 9v11h16V9M3 9h18", resuelto: P.check, cerrado: "M6 11V8a6 6 0 1 1 12 0v3M5 11h14v10H5z",
};
const Ic = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={d} /></svg>
);

function Anillo({ pct, color, grande, chico }: { pct: number; color: string; grande: string; chico: string }) {
  const r = 44, C = 2 * Math.PI * r;
  return (
    <svg width="108" height="108" aria-hidden="true">
      <circle cx="54" cy="54" r={r} fill="none" stroke="rgba(255,255,255,.14)" strokeWidth="9" />
      <circle cx="54" cy="54" r={r} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" strokeDasharray={`${C * Math.min(1, pct)} ${C}`} transform="rotate(-90 54 54)" />
      <text className="g-n" x="54" y="56" textAnchor="middle">{grande}</text>
      <text className="g-l" x="54" y="72" textAnchor="middle">{chico}</text>
    </svg>
  );
}

export type NavDetalle = { pos: number; total: number; prev: string | null; next: string | null; volver: string; q: string };

export function DetalleTicket({ d, nav, solicitud, similar, resumen, soloLectura = false }: {
  d: Detalle;
  nav: NavDetalle;
  solicitud: DatosSolicitud;
  /** "Crear solicitud similar": misma tienda, fallas y prioridad. */
  similar: InicialSolicitud;
  /** Los tickets del historial y el anterior, para su resumen rápido. */
  resumen: DatosResumen;
  /** Un admin mirando con «Ver como cliente»: sin comentar, confirmar ni reabrir. */
  soloLectura?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const ns = useNuevaSolicitud();
  const rr = useResumenRapido(resumen);
  const verRef = (id: string) => { if (!rr.ver(id)) router.push(`/portal/tickets/${id}`); };
  const [pendiente, transicion] = useTransition();
  const [reabrir, setReabrir] = useState(false);
  const [errCm, setErrCm] = useState("");
  const [errRo, setErrRo] = useState("");
  const cm = useRef<HTMLTextAreaElement>(null);
  const ro = useRef<HTMLTextAreaElement>(null);
  const qs = nav.q ? `?l=${encodeURIComponent(nav.q)}` : "";

  useEffect(() => { if (reabrir) setTimeout(() => ro.current?.focus(), 0); }, [reabrir]);
  useEffect(() => { document.title = `${d.id} · Tickets DMC`; }, [d.id]);

  const ajustar = () => { const ta = cm.current; if (!ta) return; ta.style.height = "auto"; ta.style.height = `${Math.min(160, ta.scrollHeight)}px`; };

  const comentar = (e: FormEvent) => {
    e.preventDefault();
    const txt = cm.current?.value.trim() ?? "";
    if (txt.length < 2) { setErrCm("Escribe un comentario."); cm.current?.focus(); return; }
    transicion(async () => {
      const r = await comentarAction(d.id, txt);
      if (!r.ok) { setErrCm(r.error ?? ""); toast(r.aviso); return; }
      if (cm.current) { cm.current.value = ""; ajustar(); }
      setErrCm("");
      toast(r.aviso);
      router.refresh();
      cm.current?.focus();
    });
  };
  const confirmar = () => transicion(async () => {
    const r = await confirmarAction(d.id);
    toast(r.aviso);
    if (r.ok) router.refresh();
  });
  const enviarReapertura = (e: FormEvent) => {
    e.preventDefault();
    const txt = ro.current?.value.trim() ?? "";
    if (txt.length < 10) { setErrRo("Cuéntanos qué sigue fallando (mínimo 10 caracteres)."); ro.current?.focus(); return; }
    transicion(async () => {
      const r = await reabrirAction(d.id, txt);
      if (!r.ok) { setErrRo(r.error ?? ""); toast(r.aviso); return; }
      setReabrir(false);
      setErrRo("");
      toast(r.aviso);
      router.refresh();
    });
  };

  let acciones;
  if (soloLectura) {
    acciones = null;
  } else if (d.abierto) {
    acciones = (
      <button type="button" className="btn-out" onClick={() => { cm.current?.scrollIntoView({ behavior: "smooth", block: "center" }); cm.current?.focus({ preventScroll: true }); }}>
        <Ic d={P.chat} />Comentar
      </button>
    );
  } else if (d.estado === "resuelto") {
    acciones = (
      <>
        <button type="button" className="btn-out" disabled={pendiente} onClick={() => setReabrir(true)}>Reabrir</button>
        <button type="button" className="btn-pri" disabled={pendiente} onClick={confirmar}><Ic d={P.check} />Confirmar solución</button>
      </>
    );
  } else {
    acciones = solicitud.puede ? <button type="button" className="btn-out" onClick={() => ns.abrir(similar)}><Ic d={P.plus} />Crear solicitud similar</button> : null;
  }

  return (
    <div aria-busy={pendiente}>
      <div className="td-top">
        <Link href={`/portal/tickets${nav.volver}`} className="td-back"><Ic d={P.izq} />Tickets</Link>
        <div className="td-nav">
          {nav.pos >= 0 && <span>{nav.pos + 1} de {nav.total}</span>}
          <button type="button" className="ibtn" disabled={!nav.prev} aria-label="Ticket anterior" onClick={() => nav.prev && router.push(`/portal/tickets/${nav.prev}${qs}`)}><Ic d={P.izq} /></button>
          <button type="button" className="ibtn" disabled={!nav.next} aria-label="Ticket siguiente" onClick={() => nav.next && router.push(`/portal/tickets/${nav.next}${qs}`)}><Ic d={P.der} /></button>
        </div>
      </div>

      <header className="td-hero">
        <div className="td-hero-t">
          <div>
            <p className="td-eyebrow">Ticket de servicio EAS</p>
            <h1>
              {d.id}<span className={`pill st-${d.estado}`}>{d.estadoN}</span>
              {d.prueba && <span className="flag test" title="Dato de prueba en producción">Prueba</span>}
            </h1>
            <div className="td-chips">
              {d.tipos.map((t) => <span key={t.n} className="td-chip"><i style={{ background: t.c }} />{t.n}</span>)}
              <span className="td-chip"><i style={{ background: d.prio.c, borderRadius: "50%" }} />Prioridad {d.prio.n.toLowerCase()}</span>
              <Link className="td-chip" href={`/portal/tiendas/${encodeURIComponent(d.tienda.id)}`} title="Ver la ficha de la tienda"><Ic d={P.store} />{d.tienda.nombre}</Link>
            </div>
            <p className="td-meta">{d.meta}</p>
          </div>
          <div className="td-act">{acciones}</div>
        </div>
        <ol className="td-steps" aria-label="Recorrido del ticket">
          {d.pasos.map((s) => (
            <li key={s.k} className={`td-step ${s.cls}`.trim()} aria-current={s.actual ? "step" : undefined}>
              <span className="td-dot"><Ic d={PASO[s.k]} /></span><b>{s.n}</b><span className="td-when">{s.cuando}</span>
            </li>
          ))}
        </ol>
      </header>

      <div className="td-grid">
        <div className="td-main">
          {d.solucion && (
            <section className="td-box td-sol" aria-labelledby="tdSolT">
              <span className="td-sol-ic"><Ic d={P.check} /></span>
              <div>
                <h2 id="tdSolT">{d.solucion.pregunta ? "¿Quedó solucionado?" : "Solución"}</h2>
                <p>{d.solucion.texto}</p>
                <small>{d.solucion.pie}</small>
                {reabrir && (
                  <form className="td-ro" onSubmit={enviarReapertura} noValidate>
                    <label htmlFor="tdRoTxt" style={{ fontWeight: 600, fontSize: 13 }}>¿Qué sigue fallando?</label>
                    <textarea ref={ro} className="input" id="tdRoTxt" maxLength={500} placeholder="Cuéntanos qué viste después de la visita" aria-invalid={!!errRo} aria-describedby="e-tdRoTxt"
                      onInput={(e) => { if ((e.target as HTMLTextAreaElement).value.trim().length >= 10) setErrRo(""); }} />
                    <div className="msg" id="e-tdRoTxt" style={errRo ? { display: "block" } : undefined}>{errRo}</div>
                    <div className="td-ro-b">
                      <button type="button" className="btn-out sm" onClick={() => { setReabrir(false); setErrRo(""); }}>Cancelar</button>
                      <button className="btn-pri sm" disabled={pendiente}>Reabrir ticket</button>
                    </div>
                  </form>
                )}
              </div>
            </section>
          )}

          <section className="td-box" aria-labelledby="tdDescT">
            <div className="td-box-h"><h2 id="tdDescT">Lo que se reportó</h2></div>
            <p className="td-quote">{d.desc.txt}</p>
            {d.desc.hit && <span className="td-note" style={{ marginLeft: 34 }}><Ic d={P.shield} />Ocultamos una credencial de este texto</span>}
            <ListaAdjuntos adjuntos={d.adjuntos} />
            <div className="td-by"><span className="av">{d.autor.av}</span>{d.autor.txt}</div>
          </section>

          <section className="td-box" aria-labelledby="tdActT">
            <div className="td-box-h"><h2 id="tdActT">Conversación</h2><span>{d.nMsg} {plural(d.nMsg, "mensaje", "mensajes")}</span></div>
            <ol className="td-chat">
              {d.chat.map((x, i) => {
                if (x.k === "dia") return <li key={i} className="td-day">{x.txt}</li>;
                if (x.k === "sys") return <li key={i} className={x.hecho ? "td-sys ok" : "td-sys"}><Ic d={x.hecho ? P.check : P.clock} /><span>{x.txt} · {x.hora}</span></li>;
                return (
                  <li key={i} className={`td-msg ${x.clase}`}>
                    <span className="av">{x.av}</span>
                    <div>
                      <div className="td-bub"><span className="td-bub-h"><b>{x.autor}</b> · {x.hora}</span>{x.txt}</div>
                      {x.hit && <span className="td-note"><Ic d={P.shield} />Ocultamos una credencial de este mensaje</span>}
                    </div>
                  </li>
                );
              })}
            </ol>
            {soloLectura ? (
              <p className="vb-aviso"><b>Solo lectura</b>Estás viendo el portal como el cliente: no puedes comentar, confirmar ni reabrir.</p>
            ) : d.cerrado ? (
              <p className="td-closed">El ticket está cerrado. Si el problema vuelve, crea una solicitud similar.</p>
            ) : (
              <form onSubmit={comentar} noValidate>
                <div className="td-cm">
                  <label className="sr" htmlFor="tdCmTxt">Escribe un mensaje</label>
                  <textarea
                    ref={cm} id="tdCmTxt" rows={1} maxLength={1000} placeholder="Escribe un mensaje para DMC" aria-invalid={!!errCm} aria-describedby="e-tdCmTxt"
                    onInput={() => { ajustar(); if ((cm.current?.value.trim().length ?? 0) >= 2) setErrCm(""); }}
                    onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
                  />
                  <button className="td-send" aria-label="Enviar mensaje" disabled={pendiente}><Ic d={P.send} /></button>
                </div>
                <div className="td-cm-n"><span>No escribas claves ni contraseñas: se ocultan.</span><span>Enter envía · Shift+Enter, nueva línea</span></div>
                <div className="msg" id="e-tdCmTxt" style={errCm ? { display: "block" } : undefined}>{errCm}</div>
              </form>
            )}
          </section>
        </div>

        <aside className="td-side" aria-label="Datos del ticket">
          <div className="td-gauge">
            <Anillo pct={d.gauge.pct} color={d.gauge.color} grande={d.gauge.grande} chico={d.gauge.chico} />
            <div><small>SLA de 48 h</small><b>{d.gauge.titulo}</b><span>{d.gauge.linea}</span></div>
          </div>

          <div className="td-card">
            <h3>Datos del ticket</h3>
            <dl className="rs-rows">
              {d.datos.map(([l, v, s]) => (
                <div key={l} style={{ gridTemplateColumns: "104px minmax(0,1fr)" }}>
                  <dt>{l}</dt>
                  <dd>{l === "Tienda" ? <Link className="lnk" href={`/portal/tiendas/${encodeURIComponent(d.tienda.id)}`}>{v}</Link> : v}{s && <small>{s}</small>}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="td-card">
            <h3>Personas</h3>
            <div className="td-ppl">
              <div className={d.tecnico ? "td-p" : "td-p none"}>
                <span className="av">{d.tecnico ? d.tecnico.split(/\s+/).slice(0, 2).map((x) => x[0]).join("").toUpperCase() : "?"}</span>
                <div><small>Técnico DMC</small><b>{d.tecnico ?? "Por asignar"}</b>{!d.tecnico && <span>Te avisamos cuando lo tomen</span>}</div>
              </div>
              {d.contacto && (
                <div className="td-p">
                  <span className="av">{d.contacto.nombre.split(/\s+/).slice(0, 2).map((x) => x[0]).join("").toUpperCase()}</span>
                  <div><small>Contacto en tienda</small><b>{d.contacto.nombre}</b><span>{d.contacto.telTxt}</span></div>
                  {d.contacto.tel && <a className="td-call" href={`tel:+56${d.contacto.tel}`} aria-label={`Llamar a ${d.contacto.nombre}`}><Ic d={P.tel} /></a>}
                </div>
              )}
            </div>
          </div>

          <div className="td-card">
            <h3>Equipo{d.historialTotal > 3 && <Link className="lnk" href={d.historialHref}>Ver {d.historialTotal}</Link>}</h3>
            <div className="td-eq">
              <span className="td-eq-ic"><Ic d={P.antena} /></span>
              <div><b>{d.equipo.titulo}</b><span>{d.equipo.sub}</span>{d.equipo.serie && <><br /><span className="td-sn">{d.equipo.serie}</span></>}</div>
            </div>
            {d.historial.length ? (
              <ul className="td-hist">
                {d.historial.map((h) => (
                  <li key={h.id}><button type="button" onClick={() => verRef(h.id)}><b>{h.id}</b><span>{h.txt}</span><span className={`pill st-${h.estado}`}>{h.estadoN}</span></button></li>
                ))}
              </ul>
            ) : <p className="td-hist-none">{d.historialVacio}</p>}
          </div>

          {d.anterior && (
            <div className="td-card">
              <h3>Ticket anterior</h3>
              <ul className="td-hist">
                <li><button type="button" onClick={() => verRef(d.anterior!.id)}><b>{d.anterior.id}</b><span>{d.anterior.txt}</span><span className={`pill st-${d.anterior.estado}`}>{d.anterior.estadoN}</span></button></li>
              </ul>
            </div>
          )}
        </aside>
      </div>
      {rr.hoja}
      {solicitud.puede && <NuevaSolicitud datos={solicitud} estado={ns.estado} onCerrar={ns.cerrar} />}
    </div>
  );
}
