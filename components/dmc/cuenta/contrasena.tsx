"use client";

import { useState, useTransition, type FormEvent } from "react";
import { cambiarClaveAction } from "@/app/actions/cuenta";
import { CLAVE_MAX_BYTES, claveDemasiadoLarga, reglasClave, seguridadClave } from "@/lib/dmc/cuenta";
import { useToast } from "../toast";

// Formulario «Contraseña», con el medidor y las reglas del prototipo.

export function FormClave({ correo }: { correo: string }) {
  const toast = useToast();
  const [pendiente, transicion] = useTransition();
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [repetida, setRepetida] = useState("");
  const [ver, setVer] = useState(false);
  const [errActual, setErrActual] = useState("");
  const [errNueva, setErrNueva] = useState("");

  const reglas = reglasClave(actual, nueva, repetida, correo);
  const nivel = seguridadClave(nueva);
  const larga = claveDemasiadoLarga(nueva);
  const lista = !!actual && !larga && reglas.every((r) => r.ok);
  const tipo = ver ? "text" : "password";
  const escribir = (poner: (v: string) => void) => (e: { target: { value: string } }) => {
    poner(e.target.value);
    setErrActual("");
    setErrNueva("");
  };

  const enviar = (ev: FormEvent) => {
    ev.preventDefault();
    if (!lista || pendiente) return;
    transicion(async () => {
      const r = await cambiarClaveAction({ actual, nueva, repetida });
      if (!r.ok) {
        setErrActual(r.errores?.actual ?? "");
        setErrNueva(r.errores?.nueva ?? "");
        if (!r.errores) toast(r.aviso);
        return;
      }
      setActual(""); setNueva(""); setRepetida(""); setVer(false);
      toast(r.aviso);
    });
  };

  return (
    <form className="card cu-box" noValidate onSubmit={enviar}>
      <h3>Contraseña</h3>
      <p className="cu-sub">Al cambiarla se cierran tus sesiones en otros equipos.</p>
      <div className="fr">
        <label htmlFor="cuP0">Contraseña actual</label>
        <input id="cuP0" type={tipo} className={errActual ? "input cu-in bad" : "input cu-in"} autoComplete="current-password" maxLength={128}
          aria-invalid={!!errActual} value={actual} onChange={escribir(setActual)} />
        <div className="msg" role="alert">{errActual}</div>
      </div>
      <div className="g2">
        <div className="fr">
          <label htmlFor="cuP1">Contraseña nueva</label>
          <input id="cuP1" type={tipo} className="input cu-in" autoComplete="new-password" maxLength={CLAVE_MAX_BYTES} value={nueva} onChange={escribir(setNueva)} />
        </div>
        <div className="fr">
          <label htmlFor="cuP2">Repite la nueva</label>
          <input id="cuP2" type={tipo} className="input cu-in" autoComplete="new-password" maxLength={CLAVE_MAX_BYTES} value={repetida} onChange={escribir(setRepetida)} />
        </div>
      </div>
      <div className="cu-meter" aria-hidden="true">
        <i style={{ width: nivel ? `${nivel.ancho}%` : 0, background: nivel?.color }} />
      </div>
      <p className="cu-str" aria-live="polite" style={{ color: larga ? "var(--red)" : nivel?.color }}>
        {larga ? "La contraseña nueva es demasiado larga." : nivel ? `Seguridad: ${nivel.texto}` : ""}
      </p>
      <ul className="cu-rules">
        {reglas.map((r) => (
          <li key={r.k} className={r.ok ? "ok" : nueva && (r.k !== "eq" || repetida) ? "bad" : undefined}>
            <i aria-hidden="true">{r.ok ? "✓" : "·"}</i>
            {r.texto}
            <span className="sr">{r.ok ? ": cumplida" : ": pendiente"}</span>
          </li>
        ))}
      </ul>
      <div className="msg cu-err" role="alert">{errNueva}</div>
      <label className="cu-show">
        <input type="checkbox" checked={ver} onChange={(e) => setVer(e.target.checked)} /> Mostrar las contraseñas
      </label>
      <div className="cu-foot">
        <button type="submit" className="btn-pri" disabled={!lista || pendiente}>Cambiar contraseña</button>
      </div>
    </form>
  );
}
