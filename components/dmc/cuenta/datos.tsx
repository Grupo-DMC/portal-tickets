"use client";

import { useState, useTransition, type FormEvent } from "react";
import { guardarDatosAction } from "@/app/actions/cuenta";
import { validarDatos, type DatosEditables, type ErroresDatos } from "@/lib/dmc/cuenta";
import { telFmt } from "@/lib/dmc/formato";
import { useToast } from "../toast";

// Formulario «Datos»: nombre, correo y teléfono.

export function FormDatos({ guardado }: { guardado: DatosEditables }) {
  const toast = useToast();
  const [pendiente, transicion] = useTransition();
  const [nombre, setNombre] = useState(guardado.nombre);
  const [correo, setCorreo] = useState(guardado.correo);
  const [tel, setTel] = useState(guardado.telefono ? telFmt(guardado.telefono) : "");
  const [errores, setErrores] = useState<ErroresDatos>({});

  const digitos = tel.replace(/\D/g, "");
  const sinCambios = nombre.trim() === guardado.nombre && correo.trim() === guardado.correo && digitos === guardado.telefono;
  const limpiar = (campo: keyof DatosEditables) => setErrores((e) => ({ ...e, [campo]: undefined }));

  const enviar = (ev: FormEvent) => {
    ev.preventDefault();
    if (sinCambios || pendiente) return;
    const v = validarDatos({ nombre, correo, telefono: digitos });
    // El correo que ya está guardado no se vuelve a juzgar.
    if (correo.trim().toLowerCase() === guardado.correo.toLowerCase()) delete v.errores.correo;
    setErrores(v.errores);
    if (Object.keys(v.errores).length) return;
    transicion(async () => {
      const r = await guardarDatosAction({ nombre, correo, telefono: digitos });
      if (!r.ok) {
        setErrores(r.errores ?? {});
        if (!r.errores) toast(r.aviso);
        return;
      }
      setNombre(v.datos.nombre);
      setCorreo(v.datos.correo);
      toast(r.aviso);
    });
  };

  return (
    <form className="card cu-box" noValidate onSubmit={enviar}>
      <h3>Datos</h3>
      <p className="cu-sub">El correo es con el que entras al sistema.</p>
      <div className="fr">
        <label htmlFor="cuN">Nombre</label>
        <input id="cuN" className={errores.nombre ? "input cu-in bad" : "input cu-in"} autoComplete="name" maxLength={120}
          aria-invalid={!!errores.nombre} value={nombre} onChange={(e) => { setNombre(e.target.value); limpiar("nombre"); }} />
        <div className="msg">{errores.nombre}</div>
      </div>
      <div className="g2">
        <div className="fr">
          <label htmlFor="cuE">Correo</label>
          <input id="cuE" type="email" className={errores.correo ? "input cu-in bad" : "input cu-in"} autoComplete="email" maxLength={120}
            aria-invalid={!!errores.correo} value={correo} onChange={(e) => { setCorreo(e.target.value); limpiar("correo"); }} />
          <div className="msg">{errores.correo}</div>
        </div>
        <div className="fr">
          <label htmlFor="cuT">Teléfono <span className="hint">opcional</span></label>
          <div className={errores.telefono ? "tel cu-tel bad" : "tel cu-tel"}>
            <span>+56</span>
            <input id="cuT" inputMode="numeric" maxLength={11} placeholder="9 1234 5678" autoComplete="tel-national" aria-invalid={!!errores.telefono}
              value={tel}
              onChange={(e) => {
                const d = e.target.value.replace(/\D/g, "").slice(0, 9);
                setTel(d.length === 9 ? telFmt(d) : d);
                limpiar("telefono");
              }} />
          </div>
          <div className="msg">{errores.telefono}</div>
        </div>
      </div>
      <div className="cu-foot">
        <button type="submit" className="btn-pri" disabled={sinCambios || pendiente}>Guardar datos</button>
      </div>
    </form>
  );
}
