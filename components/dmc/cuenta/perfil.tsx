"use client";

import { useState, useTransition, type ChangeEvent } from "react";
import { quitarFotoAction, subirFotoAction } from "@/app/actions/cuenta";
import { iniciales } from "@/lib/dmc/catalogos";
import { FOTO_LADO, FOTO_MAX_ORIGINAL, FOTO_TIPOS } from "@/lib/dmc/cuenta";
import { plural } from "@/lib/dmc/formato";
import { Icono } from "../iconos";
import { useToast } from "../toast";

// Tarjeta de presentación de «Mi cuenta», con la foto.

export type Resumen = {
  nombre: string;
  cargo: string;
  correo: string;
  foto?: string;
  ultimoAcceso: string;
  miembroDesde: string;
  empresa: string;
  tiendas: number;
};

/** Recorta al centro un cuadrado de 256 px y lo entrega en JPEG, como el prototipo. */
function recortar(archivo: File): Promise<Blob> {
  return new Promise((listo, fallar) => {
    const url = URL.createObjectURL(archivo);
    const img = new Image();
    const mal = () => { URL.revokeObjectURL(url); fallar(new Error("imagen ilegible")); };
    img.onerror = mal;
    img.onload = () => {
      const lienzo = document.createElement("canvas");
      lienzo.width = lienzo.height = FOTO_LADO;
      const ctx = lienzo.getContext("2d");
      const lado = Math.min(img.width, img.height);
      if (!ctx || !lado) { mal(); return; }
      // JPEG no tiene transparencia: sin fondo, un PNG recortado quedaría negro.
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, FOTO_LADO, FOTO_LADO);
      ctx.drawImage(img, (img.width - lado) / 2, (img.height - lado) / 2, lado, lado, 0, 0, FOTO_LADO, FOTO_LADO);
      URL.revokeObjectURL(url);
      lienzo.toBlob((b) => (b ? listo(b) : fallar(new Error("sin imagen"))), "image/jpeg", 0.88);
    };
    img.src = url;
  });
}

export function Perfil({ r }: { r: Resumen }) {
  const toast = useToast();
  const [pendiente, transicion] = useTransition();
  const [error, setError] = useState("");

  const elegir = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    if (!(FOTO_TIPOS as readonly string[]).includes(f.type)) { setError("Usa una imagen JPG, PNG o WebP."); return; }
    if (f.size > FOTO_MAX_ORIGINAL) { setError("La imagen pesa más de 2 MB."); return; }
    setError("");
    transicion(async () => {
      let recorte: Blob;
      try { recorte = await recortar(f); } catch { setError("No se pudo leer la imagen."); return; }
      const datos = new FormData();
      datos.set("foto", recorte, "foto.jpg");
      const res = await subirFotoAction(datos);
      if (!res.ok) { setError(res.errores?.foto ?? res.aviso); return; }
      toast(res.aviso);
    });
  };

  const quitar = () => transicion(async () => {
    setError("");
    const res = await quitarFotoAction();
    if (!res.ok) { setError(res.aviso); return; }
    toast(res.aviso);
  });

  const archivo = (
    <input type="file" className="sr" accept={FOTO_TIPOS.join(",")} disabled={pendiente} onChange={elegir} />
  );

  return (
    <article className="card cu-prof">
      <div className="cu-band" aria-hidden="true" />
      <div className="cu-row">
        <div className="cu-pic">
          <span className={r.foto ? "cu-av img" : "cu-av"} style={r.foto ? { backgroundImage: `url(${r.foto})` } : undefined} aria-hidden="true">
            {iniciales(r.nombre)}
          </span>
          <label className="cu-cam" title="Cambiar foto">
            <span className="sr">Cambiar foto</span>
            <Icono nombre="camara" grosor={1.8} />
            {archivo}
          </label>
        </div>
        <div className="cu-who">
          <h2>
            <span>{r.nombre}</span>
            <span className="cu-role">{r.cargo ? `Cliente · ${r.cargo}` : "Cliente"}</span>
          </h2>
          <p>{r.correo}</p>
          <div className="cu-foto" aria-busy={pendiente}>
            <label className="btn-out sm">
              Subir foto
              {archivo}
            </label>
            {r.foto && <button className="lnk" type="button" disabled={pendiente} onClick={quitar}>Quitar foto</button>}
            <span>{pendiente ? "Guardando…" : "JPG, PNG o WebP de hasta 2 MB."}</span>
          </div>
          <div className="msg" role="alert">{error}</div>
        </div>
        <dl className="cu-meta">
          <div><dt>Último acceso</dt><dd>{r.ultimoAcceso}</dd></div>
          <div><dt>Miembro desde</dt><dd>{r.miembroDesde}</dd></div>
          <div>
            <dt>Acceso</dt>
            <dd>
              Portal de {r.empresa}
              <small>{r.tiendas} {plural(r.tiendas, "tienda", "tiendas")}</small>
            </dd>
          </div>
        </dl>
      </div>
    </article>
  );
}
