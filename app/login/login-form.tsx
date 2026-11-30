"use client";

import { useActionState, useRef, useState } from "react";
import { loginAction, type LoginState } from "@/app/actions/auth";
import { Aviso, BotonEnviar, CampoClave, CampoTexto } from "./campos";

/** Mismo criterio que el servidor (z.email o usuario): solo se adelanta el mensaje, la decisión es de loginAction. */
const CORREO = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USUARIO = /^[a-z0-9.-]{4,40}$/i;

function validarCorreo(v: string): string {
  if (!v) return "Ingresa tu correo o usuario.";
  if (v.includes("@")) return CORREO.test(v) ? "" : "El correo no es válido. Revisa que esté completo, por ejemplo nombre@empresa.cl.";
  return USUARIO.test(v) ? "" : "El usuario no es válido. Usa de 4 a 40 letras, números, puntos o guiones.";
}

type Props = {
  onForgot: () => void;
  onShake: () => void;
  /** Se llama al enviar credenciales válidas (lanza una ráfaga de ondas en el banner). */
  onSubmit: () => void;
};

export function LoginForm({ onForgot, onShake, onSubmit }: Props) {
  const [correo, setCorreo] = useState("");
  const [clave, setClave] = useState("");
  const [recordar, setRecordar] = useState(false);
  const [errores, setErrores] = useState<{ correo?: string; clave?: string }>({});
  const [alerta, setAlerta] = useState("");
  const correoRef = useRef<HTMLInputElement>(null);
  const claveRef = useRef<HTMLInputElement>(null);

  const [, accion, enviando] = useActionState<LoginState, FormData>(async (previo, fd) => {
    const r = await loginAction(previo, fd);
    // Si el acceso es correcto loginAction redirige y no llega aquí.
    if (r.error) {
      setAlerta(r.error);
      setClave("");
      claveRef.current?.focus();
      onShake();
    }
    return r;
  }, {});

  const limpiar = (campo: "correo" | "clave") => {
    setErrores((e) => (e[campo] ? { ...e, [campo]: "" } : e));
    setAlerta("");
  };

  function alEnviar(e: React.FormEvent<HTMLFormElement>) {
    if (enviando) { e.preventDefault(); return; }
    setAlerta("");
    const sig = { correo: validarCorreo(correo.trim()), clave: clave ? "" : "Ingresa tu contraseña." };
    setErrores(sig);
    if (sig.correo || sig.clave) {
      e.preventDefault();
      (sig.correo ? correoRef : claveRef).current?.focus();
      onShake();
      return;
    }
    onSubmit();
  }

  return (
    <div>
      <h1>Iniciar sesión</h1>
      <p className="dl-sub">Ingresa tus credenciales para continuar.</p>

      <Aviso>{alerta}</Aviso>

      <form action={accion} onSubmit={alEnviar} noValidate>
        <CampoTexto
          ref={correoRef}
          id="mail"
          name="mail"
          label="Correo o usuario"
          icon="user"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={120}
          autoFocus
          placeholder="nombre@empresa.cl"
          value={correo}
          error={errores.correo}
          onChange={(e) => { setCorreo(e.target.value); limpiar("correo"); }}
        />

        <CampoClave
          ref={claveRef}
          id="pass"
          name="pass"
          label="Contraseña"
          autoComplete="current-password"
          maxLength={128}
          placeholder="Tu contraseña"
          value={clave}
          error={errores.clave}
          onChange={(e) => { setClave(e.target.value); limpiar("clave"); }}
        />

        <div className="dl-row">
          <label className="dl-check">
            <input type="checkbox" id="recordar" name="recordar" checked={recordar} onChange={(e) => setRecordar(e.target.checked)} />
            <span>Mantener sesión</span>
          </label>
          <button className="dl-link" type="button" onClick={onForgot}>
            ¿Olvidaste tu contraseña?
          </button>
        </div>

        <BotonEnviar cargando={enviando} flecha>Ingresar</BotonEnviar>
      </form>

      <p className="dl-help">¿Problemas para ingresar? Contacta al área de TI de Grupo DMC o a tu ejecutivo de cuenta.</p>
    </div>
  );
}
