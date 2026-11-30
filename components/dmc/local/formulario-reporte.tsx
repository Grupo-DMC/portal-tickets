"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { plural, telFmt } from "@/lib/dmc/formato";
import { PRIOS, type Prioridad, type TipoFalla } from "@/lib/dmc/catalogos";
import {
  IC_EQ, LP_DESDE, LP_TIPOS, LP_URG, NOMBRE_SECCION, REGLAS, SECCIONES, type SeccionReporte,
} from "@/lib/dmc/local";
import { MENSAJES, MENSAJE_NOMBRE, MENSAJE_TELEFONO } from "@/lib/dmc/reporte";
import { useToast } from "../toast";
import { Ic, P } from "./ic";

// "Reportar una falla" (lpReportar del prototipo): una página con 5 secciones, todas
// obligatorias. Envía el formulario con sus archivos a /api/local/reportes y muestra
// "¡Reporte enviado!" con el folio real que devuelve la base.

export type EquipoForm = { serie: string; tipo: string; ubic: string };
export type InicialForm = { serie?: string; tipos?: TipoFalla[]; urg?: Prioridad; desc?: string; anterior?: string };

type Archivo = { id: number; name: string; video: boolean; url: string; file: File };
type Hecho = { folio: string; nombre: string; tel: string };

const GRILLA_OPC = "lr-opt";

export function FormularioReporte({ sucursal, tienda, equipos, usuario, inicial }: {
  sucursal: number;
  tienda: string;
  equipos: EquipoForm[];
  usuario: { nombre: string; tel: string };
  inicial?: InicialForm;
}) {
  const toast = useToast();
  const siguienteId = useRef(0);
  const nueva = () => ({
    eq: (inicial?.serie ?? null) as string | null, tipos: inicial?.tipos ?? ([] as TipoFalla[]), urg: (inicial?.urg ?? "") as Prioridad | "",
    desde: "hoy", desc: inicial?.desc ?? "", nombre: usuario.nombre, tel: usuario.tel.replace(/\D/g, "").slice(-9),
  });
  const [f, setF] = useState(nueva);
  const [archivos, setArchivos] = useState<Archivo[]>([]);
  const [intento, setIntento] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [hecho, setHecho] = useState<Hecho | null>(null);
  const [deServidor, setDeServidor] = useState<Partial<Record<SeccionReporte, string>>>({});
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const ok: Record<SeccionReporte, boolean> = {
    eq: f.eq !== null,
    tipo: f.tipos.length > 0,
    urg: !!f.urg,
    ev: archivos.length > 0,
    det: f.desc.trim().length >= REGLAS.descMin && f.nombre.trim().length >= REGLAS.nombreMin && /^\d{9}$/.test(f.tel),
  };
  const mensaje = (k: SeccionReporte) =>
    deServidor[k] ?? (k === "det" ? (f.desc.trim().length < REGLAS.descMin ? MENSAJES.det : f.nombre.trim().length < REGLAS.nombreMin ? MENSAJE_NOMBRE : MENSAJE_TELEFONO) : MENSAJES[k]);
  const err = (k: SeccionReporte) => ((intento && !ok[k]) || deServidor[k] ? mensaje(k) : "");
  const faltan = SECCIONES.filter((k) => !ok[k]);

  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => { setF((x) => ({ ...x, [k]: v })); setDeServidor({}); };

  const agregar = (lista: FileList | null) => {
    if (!lista) return;
    let fuera = 0, grandes = 0;
    const nuevos: Archivo[] = [];
    for (const x of [...lista]) {
      if (!/^(image|video)\//.test(x.type)) { fuera++; continue; }
      if (x.size > REGLAS.maxBytes) { grandes++; continue; }
      if (archivos.length + nuevos.length >= REGLAS.maxArchivos) { fuera++; continue; }
      const url = URL.createObjectURL(x);
      urls.current.push(url);
      nuevos.push({ id: ++siguienteId.current, name: x.name, video: x.type.startsWith("video/"), url, file: x });
    }
    if (grandes) toast(`${grandes} ${plural(grandes, "archivo pesa", "archivos pesan")} más de 50 MB y no se agregó`);
    else if (fuera) toast(`Solo fotos o videos, hasta ${REGLAS.maxArchivos} archivos`);
    if (nuevos.length) { setArchivos((a) => [...a, ...nuevos]); setDeServidor({}); }
  };
  const quitar = (id: number) => setArchivos((a) => { const x = a.find((y) => y.id === id); if (x) URL.revokeObjectURL(x.url); return a.filter((y) => y.id !== id); });
  const ir = (k: SeccionReporte) => document.querySelector(`[data-sec="${k}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (enviando) return;
    setIntento(true);
    if (faltan.length) {
      ir(faltan[0]);
      toast(`Falta completar: ${faltan.map((k) => NOMBRE_SECCION[k]).join(", ")}`);
      return;
    }
    const fd = new FormData();
    fd.set("sucursal", String(sucursal));
    fd.set("equipo", f.eq ?? "");
    for (const t of f.tipos) fd.append("tipos", t);
    fd.set("urgencia", f.urg);
    fd.set("desde", f.desde);
    fd.set("descripcion", f.desc.trim());
    fd.set("nombre", f.nombre.trim());
    fd.set("telefono", f.tel);
    if (inicial?.anterior) fd.set("anterior", inicial.anterior);
    for (const a of archivos) fd.append("archivos", a.file, a.name);
    setEnviando(true);
    try {
      const r = await fetch("/api/local/reportes", { method: "POST", body: fd });
      const j = (await r.json().catch(() => ({}))) as { ok?: boolean; folio?: string; aviso?: string; errores?: Partial<Record<SeccionReporte, string>> };
      if (r.ok && j.ok && j.folio) {
        setHecho({ folio: j.folio, nombre: f.nombre.trim(), tel: f.tel });
        window.scrollTo(0, 0);
        return;
      }
      if (j.errores) { setDeServidor(j.errores); const k = SECCIONES.find((s) => j.errores?.[s]); if (k) ir(k); }
      toast(j.aviso ?? "No se pudo enviar el reporte. Intenta de nuevo.");
    } catch {
      toast("No pudimos conectar con el sistema. Revisa tu conexión e intenta de nuevo.");
    } finally {
      setEnviando(false);
    }
  };

  const reiniciar = () => {
    urls.current.forEach((u) => URL.revokeObjectURL(u));
    urls.current = [];
    setArchivos([]); setF({ ...nueva(), eq: null, tipos: [], urg: "", desc: "" }); setIntento(false); setDeServidor({}); setHecho(null);
    window.scrollTo(0, 0);
  };

  if (hecho) {
    return (
      <div className="lp-ok">
        <div className="big"><Ic d={P.check} /></div>
        <h2>¡Reporte enviado!</h2>
        <span className="num">{hecho.folio}</span>
        <ol>
          <li><b>1</b><span>DMC lo recibe y asigna un técnico. Suele tardar cerca de 1 hora.</span></li>
          <li><b>2</b><span>El técnico coordina la visita con <strong>{hecho.nombre}</strong> al +56 {telFmt(hecho.tel)}.</span></li>
          <li><b>3</b><span>Puedes seguir el avance y escribirle a DMC desde &quot;Mis reportes&quot;.</span></li>
        </ol>
        <div className="acts">
          <Link className="btn-pri" href={`/local/reportes/${hecho.folio}`}>Ver mi reporte</Link>
          <button type="button" className="btn-out" onClick={reiniciar}>Reportar otra falla</button>
          <Link className="btn-out" href="/local">Volver al inicio</Link>
        </div>
      </div>
    );
  }

  const eqSel = f.eq === null ? "" : f.eq ? (() => { const e = equipos.find((x) => x.serie === f.eq); return e ? `${e.tipo} · ${e.ubic}` : f.eq; })() : "Por confirmar";
  const filas: [SeccionReporte, string, string][] = [
    ["eq", "Equipo", eqSel],
    ["tipo", "Qué pasa", f.tipos.map((k) => LP_TIPOS.find((x) => x[0] === k)?.[1]).join(", ")],
    ["urg", "Urgencia", f.urg ? LP_URG.find((x) => x[0] === f.urg)?.[1] ?? "" : ""],
    ["ev", "Evidencia", archivos.length ? `${archivos.length} ${plural(archivos.length, "archivo", "archivos")}` : ""],
    ["det", "Detalle y contacto", ok.det ? `${f.nombre.trim()} · +56 ${telFmt(f.tel)}` : ""],
  ];
  const listos = filas.filter(([k]) => ok[k]).length;

  const Sec = ({ k, n, t, sub, children }: { k: SeccionReporte; n: number; t: string; sub: string; children: React.ReactNode }) => (
    <section className={`lr-sec${ok[k] ? " done" : ""}${err(k) ? " err" : ""}`} data-sec={k} aria-labelledby={`lrT-${k}`}>
      <header>
        <span className="lr-n">{n}</span>
        <div>
          <h2 id={`lrT-${k}`}>{t}</h2>
          <p>{sub}</p>
        </div>
      </header>
      {children}
      <div className="msg" id={`e-lr-${k}`}>{err(k)}</div>
    </section>
  );

  return (
    <>
      <Link href="/local" className="td-back"><Ic d={P.izq} />Inicio</Link>
      <h1 className="lp-h1" style={{ marginTop: 10 }}>Reportar una falla</h1>
      <p className="lp-sub">{tienda} · completa las 5 secciones. Todas son obligatorias.</p>
      <form className="lr" noValidate onSubmit={enviar}>
        <div className="lr-main">
          {Sec({
            k: "eq", n: 1, t: "¿Qué equipo falla?", sub: 'Si no sabes cuál es, marca "No estoy seguro" y el técnico lo revisa.',
            children: (
              <div className="lr-grid">
                {equipos.map((e) => (
                  <button key={e.serie} type="button" className={GRILLA_OPC} role="radio" aria-checked={f.eq === e.serie} onClick={() => set("eq", e.serie)}>
                    <span className="ic"><Ic d={IC_EQ} /></span><b>{e.tipo}</b><span>{e.ubic}</span>
                  </button>
                ))}
                <button type="button" className={GRILLA_OPC} role="radio" aria-checked={f.eq === ""} onClick={() => set("eq", "")}>
                  <span className="ic"><Ic d={P.duda} /></span><b>No estoy seguro</b><span>Lo revisa el técnico</span>
                </button>
              </div>
            ),
          })}
          {Sec({
            k: "tipo", n: 2, t: "¿Qué está pasando?", sub: "Puedes marcar más de una opción.",
            children: (
              <div className="lr-grid three">
                {LP_TIPOS.map(([k, n, d, ic]) => (
                  <button key={k} type="button" className={GRILLA_OPC} aria-pressed={f.tipos.includes(k)} title={d}
                    onClick={() => set("tipos", f.tipos.includes(k) ? f.tipos.filter((x) => x !== k) : [...f.tipos, k])}>
                    <span className="ic"><Ic d={ic} /></span><b>{n}</b><span>{d}</span>
                  </button>
                ))}
              </div>
            ),
          })}
          {Sec({
            k: "urg", n: 3, t: "¿Qué tan urgente es?", sub: "Así DMC sabe qué atender primero.",
            children: (
              <div className="lr-urg">
                {LP_URG.map(([k, n, d]) => (
                  <button key={k} type="button" className="lr-u" role="radio" aria-checked={f.urg === k} style={{ "--c": PRIOS[k].c } as React.CSSProperties} onClick={() => set("urg", k)}>
                    <i /><b>{n}</b><span>{d}</span><small>Prioridad {PRIOS[k].n.toLowerCase()}</small>
                  </button>
                ))}
              </div>
            ),
          })}
          {Sec({
            k: "ev", n: 4, t: "Evidencia", sub: `Sube al menos 1 foto o video (hasta ${REGLAS.maxArchivos}, máx. 50 MB cada uno).`,
            children: (
              <>
                <ul className="lr-tips">
                  <li><Ic d={P.check} />Foto del equipo completo</li>
                  <li><Ic d={P.check} />Foto de cerca de la falla o el daño</li>
                  <li><Ic d={P.check} />Video de la alarma sonando, si aplica</li>
                </ul>
                <div className="lr-up">
                  <label className="lr-btn"><Ic d={P.camara} />Tomar foto<input type="file" className="sr" accept="image/*" capture="environment" onChange={(e) => { agregar(e.target.files); e.target.value = ""; }} /></label>
                  <label className="lr-btn"><Ic d={P.video} />Grabar video<input type="file" className="sr" accept="video/*" capture="environment" onChange={(e) => { agregar(e.target.files); e.target.value = ""; }} /></label>
                  <label className="lr-btn"><Ic d={P.subir} />Subir desde la galería<input type="file" className="sr" accept="image/*,video/*" multiple onChange={(e) => { agregar(e.target.files); e.target.value = ""; }} /></label>
                </div>
                <div className="lr-thumbs" id="lrThumbs">
                  {archivos.map((x) => (
                    <figure className="lr-th" key={x.id}>
                      {x.video ? (<><video src={x.url} muted preload="metadata" /><span className="pl"><Ic d={P.play} /></span></>) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={x.url} alt="" />
                      )}
                      <figcaption>{x.name}</figcaption>
                      <button type="button" aria-label={`Quitar ${x.name}`} onClick={() => quitar(x.id)}><Ic d={P.x} /></button>
                    </figure>
                  ))}
                  {archivos.length < REGLAS.maxArchivos && (
                    <label className="lr-th add"><Ic d={P.mas} /><span>{archivos.length ? "Agregar" : "Agregar evidencia"}</span>
                      <input type="file" className="sr" accept="image/*,video/*" multiple onChange={(e) => { agregar(e.target.files); e.target.value = ""; }} />
                    </label>
                  )}
                </div>
              </>
            ),
          })}
          {Sec({
            k: "det", n: 5, t: "Detalle y contacto", sub: "Lo que viste y quién recibe al técnico.",
            children: (
              <>
                <div className="fr">
                  <span className="lbl" id="lrDesdeL">¿Desde cuándo pasa?</span>
                  <div className="seg" role="radiogroup" aria-labelledby="lrDesdeL">
                    {LP_DESDE.map(([k, n]) => <button key={k} type="button" role="radio" aria-checked={f.desde === k} onClick={() => set("desde", k)}>{n}</button>)}
                  </div>
                </div>
                <div className="fr">
                  <label htmlFor="lpDesc">¿Qué viste?</label>
                  <textarea className="input" id="lpDesc" maxLength={REGLAS.descMax} value={f.desc} onChange={(e) => set("desc", e.target.value)}
                    placeholder="Ej: desde las 11 la antena de la entrada suena cada vez que pasa alguien, aunque no lleve productos." />
                  <span className="cnt" id="lpDescC">{f.desc.length}/{REGLAS.descMax}</span>
                </div>
                <div className="g2">
                  <div className="fr">
                    <label htmlFor="lpNom">¿Quién recibe al técnico?</label>
                    <input className="input" id="lpNom" value={f.nombre} maxLength={REGLAS.nombreMax} autoComplete="name" onChange={(e) => set("nombre", e.target.value)} />
                  </div>
                  <div className="fr">
                    <label htmlFor="lpTel">Teléfono de contacto</label>
                    <div className={intento && !/^\d{9}$/.test(f.tel) ? "tel bad" : "tel"} id="lpTelW">
                      <span>+56</span>
                      <input id="lpTel" inputMode="numeric" maxLength={11} autoComplete="tel-national" value={f.tel.length === 9 ? telFmt(f.tel) : f.tel}
                        onChange={(e) => set("tel", e.target.value.replace(/\D/g, "").slice(0, 9))} />
                    </div>
                  </div>
                </div>
              </>
            ),
          })}
        </div>
        <aside className="lr-side">
          <div className="lr-sum" id="lrSum">
            <h3>Tu reporte</h3>
            <div className="lr-pg"><i style={{ width: `${(listos / 5) * 100}%` }} /></div>
            <p className="lr-pgt">{listos} de 5 secciones listas</p>
            <ol>
              {filas.map(([k, l, v], i) => (
                <li key={k} className={ok[k] ? "ok" : undefined}>
                  <button type="button" onClick={() => ir(k)}>
                    <span className="ck">{ok[k] ? <Ic d={P.check} /> : i + 1}</span>
                    <span><b>{l}</b><small>{v || "Falta completar"}</small></span>
                  </button>
                </li>
              ))}
            </ol>
            <button className="btn-pri lr-send" type="submit" disabled={enviando}><Ic d={P.enviar} />{enviando ? "Enviando…" : "Enviar reporte"}</button>
            <Link className="btn-out lr-cancel" href="/local">Cancelar</Link>
          </div>
        </aside>
      </form>
    </>
  );
}
