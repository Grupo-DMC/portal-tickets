"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { comentarLocalAction, confirmarLocalAction, reabrirLocalAction } from "@/app/actions/local";
import type { DetalleReporte } from "@/lib/dmc/local";
import { useToast } from "../toast";
import { Ic, P } from "./ic";
import { Avance } from "./piezas";

// Columna izquierda del detalle del reporte: avance, "¿Quedó funcionando?" y la
// conversación con DMC (sin notas internas: el servidor no las trae). Aquí viven las
// tres acciones: escribir, confirmar ("Sí, funciona") y reabrir ("No, sigue fallando").

export function ColumnaReporte({ d, soloLectura = false }: { d: DetalleReporte; soloLectura?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [pendiente, transicion] = useTransition();
  const [reabrir, setReabrir] = useState(false);
  const [error, setError] = useState("");
  const ta = useRef<HTMLTextAreaElement>(null);

  const refrescar = (aviso: string) => { toast(aviso); router.refresh(); };

  const confirmar = () => transicion(async () => {
    const r = await confirmarLocalAction(d.id);
    if (!r.ok) return toast(r.aviso);
    refrescar(r.aviso);
  });

  const enviar = (e: FormEvent) => {
    e.preventDefault();
    const txt = ta.current?.value.trim() ?? "";
    if (txt.length < 2) { setError("Escribe un mensaje."); ta.current?.focus(); return; }
    transicion(async () => {
      const r = reabrir ? await reabrirLocalAction(d.id, txt) : await comentarLocalAction(d.id, txt);
      if (!r.ok) { setError(r.error ?? ""); toast(r.aviso); return; }
      if (ta.current) ta.current.value = "";
      setError(""); setReabrir(false);
      refrescar(r.aviso);
    });
  };

  const sigueFallando = () => { setReabrir(true); setTimeout(() => ta.current?.focus(), 0); };

  return (
    <div>
      <section className="lp-card">
        <div className="lp-tk-h">
          <h1 className="lp-h1" style={{ fontSize: 26 }}>{d.id}</h1>
          <span className={`pill st-${d.estado}`}>{d.estadoN}</span>
        </div>
        <p className="lp-sub" style={{ marginBottom: 14 }}>{d.resumen}</p>
        <Avance p={d.progreso} />
        {d.porConfirmar && (
          <div className="lp-side-tip" style={{ marginTop: 14, background: "var(--green-soft)", color: "#0F5135" }}>
            <b>¿Quedó funcionando?</b><br />{d.porConfirmar.solucion}
            {!soloLectura && (
              <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                <button type="button" className="btn-pri sm" disabled={pendiente} onClick={confirmar}>Sí, funciona</button>
                <button type="button" className="btn-out sm" disabled={pendiente} onClick={sigueFallando}>No, sigue fallando</button>
              </div>
            )}
          </div>
        )}
      </section>
      <section className="lp-card">
        <h3>Conversación con DMC</h3>
        <ol className="td-chat">
          {d.conversacion.map((x, i) => {
            if (x.k === "dia") return <li key={i} className="td-day">{x.txt}</li>;
            if (x.k === "sys") return <li key={i} className={x.hecho ? "td-sys ok" : "td-sys"}><Ic d={x.hecho ? P.check : P.clock} /><span>{x.txt} · {x.hora}</span></li>;
            return (
              <li key={i} className={`td-msg ${x.clase}`}>
                <span className="av">{x.av}</span>
                <div>
                  <div className="td-bub">
                    <span className="td-bub-h"><b>{x.autor}{x.oficina ? " · oficina" : ""}</b> · {x.hora}</span>
                    {x.txt}
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
        {soloLectura ? (
          <p className="vb-aviso"><b>Solo lectura</b>Estás viendo el portal como la tienda: no puedes escribir, confirmar ni reabrir.</p>
        ) : d.cerrado ? (
          <div className="lp-again">
            <p>Este reporte está cerrado. ¿La falla volvió? Repórtala de nuevo con los mismos datos y DMC verá que es una repetición de {d.id}.</p>
            <Link className="btn-pri sm" href={`/local/reportar?anterior=${encodeURIComponent(d.id)}`}><Ic d={P.repetir} />Volver a reportar esta falla</Link>
          </div>
        ) : (
          <form onSubmit={enviar}>
            <div className="td-cm">
              <label className="sr" htmlFor="lpCmTxt">Mensaje</label>
              <textarea id="lpCmTxt" ref={ta} rows={1} maxLength={1000} onChange={() => setError("")}
                placeholder={reabrir ? "Cuéntanos qué sigue fallando y lo reabrimos" : "Escribe un mensaje para DMC"} />
              <button className="td-send" aria-label={reabrir ? "Reabrir el reporte" : "Enviar"} disabled={pendiente}><Ic d={P.enviar} /></button>
            </div>
            <div className="msg" id="e-lpCmTxt">{error}</div>
          </form>
        )}
      </section>
    </div>
  );
}
