"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { leerSoporteAction, responderSoporteAction } from "@/app/actions/mesa";
import { MENSAJE_MAX, validarRespuesta } from "@/lib/dmc/mesa-reglas";
import { textoSinLeer, type ConversacionAbierta, type ItemConversacion } from "@/lib/dmc/mesa-soporte";
import { Icono } from "../iconos";
import { useAccion } from "./usar";

// Soporte: lo que las tiendas escriben desde su portal (tickets.soporte_mensaje).
// En pantallas angostas se ve la lista o la conversación, no ambas.

/** Cada cuánto se vuelve a leer mientras la pantalla está a la vista. */
const REFRESCO_MS = 30_000;

export function SoporteMesa({ items, abierta }: { items: ItemConversacion[]; abierta: ConversacionAbierta | null }) {
  const router = useRouter();
  useEffect(() => {
    const reloj = setInterval(() => { if (document.visibilityState === "visible") router.refresh(); }, REFRESCO_MS);
    return () => clearInterval(reloj);
  }, [router]);
  const sinLeer = items.reduce((n, c) => n + c.sinLeer, 0);
  return (
    <>
      <CabeceraSoporte nota={sinLeer ? `${textoSinLeer(sinLeer)}.` : ""} />
      {items.length === 0 ? (
        <section className="ad-card"><div className="lp-rp-empty"><span><Icono nombre="chat" /></span><p>Ninguna tienda ha escrito todavía.</p></div></section>
      ) : (
        <div className={abierta ? "ad-sop con" : "ad-sop"}>
          <nav className="ad-card ad-sop-l" aria-label="Conversaciones">
            {items.map((c) => (
              <Link key={c.sucursalId} href={`/mesa/soporte?tienda=${c.sucursalId}`} scroll={false}
                className={c.sucursalId === abierta?.sucursalId ? "ad-mini on" : "ad-mini"} aria-current={c.sucursalId === abierta?.sucursalId ? "true" : undefined}>
                <span className="ad-sop-t">
                  <b>{c.tienda}</b>
                  <small>{c.cliente}</small>
                  <small className="ad-sop-r">{c.resumen}</small>
                </span>
                <span className="ad-sop-m">
                  <small>{c.cuando}</small>
                  {c.sinLeer > 0 && <b className="ad-sop-n" aria-label={textoSinLeer(c.sinLeer)}>{c.sinLeer}</b>}
                </span>
              </Link>
            ))}
          </nav>
          {abierta ? <Chat key={abierta.sucursalId} c={abierta} /> : (
            <section className="ad-card ad-sop-v"><div className="lp-rp-empty"><span><Icono nombre="chat" /></span><p>Elige una conversación para leerla y responder.</p></div></section>
          )}
        </div>
      )}
    </>
  );
}

export function CabeceraSoporte({ nota = "" }: { nota?: string }) {
  return (
    <div className="ad-h">
      <div>
        <p className="ad-eye">Mesa de ayuda</p>
        <h1>Soporte</h1>
        <p className="ad-sub">Lo que las tiendas escriben desde su portal. {nota && <b>{nota}</b>}</p>
      </div>
    </div>
  );
}

function Chat({ c }: { c: ConversacionAbierta }) {
  const cuerpo = useRef<HTMLDivElement>(null);
  const { pendiente, ejecutar } = useAccion();
  const marca = useAccion();
  const marcar = useRef(marca.ejecutar);
  useEffect(() => { marcar.current = marca.ejecutar; });
  const [texto, setTexto] = useState("");
  const [error, setError] = useState("");

  // Abrir la conversación = leerla: se marca hasta el último mensaje que se muestra.
  useEffect(() => {
    if (c.sinLeer > 0 && c.ultimoId > 0) marcar.current(() => leerSoporteAction(c.sucursalId, c.ultimoId));
  }, [c.sucursalId, c.sinLeer, c.ultimoId]);
  useEffect(() => { const b = cuerpo.current; if (b) b.scrollTop = b.scrollHeight; }, [c.ultimoId]);

  const enviar = (e?: FormEvent) => {
    e?.preventDefault();
    if (pendiente) return;
    const r = validarRespuesta(texto);
    if (!r.ok) { setError(r.error); return; }
    setError("");
    ejecutar(() => responderSoporteAction(c.sucursalId, texto), { exito: () => setTexto(""), error: setError });
  };

  return (
    <section className="lp-chat ad-sop-v" aria-label={`Conversación con ${c.tienda}`}>
      <div className="lp-chat-h">
        <Link href="/mesa/soporte" scroll={false} className="lnk ad-sop-volver">Volver</Link>
        <div><b>{c.tienda}</b><small>{c.cliente}</small></div>
      </div>
      <div className="lp-chat-b" ref={cuerpo}>
        <ol className="td-chat">
          {c.lineas.map((x, i) =>
            x.k === "dia" ? <li key={i} className="td-day">{x.txt}</li> : (
              <li key={i} className={`td-msg ${x.clase}`}>
                <span className="av">{x.av}</span>
                <div>
                  <div className="td-bub"><span className="td-bub-h"><b>{x.autor}</b> · {x.hora}</span>{x.txt}</div>
                  {x.oculto && <small className="ad-sop-o">Ocultamos una clave que venía en el texto.</small>}
                </div>
              </li>
            ),
          )}
        </ol>
      </div>
      <form className="lp-chat-f" onSubmit={enviar}>
        <div className="td-cm" style={{ margin: 0 }}>
          <label className="sr" htmlFor="adSopTxt">Respuesta</label>
          <textarea id="adSopTxt" rows={1} maxLength={MENSAJE_MAX} value={texto} placeholder={`Responder a ${c.tienda}`}
            onChange={(e) => { setTexto(e.target.value); setError(""); }}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviar(); } }} />
          <button className="td-send" aria-label="Enviar" disabled={pendiente}><Icono nombre="enviar" /></button>
        </div>
        <div className="msg" role="alert">{error}</div>
      </form>
    </section>
  );
}
