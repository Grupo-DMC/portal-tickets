"use client";

import { useState, type ComponentProps, type KeyboardEvent, type ReactNode, type Ref, type RefObject } from "react";
import { Icono, type NombreIcono } from "./iconos";

/** Mensaje bajo un campo: error (rojo) o aviso (ámbar). */
export function MensajeCampo({ id, tono = "error", children }: { id: string; tono?: "error" | "aviso"; children?: ReactNode }) {
  if (!children) return null;
  return (
    <p className={tono === "error" ? "dl-msg" : "dl-note"} id={id}>
      <Icono name="alert" />
      <span>{children}</span>
    </p>
  );
}

type PropsInput = Omit<ComponentProps<"input">, "ref" | "id" | "type"> & { id: string; label: string; error?: string };

/** Campo de texto con ícono a la izquierda. */
export function CampoTexto({ id, label, icon, error, ref, ...input }: PropsInput & { icon: NombreIcono; ref?: Ref<HTMLInputElement> }) {
  const msgId = `${id}Msg`;
  return (
    <div className="dl-field">
      <label htmlFor={id}>{label}</label>
      <div className="dl-control">
        <Icono name={icon} className="dl-ico" />
        <input ref={ref} id={id} type="text" aria-invalid={error ? "true" : undefined} aria-describedby={error ? msgId : undefined} {...input} />
      </div>
      <MensajeCampo id={msgId}>{error}</MensajeCampo>
    </div>
  );
}

/** Campo de contraseña con botón mostrar/ocultar y aviso de Bloq Mayús. */
export function CampoClave({ id, label, error, ref, ...input }: PropsInput & { ref: RefObject<HTMLInputElement | null> }) {
  const [visible, setVisible] = useState(false);
  const [mayus, setMayus] = useState(false);
  const msgId = `${id}Msg`;
  const mayusId = `${id}Caps`;
  const describedBy = [error && msgId, mayus && mayusId].filter(Boolean).join(" ") || undefined;
  const revisarMayus = (e: KeyboardEvent<HTMLInputElement>) => setMayus(e.getModifierState("CapsLock"));

  return (
    <div className="dl-field">
      <label htmlFor={id}>{label}</label>
      <div className="dl-control dl-has-action">
        <Icono name="lock" className="dl-ico" />
        <input
          ref={ref}
          id={id}
          type={visible ? "text" : "password"}
          aria-invalid={error ? "true" : undefined}
          aria-describedby={describedBy}
          onKeyDown={revisarMayus}
          onKeyUp={revisarMayus}
          onBlur={() => setMayus(false)}
          {...input}
        />
        <button
          className="dl-reveal"
          type="button"
          aria-label={visible ? "Ocultar contraseña" : "Mostrar contraseña"}
          aria-pressed={visible}
          onClick={() => {
            setVisible((v) => !v);
            ref.current?.focus();
          }}
        >
          <Icono name={visible ? "eyeOff" : "eye"} />
        </button>
      </div>
      <MensajeCampo id={msgId}>{error}</MensajeCampo>
      <MensajeCampo id={mayusId} tono="aviso">{mayus ? "Bloq Mayús está activado." : ""}</MensajeCampo>
    </div>
  );
}

/** Botón principal con estado de carga. */
export function BotonEnviar({ cargando, children, flecha = false }: { cargando: boolean; children: ReactNode; flecha?: boolean }) {
  return (
    <button className="dl-btn" type="submit" data-state={cargando ? "loading" : undefined} aria-busy={cargando}>
      <span>{children}</span>
      {flecha && <Icono name="arrow" className="dl-arrow" />}
      <span className="dl-spinner" aria-hidden="true" />
    </button>
  );
}

/** Caja de alerta (error) o aviso (éxito). */
export function Aviso({ tono = "error", children }: { tono?: "error" | "ok"; children?: ReactNode }) {
  if (!children) return null;
  return tono === "error" ? (
    <div className="dl-alert" role="alert">
      <Icono name="alert" />
      <span>{children}</span>
    </div>
  ) : (
    <div className="dl-notice" role="status">
      <Icono name="check" />
      <span>{children}</span>
    </div>
  );
}
