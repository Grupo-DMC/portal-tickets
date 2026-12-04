"use client";

import { useTransition } from "react";
import { cerrarOtrasSesionesAction } from "@/app/actions/cuenta";
import { useToast } from "../toast";

// «Dónde tienes la sesión abierta». El portal no guarda la lista de sesiones: solo
// se muestra este equipo, y el botón corta cualquier otra.

const PC = "M3 5h18v11H3zM8 20h8M12 16v4";
const TELEFONO = "M7 3h10v18H7zM11 18h2";

export function Sesiones({ equipo }: { equipo: { nombre: string; movil: boolean } }) {
  const toast = useToast();
  const [pendiente, transicion] = useTransition();
  const cerrar = () => transicion(async () => {
    const r = await cerrarOtrasSesionesAction();
    toast(r.aviso);
  });

  return (
    <article className="card cu-box">
      <div className="cu-sh">
        <div>
          <h3>Dónde tienes la sesión abierta</h3>
          <p className="cu-sub">Si crees que tu cuenta quedó abierta en otro equipo, ciérrala ahí y cambia tu contraseña.</p>
        </div>
        <button className="btn-out sm" type="button" disabled={pendiente} onClick={cerrar}>Cerrar en los demás equipos</button>
      </div>
      <ul className="cu-ses">
        <li>
          <span className="ic">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d={equipo.movil ? TELEFONO : PC} />
            </svg>
          </span>
          <div>
            <b>Este equipo</b>
            <small>{equipo.nombre}</small>
          </div>
          <span className="cu-act">Activa ahora</span>
        </li>
      </ul>
    </article>
  );
}
