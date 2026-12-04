"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { plural, telFmt } from "@/lib/dmc/formato";
import { PRIOS, type Prioridad, type TipoFalla } from "@/lib/dmc/catalogos";
import {
  IC_EQ, LP_DESDE, LP_TIPOS, LP_URG, NOMBRE_SECCION, REGLAS, SECCIONES, type SeccionReporte,
} from "@/lib/dmc/local";
import { MENSAJES, MENSAJE_NOMBRE, MENSAJE_TELEFONO } from "@/lib/dmc/reporte";
import { esVideo, revisarArchivos } from "@/lib/adjuntos/envio-navegador";
import { ACCEPT_ADJUNTOS, ACCEPT_FOTOS, ACCEPT_VIDEOS } from "@/lib/adjuntos/tipos";
import { AvanceEnvio } from "../solicitud/avance";
import { useEnvio } from "../solicitud/use-envio";
import { useToast } from "../toast";
import { Ic, P } from "./ic";

// "Reportar una falla" (lpReportar del prototipo): una página con 5 secciones, todas
// obligatorias. Sube las fotos y videos (directo a R2 con avance, o en el mismo envío),
// crea el reporte y muestra "¡Reporte enviado!" con el folio real (lpHecho).
//
// Como en el prototipo (LP.f), lo escrito se conserva al salir y volver a la página
// mientras no se recargue: solo se limpia al enviar o con "Reportar otra falla".

export type EquipoForm = { serie: string; tipo: string; ubic: string };
export type InicialForm = { serie?: string; tipos?: TipoFalla[]; urg?: Prioridad; desc?: string; anterior?: string };

type Archivo = { id: number; name: string; video: boolean; url: string; file: File; sinVista?: boolean };
type Hecho = { folio: string; nombre: string; tel: string };
type Campos = { eq: string | null; tipos: TipoFalla[]; urg: Prioridad | ""; desde: string; desc: string; nombre: string; tel: string };
type Borrador = { f: Campos; archivos: Archivo[] };

/** Borradores de esta pestaña, por cuenta y tienda. Se pierden al recargar. */
const borradores = new Map<string, Borrador>();
let ultimoId = 0;

const GRILLA_OPC = "lr-opt";

export function FormularioReporte({ sucursal, tienda, equipos, usuario, inicial, directa, borrador }: {
  sucursal: number;
  tienda: string;
  equipos: EquipoForm[];
  usuario: { nombre: string; tel: string };
  inicial?: InicialForm;
  /** El navegador sube los archivos directo al almacenamiento (R2). */
  directa: boolean;
  /** Clave del borrador: cuenta y tienda. */
  borrador: string;
}) {
  const toast = useToast();
  const { enviando, avance, enviar: mandar, cancelar } = useEnvio();
  const nueva = (): Campos => ({
    eq: inicial?.serie ?? null, tipos: inicial?.tipos ?? [], urg: inicial?.urg ?? "",
    desde: "hoy", desc: inicial?.desc ?? "", nombre: usuario.nombre, tel: usuario.tel.replace(/\D/g, "").slice(-9),
  });
  // "Volver a reportar" siempre parte del reporte anterior; si no, se retoma el borrador.
  const guardado = inicial ? undefined : borradores.get(borrador);
  const [f, setF] = useState<Campos>(() => guardado?.f ?? nueva());
  const [archivos, setArchivos] = useState<Archivo[]>(() => guardado?.archivos ?? []);
  const [intento, setIntento] = useState(false);
  const [hecho, setHecho] = useState<Hecho | null>(null);
  const [deServidor, setDeServidor] = useState<Partial<Record<SeccionReporte, string>>>({});
  const [revisando, setRevisando] = useState(false);
  const vivos = useRef(archivos);
  useEffect(() => { vivos.current = archivos; }, [archivos]);

  // Al salir de la página: el borrador queda (con sus vistas previas); si se envió, se libera.
  const enviado = useRef(false);
  useEffect(() => {
    if (inicial) return;
    if (!enviado.current) borradores.set(borrador, { f, archivos });
  }, [f, archivos, borrador, inicial]);
  useEffect(() => () => {
    if (inicial || enviado.current) vivos.current.forEach((a) => URL.revokeObjectURL(a.url));
  }, [inicial]);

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

  const set = <K extends keyof Campos>(k: K, v: Campos[K]) => { setF((x) => ({ ...x, [k]: v })); setDeServidor({}); };

  const agregar = async (entrada: HTMLInputElement) => {
    const lista = [...(entrada.files ?? [])];
    entrada.value = "";
    if (!lista.length) return;
    setRevisando(true);
    const r = await revisarArchivos(lista, archivos.length).finally(() => setRevisando(false));
    const nuevos = r.aceptados.map((x) => ({ id: ++ultimoId, name: x.name, video: esVideo(x), url: URL.createObjectURL(x), file: x }));
    if (r.grandes) toast(`${r.grandes} ${plural(r.grandes, "archivo pesa", "archivos pesan")} más de 50 MB y no se agregó`);
    else if (r.noValidos) toast(`${r.noValidos} ${plural(r.noValidos, "archivo no es", "archivos no son")} una foto o video válido. Solo JPG, PNG, WebP, HEIC, MP4 o MOV`);
    else if (r.sobran) toast(`Solo fotos o videos, hasta ${REGLAS.maxArchivos} archivos`);
    if (nuevos.length) { setArchivos((a) => [...a, ...nuevos]); setDeServidor({}); }
  };
  const quitar = (id: number) => setArchivos((a) => { const x = a.find((y) => y.id === id); if (x) URL.revokeObjectURL(x.url); return a.filter((y) => y.id !== id); });
  const sinVista = (id: number) => setArchivos((a) => a.map((y) => (y.id === id ? { ...y, sinVista: true } : y)));
  const ir = (k: SeccionReporte) => document.querySelector(`[data-sec="${k}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (enviando || revisando) return;
    setIntento(true);
    if (faltan.length) {
      ir(faltan[0]);
      toast(`Falta completar: ${faltan.map((k) => NOMBRE_SECCION[k]).join(", ")}`);
      return;
    }
    const r = await mandar({
      directa, ruta: "/api/local/reportes", sucursal, archivos: archivos.map((a) => a.file),
      campos: {
        equipo: f.eq ?? "", tipos: f.tipos, urgencia: f.urg, desde: f.desde, descripcion: f.desc.trim(),
        nombre: f.nombre.trim(), telefono: f.tel, ...(inicial?.anterior ? { anterior: inicial.anterior } : {}),
      },
    });
    if (!r) return;
    if (r.ok) {
      enviado.current = true;
      borradores.delete(borrador);
      setHecho({ folio: r.folio, nombre: f.nombre.trim(), tel: f.tel });
      window.scrollTo(0, 0);
      return;
    }
    if (r.errores) {
      setDeServidor(r.errores as Partial<Record<SeccionReporte, string>>);
      const k = SECCIONES.find((s) => r.errores?.[s]);
      if (k) ir(k);
    }
    toast(r.aviso);
  };

  const reiniciar = () => {
    archivos.forEach((a) => URL.revokeObjectURL(a.url));
    enviado.current = false;
    borradores.delete(borrador);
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

  // Una función (no un componente): así React no vuelve a montar la sección en cada
  // tecla y el foco del campo que se está escribiendo no se pierde.
  const seccion = (k: SeccionReporte, n: number, t: string, sub: string, children: ReactNode) => (
    <section className={`lr-sec${ok[k] ? " done" : ""}${err(k) ? " err" : ""}`} data-sec={k} aria-labelledby={`lrT-${k}`}>
      <header>
        <span className="lr-n">{n}</span>
        <div>
          <h2 id={`lrT-${k}`}>{t}</h2>
          <p>{sub}</p>
        </div>
      </header>
      {children}
      <div className="msg" id={`e-lr-${k}`} role={err(k) ? "alert" : undefined}>{err(k)}</div>
    </section>
  );
  const selector = (accept: string, extra: { capture?: "environment"; multiple?: boolean }) => (
    <input type="file" className="sr" accept={accept} disabled={enviando} {...extra} onChange={(e) => void agregar(e.currentTarget)} />
  );

  return (
    <>
      <Link href="/local" className="td-back"><Ic d={P.izq} />Inicio</Link>
      <h1 className="lp-h1" style={{ marginTop: 10 }}>Reportar una falla</h1>
      <p className="lp-sub">{tienda} · completa las 5 secciones. Todas son obligatorias.</p>
      <form className="lr" noValidate onSubmit={enviar} aria-busy={enviando}>
        <fieldset className="lr-main ad-fs" disabled={enviando}>
          {seccion("eq", 1, "¿Qué equipo falla?", 'Si no sabes cuál es, marca "No estoy seguro" y el técnico lo revisa.', (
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
          ))}
          {seccion("tipo", 2, "¿Qué está pasando?", "Puedes marcar más de una opción.", (
            <div className="lr-grid three">
              {LP_TIPOS.map(([k, n, d, ic]) => (
                <button key={k} type="button" className={GRILLA_OPC} aria-pressed={f.tipos.includes(k)} title={d}
                  onClick={() => set("tipos", f.tipos.includes(k) ? f.tipos.filter((x) => x !== k) : [...f.tipos, k])}>
                  <span className="ic"><Ic d={ic} /></span><b>{n}</b><span>{d}</span>
                </button>
              ))}
            </div>
          ))}
          {seccion("urg", 3, "¿Qué tan urgente es?", "Así DMC sabe qué atender primero.", (
            <div className="lr-urg">
              {LP_URG.map(([k, n, d]) => (
                <button key={k} type="button" className="lr-u" role="radio" aria-checked={f.urg === k} style={{ "--c": PRIOS[k].c } as React.CSSProperties} onClick={() => set("urg", k)}>
                  <i /><b>{n}</b><span>{d}</span><small>Prioridad {PRIOS[k].n.toLowerCase()}</small>
                </button>
              ))}
            </div>
          ))}
          {seccion("ev", 4, "Evidencia", `Sube al menos 1 foto o video (hasta ${REGLAS.maxArchivos}, máx. 50 MB cada uno).`, (
            <>
              <ul className="lr-tips">
                <li><Ic d={P.check} />Foto del equipo completo</li>
                <li><Ic d={P.check} />Foto de cerca de la falla o el daño</li>
                <li><Ic d={P.check} />Video de la alarma sonando, si aplica</li>
              </ul>
              <div className="lr-up">
                <label className="lr-btn"><Ic d={P.camara} />Tomar foto{selector(ACCEPT_FOTOS, { capture: "environment" })}</label>
                <label className="lr-btn"><Ic d={P.video} />Grabar video{selector(ACCEPT_VIDEOS, { capture: "environment" })}</label>
                <label className="lr-btn"><Ic d={P.subir} />Subir desde la galería{selector(ACCEPT_ADJUNTOS, { multiple: true })}</label>
              </div>
              <div className="lr-thumbs" id="lrThumbs">
                {archivos.map((x) => (
                  <figure className={x.sinVista ? "lr-th ad-sv" : "lr-th"} key={x.id}>
                    {x.sinVista ? <span className="pl"><Ic d={x.video ? P.video : P.file} /></span> : x.video ? (
                      <><video src={x.url} muted playsInline preload="metadata" onError={() => sinVista(x.id)} /><span className="pl"><Ic d={P.play} /></span></>
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={x.url} alt="" onError={() => sinVista(x.id)} />
                    )}
                    <figcaption>{x.name}</figcaption>
                    <button type="button" aria-label={`Quitar ${x.name}`} onClick={() => quitar(x.id)}><Ic d={P.x} /></button>
                  </figure>
                ))}
                {archivos.length < REGLAS.maxArchivos && (
                  <label className="lr-th add"><Ic d={P.mas} /><span>{revisando ? "Revisando…" : archivos.length ? "Agregar" : "Agregar evidencia"}</span>
                    {selector(ACCEPT_ADJUNTOS, { multiple: true })}
                  </label>
                )}
              </div>
            </>
          ))}
          {seccion("det", 5, "Detalle y contacto", "Lo que viste y quién recibe al técnico.", (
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
                    <input id="lpTel" inputMode="numeric" maxLength={11} autoComplete="tel-national" placeholder="9 1234 5678" value={f.tel.length === 9 ? telFmt(f.tel) : f.tel}
                      onChange={(e) => set("tel", e.target.value.replace(/\D/g, "").slice(0, 9))} />
                  </div>
                </div>
              </div>
            </>
          ))}
        </fieldset>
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
            {enviando && <AvanceEnvio avance={avance} onCancelar={cancelar} />}
            <button className="btn-pri lr-send" type="submit" disabled={enviando || revisando}><Ic d={P.enviar} />{enviando ? "Enviando…" : "Enviar reporte"}</button>
            <Link className="btn-out lr-cancel" href="/local" aria-disabled={enviando} onClick={(e) => { if (enviando) e.preventDefault(); }}>Cancelar</Link>
          </div>
        </aside>
      </form>
    </>
  );
}
