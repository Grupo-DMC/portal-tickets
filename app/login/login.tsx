"use client";

import Image from "next/image";
import { useCallback, useRef, useState } from "react";
import { LoginForm } from "./login-form";
import type { OndasApi } from "./ondas";
import { PanelMarca } from "./panel-marca";
import { Recuperar } from "./recuperar";
import logo from "./assets/logo-dmc.png";
import "./login.css";

/** Login único de Grupo DMC. Vistas: iniciar sesión y recuperar contraseña. */
export function Login({ fontClass, demo }: { fontClass: string; demo: { correo: string; clave: string } | null }) {
  const [vista, setVista] = useState<"login" | "recuperar">("login");
  const ondasRef = useRef<OndasApi>(null);
  const envoltorioRef = useRef<HTMLElement>(null);

  // Reinicia la animación de "sacudida" del formulario ante un error.
  const sacudir = useCallback(() => {
    const el = envoltorioRef.current;
    if (!el) return;
    el.classList.remove("dl-shake");
    void el.offsetWidth;
    el.classList.add("dl-shake");
  }, []);

  const ir = (v: "login" | "recuperar") => {
    envoltorioRef.current?.classList.remove("dl-shake");
    setVista(v);
  };

  return (
    <div className={`dl-shell ${fontClass}`}>
      <PanelMarca ondasRef={ondasRef} />

      <main className="dl-panel">
        <div className="dl-stage">
          <section className="dl-form-wrap" ref={envoltorioRef}>
            <Image className="dl-logo" src={logo} alt="Grupo DMC, Ideas Tecnológicas de Seguridad" priority />

            {vista === "login" ? (
              <LoginForm
                inicial={demo ?? { correo: "", clave: "" }}
                onShake={sacudir}
                onForgot={() => ir("recuperar")}
                onSubmit={() => ondasRef.current?.pulse()}
              />
            ) : (
              <Recuperar onBack={() => ir("login")} />
            )}
          </section>
        </div>

        <footer className="dl-panel-foot">
          <span>© {new Date().getFullYear()} Grupo DMC · Ideas Tecnológicas de Seguridad</span>
          {demo && <span className="dl-badge-demo">Modo demostración</span>}
        </footer>
      </main>
    </div>
  );
}
