"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { enviarSoporteAction, marcarSoporteLeidoAction } from "@/app/actions/local";
import type { LineaSoporte } from "@/lib/dmc/local";
import { useToast } from "../toast";
import { Ic, P } from "./ic";

// Chat con la mesa de ayuda (tickets.soporte_mensaje). Al abrirlo marca como leídos los
// mensajes de DMC; al enviar, guarda el mensaje y recarga la conversación.

const ATAJOS = ["¿Cuándo viene el técnico?", "La antena sigue sonando", "Necesito una visita", "Gracias, quedó funcionando"];

export function ChatSoporte({ lineas, hayNuevos, nombre, llamar, soloLectura = false }: {
  lineas: LineaSoporte[]; hayNuevos: boolean; nombre: string; llamar: ReactNode;
  /** Un admin mirando con «Ver como tienda»: sin escribir y sin marcar como leído lo que la tienda no ha visto. */
  soloLectura?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [pendiente, transicion] = useTransition();
  const cuerpo = useRef<HTMLDivElement>(null);
  const ta = useRef<HTMLTextAreaElement>(null);
  const [error, setError] = useState("");

  // Abrir la pantalla = leer: se apaga el aviso del menú.
  useEffect(() => {
    if (!hayNuevos || soloLectura) return;
    void marcarSoporteLeidoAction().then(() => router.refresh());
  }, [hayNuevos, soloLectura, router]);
  // Siempre al último mensaje.
  useEffect(() => { const b = cuerpo.current; if (b) b.scrollTop = b.scrollHeight; }, [lineas.length]);

  const enviar = (txt: string) => {
    const limpio = txt.trim();
    if (!limpio) return;
    transicion(async () => {
      const r = await enviarSoporteAction(limpio);
      if (!r.ok) { setError(r.error ?? ""); toast(r.aviso); return; }
      setError("");
      if (ta.current) ta.current.value = "";
      router.refresh();
      ta.current?.focus();
    });
  };
  const alEnviar = (e: FormEvent) => { e.preventDefault(); enviar(ta.current?.value ?? ""); };

  return (
    <section className="lp-chat">
      <div className="lp-chat-h">
        <span className="av">DMC</span>
        <div>
          <b>Mesa de ayuda DMC</b>
          <small>Te responden por aquí, de lunes a sábado</small>
        </div>
        {llamar}
      </div>
      <div className="lp-chat-b" id="lpChatB" ref={cuerpo}>
        <ol className="td-chat">
          {lineas.map((x, i) =>
            x.k === "dia" ? <li key={i} className="td-day">{x.txt}</li> : (
              <li key={i} className={`td-msg ${x.clase}`}>
                <span className="av">{x.av}</span>
                <div><div className="td-bub"><span className="td-bub-h"><b>{x.autor}</b> · {x.hora}</span>{x.txt}</div></div>
              </li>
            ),
          )}
          {!lineas.length && <li className="td-day">Aún no hay mensajes, {nombre.split(" ")[0]}. Escríbenos y te respondemos por aquí.</li>}
        </ol>
      </div>
      {soloLectura ? (
        <div className="lp-chat-f">
          <p className="vb-aviso"><b>Solo lectura</b>Estás viendo el chat de la tienda: no puedes escribir.</p>
        </div>
      ) : (
        <form className="lp-chat-f" id="lpSop" onSubmit={alEnviar}>
          <div className="lp-chips">
            {ATAJOS.map((c) => <button key={c} type="button" disabled={pendiente} onClick={() => enviar(c)}>{c}</button>)}
          </div>
          <div className="td-cm" style={{ margin: 0 }}>
            <label className="sr" htmlFor="lpSopTxt">Mensaje</label>
            <textarea id="lpSopTxt" ref={ta} rows={1} maxLength={1000} placeholder="Escribe tu mensaje" onChange={() => setError("")}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviar(e.currentTarget.value); } }} />
            <button className="td-send" aria-label="Enviar" disabled={pendiente}><Ic d={P.enviar} /></button>
          </div>
          {error && <div className="msg">{error}</div>}
        </form>
      )}
    </section>
  );
}

/** Pestañas "En curso" / "Anteriores" de la lista de reportes de Soporte. */
export function TabsSoporte({ tab, nAbiertos, nOtros }: { tab: "abiertos" | "otros"; nAbiertos: number; nOtros: number }) {
  const router = useRouter();
  const ir = (k: "abiertos" | "otros") => router.replace(k === "abiertos" ? "/local/soporte" : "/local/soporte?sop=otros", { scroll: false });
  return (
    <div className="us-tabs lp-sop-tabs" role="tablist" aria-label="Tus reportes">
      <button type="button" role="tab" aria-selected={tab === "abiertos"} onClick={() => ir("abiertos")}>En curso <b>{nAbiertos}</b></button>
      <button type="button" role="tab" aria-selected={tab === "otros"} onClick={() => ir("otros")}>Anteriores <b>{nOtros}</b></button>
    </div>
  );
}
