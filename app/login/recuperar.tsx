"use client";

import { useEffect, useRef } from "react";
import { Icono } from "./iconos";

/**
 * El portal no envía correos ni cambia contraseñas por sí mismo (la base se usa solo
 * para lectura), así que esta vista orienta en lugar de simular un envío.
 */
export function Recuperar({ onBack }: { onBack: () => void }) {
  const titulo = useRef<HTMLHeadingElement>(null);
  useEffect(() => { titulo.current?.focus(); }, []);

  return (
    <div>
      <h1 ref={titulo} tabIndex={-1}>Recuperar contraseña</h1>
      <p className="dl-sub">El restablecimiento lo gestiona el equipo de Grupo DMC.</p>

      <p className="dl-demo-note">
        Escribe al área de TI de Grupo DMC o a tu ejecutivo de cuenta indicando el correo con el que ingresas, y te entregarán una contraseña nueva.
      </p>

      <button className="dl-btn-ghost" type="button" onClick={onBack}>
        <Icono name="arrowLeft" />
        Volver a iniciar sesión
      </button>
    </div>
  );
}
