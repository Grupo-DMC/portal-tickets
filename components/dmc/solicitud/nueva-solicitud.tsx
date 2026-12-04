"use client";

import { useRouter } from "next/navigation";
import { useCallback, useState, type FormEvent } from "react";
import { esVideo, revisarArchivos } from "@/lib/adjuntos/envio-navegador";
import { ACCEPT_ADJUNTOS } from "@/lib/adjuntos/tipos";
import { PRIOS, TIPOS, type Prioridad, type TipoFalla } from "@/lib/dmc/catalogos";
import { plural, telFmt } from "@/lib/dmc/formato";
import { REGLAS } from "@/lib/dmc/local";
import { MENSAJES_SOLICITUD, type CampoSolicitud } from "@/lib/dmc/reporte";
import { Combo } from "../combo";
import { Chips, Segmentado } from "../controles";
import { Icono } from "../iconos";
import { Sheet } from "../sheet";
import { useToast } from "../toast";
import { AvanceEnvio } from "./avance";
import { useEnvio } from "./use-envio";

// «Nueva solicitud» del portal del cliente (panel lateral #shNew del prototipo):
// dónde (zona → mall → tienda), qué pasa (fallas, prioridad, descripción), contacto en
// tienda y fotos o video opcionales. La crea /api/local/reportes/solicitud.

export type TiendaSolicitud = { id: string; nombre: string; mall: string | null; zona: string };
export type DatosSolicitud = {
  /** Tiendas activas del alcance de la cuenta. */
  tiendas: TiendaSolicitud[];
  /** Subida directa al almacenamiento (R2). */
  directa: boolean;
  /** La cuenta puede ingresar solicitudes (tickets.crear). */
  puede: boolean;
};
export type InicialSolicitud = { tienda?: string; tipos?: TipoFalla[]; prio?: Prioridad; desc?: string; anterior?: string };

const CALLE = "__calle";
const porNombre = (a: { nombre: string }, b: { nombre: string }) => a.nombre.localeCompare(b.nombre, "es");
const IDS: Record<CampoSolicitud, string> = { tienda: "nsTienda", tipo: "nsTipo", prio: "nsPrio", desc: "nsDesc", nom: "nsNom", tel: "nsTel", files: "nsFiles" };

/** Abre y cierra el panel. Cada apertura empieza un formulario nuevo (nsReset). */
export function useNuevaSolicitud() {
  const [estado, setEstado] = useState<{ abierto: boolean; n: number; inicial?: InicialSolicitud }>({ abierto: false, n: 0 });
  const abrir = useCallback((inicial?: InicialSolicitud) => setEstado((e) => ({ abierto: true, n: e.n + 1, inicial })), []);
  const cerrar = useCallback(() => setEstado((e) => ({ ...e, abierto: false })), []);
  return { estado, abrir, cerrar };
}

export function NuevaSolicitud({ datos, estado, onCerrar }: {
  datos: DatosSolicitud;
  estado: { abierto: boolean; n: number; inicial?: InicialSolicitud };
  onCerrar: () => void;
}) {
  const [enviando, setEnviando] = useState(false);
  // Mientras se envía no se cierra (Escape, el fondo o "Cancelar"): primero se cancela el envío.
  const cerrar = () => { if (!enviando) onCerrar(); };
  return (
    <Sheet abierto={estado.abierto} onCerrar={cerrar} id="shNew" etiquetadoPor="shNewT">
      <div className="m-head">
        <div><h2 id="shNewT">Nueva solicitud</h2><p>Cuéntanos qué pasa y un técnico de DMC lo toma.</p></div>
        <button type="button" className="ibtn" data-close aria-label="Cerrar" disabled={enviando}><Icono nombre="cerrar" grosor={2} /></button>
      </div>
      {estado.n > 0 && <Formulario key={estado.n} datos={datos} inicial={estado.inicial} onListo={onCerrar} onEnviando={setEnviando} />}
    </Sheet>
  );
}

function Formulario({ datos, inicial, onListo, onEnviando }: {
  datos: DatosSolicitud;
  inicial?: InicialSolicitud;
  onListo: () => void;
  onEnviando: (v: boolean) => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const { enviando, avance, enviar: mandar, cancelar } = useEnvio();
  const { tiendas } = datos;
  const previa = tiendas.find((t) => t.id === inicial?.tienda);
  const [zona, setZona] = useState(previa?.zona ?? "");
  const [mall, setMall] = useState(previa ? previa.mall || CALLE : "");
  const [tienda, setTienda] = useState(previa?.id ?? "");
  const [tipos, setTipos] = useState<TipoFalla[]>(inicial?.tipos ?? []);
  const [prio, setPrio] = useState<Prioridad>(inicial?.prio ?? "media");
  const [desc, setDesc] = useState(inicial?.desc ?? "");
  const [nom, setNom] = useState("");
  const [tel, setTel] = useState("");
  const [archivos, setArchivos] = useState<File[]>([]);
  const [errores, setErrores] = useState<Partial<Record<CampoSolicitud, string>>>({});
  const err = (k: CampoSolicitud, v = "") => setErrores((e) => ({ ...e, [k]: v }));

  // Zona → mall → tienda, como nsLoc.
  const zonas = [...new Set(tiendas.map((t) => t.zona).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  const enZona = tiendas.filter((t) => !zona || t.zona === zona);
  const malls = [...new Set(enZona.filter((t) => t.mall).map((t) => t.mall!))].sort((a, b) => a.localeCompare(b, "es"));
  const calle = enZona.some((t) => !t.mall);
  const mallV = (mall === CALLE && calle) || malls.includes(mall) ? mall : "";
  const lista = enZona.filter((t) => !mallV || (mallV === CALLE ? !t.mall : t.mall === mallV)).sort(porNombre);
  const tiendaV = lista.some((t) => t.id === tienda) ? tienda : "";

  const elegirMall = (m: string) => {
    setMall(m);
    const l = enZona.filter((t) => !m || (m === CALLE ? !t.mall : t.mall === m));
    // Un mall con una sola tienda la elige solo.
    const sola = m && l.length === 1 ? l[0].id : "";
    setTienda(sola);
    if (sola) err("tienda");
  };
  const elegirTienda = (id: string) => {
    const t = tiendas.find((x) => x.id === id);
    setTienda(id);
    if (t) { setZona(t.zona); setMall(t.mall || CALLE); err("tienda"); }
  };

  const agregar = async (entrada: HTMLInputElement) => {
    const l = [...(entrada.files ?? [])];
    entrada.value = "";
    if (!l.length) return;
    const r = await revisarArchivos(l, archivos.length);
    if (r.grandes) toast(`${r.grandes} ${plural(r.grandes, "archivo supera", "archivos superan")} los 50 MB y no se adjuntó`);
    else if (r.noValidos) toast(`${r.noValidos} ${plural(r.noValidos, "archivo no es", "archivos no son")} una foto o video válido`);
    else if (r.sobran) toast(`Hasta ${REGLAS.maxArchivos} archivos por solicitud`);
    if (r.aceptados.length) { setArchivos((a) => [...a, ...r.aceptados]); err("files"); }
  };

  const enviar = async (e: FormEvent) => {
    e.preventDefault();
    if (enviando) return;
    const telD = tel.replace(/\D/g, "");
    const nuevos: Partial<Record<CampoSolicitud, string>> = {
      tienda: tiendaV ? "" : MENSAJES_SOLICITUD.tienda,
      tipo: tipos.length ? "" : MENSAJES_SOLICITUD.tipo,
      desc: desc.trim().length >= REGLAS.descMin ? "" : MENSAJES_SOLICITUD.desc,
      nom: nom.trim().length >= REGLAS.nombreMin ? "" : MENSAJES_SOLICITUD.nom,
      tel: /^\d{9}$/.test(telD) ? "" : MENSAJES_SOLICITUD.tel,
    };
    setErrores(nuevos);
    const primero = (Object.keys(IDS) as CampoSolicitud[]).find((k) => nuevos[k]);
    if (primero) return enfocar(primero);
    onEnviando(true);
    const r = await mandar({
      directa: datos.directa, ruta: "/api/local/reportes/solicitud", sucursal: Number(tiendaV), archivos,
      campos: { tipos, urgencia: prio, descripcion: desc.trim(), nombre: nom.trim(), telefono: telD, ...(inicial?.anterior ? { anterior: inicial.anterior } : {}) },
    }).finally(() => onEnviando(false));
    if (!r) return;
    if (r.ok) {
      toast(`Solicitud ${r.folio} ingresada. Te avisaremos cuando tenga técnico.`);
      onListo();
      router.refresh();
      return;
    }
    if (r.errores) {
      setErrores(r.errores as Partial<Record<CampoSolicitud, string>>);
      const k = (Object.keys(IDS) as CampoSolicitud[]).find((x) => r.errores?.[x]);
      if (k) enfocar(k);
    }
    toast(r.aviso);
  };
  const enfocar = (k: CampoSolicitud) => {
    const el = document.getElementById(IDS[k]);
    (el?.matches("input,select,textarea") ? el : el?.querySelector<HTMLElement>("button"))?.focus();
  };
  const msg = (k: CampoSolicitud) => <div className="msg" id={`e-${IDS[k]}`} role={errores[k] ? "alert" : undefined}>{errores[k]}</div>;
  const invalido = (k: CampoSolicitud) => ({ "aria-invalid": !!errores[k], "aria-describedby": `e-${IDS[k]}` });

  return (
    <>
      <form className="m-body" id="nsForm" noValidate onSubmit={enviar} aria-busy={enviando}>
        <fieldset className="ad-fs" disabled={enviando}>
          <div className="sec">
            <h3 className="sec-h"><b>1</b>Dónde<small>Zona y mall ayudan a encontrar la tienda</small></h3>
            <div className="g2">
              <div className="fr"><label htmlFor="nsZona">Zona</label>
                <Combo className="input" id="nsZona" etiqueta="Zona" valor={zona} onCambiar={(z) => { setZona(z); setMall(""); setTienda(""); }}
                  opciones={[{ valor: "", texto: "Todas las zonas" }, ...zonas.map((z) => ({ valor: z, texto: z }))]} /></div>
              <div className="fr"><label htmlFor="nsMall">Mall</label>
                <Combo className="input" id="nsMall" etiqueta="Mall" valor={mallV} onCambiar={elegirMall}
                  opciones={[
                    { valor: "", texto: "Todos los malls" },
                    ...malls.map((m) => ({ valor: m, texto: m })),
                    ...(calle ? [{ valor: CALLE, texto: "Tiendas de calle" }] : []),
                  ]} /></div>
            </div>
            <div className="fr"><label htmlFor="nsTienda">Tienda</label>
              <Combo className="input" id="nsTienda" etiqueta="Tienda" valor={tiendaV} onCambiar={elegirTienda}
                invalido={!!errores.tienda} describedBy={invalido("tienda")["aria-describedby"]}
                opciones={[
                  { valor: "", texto: lista.length ? `Elige una tienda (${lista.length})` : "No hay tiendas con ese filtro" },
                  ...lista.map((t) => ({ valor: t.id, texto: t.nombre })),
                ]} />{msg("tienda")}</div>
          </div>
          <div className="sec">
            <h3 className="sec-h"><b>2</b>Qué pasa</h3>
            <div className="fr"><span className="lbl" id="nsTipoL">Tipo de falla <span className="hint" style={{ fontWeight: 400 }}>· puedes marcar varios, el primero queda como principal</span></span>
              <Chips id="nsTipo" tipos etiqueta="Tipo de falla" opciones={TIPOS.map((t) => ({ k: t.k, n: t.n, color: t.c }))} valores={tipos}
                onCambiar={(v) => { setTipos(v); if (v.length) err("tipo"); }} />
              {msg("tipo")}</div>
            <div className="fr"><span className="lbl" id="nsPrioL">Prioridad</span>
              <Segmentado etiqueta="Prioridad" valor={prio} onCambiar={setPrio}
                opciones={(Object.keys(PRIOS) as Prioridad[]).map((k) => ({ k, n: PRIOS[k].n, color: PRIOS[k].c }))} />
              <span className="hint" id="nsPrioH">{PRIOS[prio].h}</span></div>
            <div className="fr"><label htmlFor="nsDesc">Descripción</label>
              <textarea className="input" id="nsDesc" maxLength={REGLAS.descMax} placeholder="Qué ves, desde cuándo y en qué acceso de la tienda" value={desc}
                onChange={(e) => { setDesc(e.target.value); if (e.target.value.trim().length >= REGLAS.descMin) err("desc"); }} {...invalido("desc")} />
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>{msg("desc")}<span className="cnt" id="nsDescC">{desc.length}/{REGLAS.descMax}</span></div></div>
          </div>
          <div className="sec">
            <h3 className="sec-h"><b>3</b>Contacto en tienda</h3>
            <div className="g2">
              <div className="fr"><label htmlFor="nsNom">Nombre</label>
                <input className="input" id="nsNom" autoComplete="name" maxLength={REGLAS.nombreMax} value={nom}
                  onChange={(e) => { setNom(e.target.value); err("nom"); }} {...invalido("nom")} />{msg("nom")}</div>
              <div className="fr"><label htmlFor="nsTel">Teléfono</label>
                <div className={errores.tel ? "tel bad" : "tel"} id="nsTelW"><span>+56</span>
                  <input id="nsTel" inputMode="numeric" maxLength={11} placeholder="9 1234 5678" autoComplete="tel-national" value={tel} {...invalido("tel")}
                    onChange={(e) => { const d = e.target.value.replace(/\D/g, "").slice(0, 9); setTel(d.length === 9 ? telFmt(d) : d); if (d.length === 9) err("tel"); }} />
                </div>{msg("tel")}</div>
            </div>
          </div>
          <div className="sec">
            <h3 className="sec-h"><b>4</b>Fotos o video<small>Opcional</small></h3>
            {archivos.length < REGLAS.maxArchivos && (
              <label className="drop"><Icono nombre="camara" grosor={1.8} />Adjuntar archivos
                <input type="file" id="nsFiles" accept={ACCEPT_ADJUNTOS} multiple className="sr" onChange={(e) => void agregar(e.currentTarget)} />
              </label>
            )}
            <div className="files" id="nsFileList">
              {archivos.map((f, i) => (
                <div className="file" key={`${f.name}${f.size}${f.lastModified}${i}`}>
                  <Icono nombre={esVideo(f) ? "camara" : "archivo"} /><span>{f.name}</span><small>{(f.size / 1048576).toFixed(1)} MB</small>
                  <button type="button" aria-label={`Quitar ${f.name}`} onClick={() => setArchivos((a) => a.filter((_, j) => j !== i))}><Icono nombre="cerrar" /></button>
                </div>
              ))}
            </div>
            {msg("files")}
          </div>
        </fieldset>
      </form>
      <div className="m-foot">
        {enviando && <AvanceEnvio avance={avance} onCancelar={cancelar} />}
        <button className="btn-out" data-close type="button" disabled={enviando}>Cancelar</button>
        <button className="btn-pri" type="submit" form="nsForm" id="nsSend" disabled={enviando}>{enviando ? "Enviando…" : "Enviar solicitud"}</button>
      </div>
    </>
  );
}
