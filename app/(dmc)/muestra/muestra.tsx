"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Chips, Menu, Pestanas, Segmentado } from "@/components/dmc/controles";
import { Icono } from "@/components/dmc/iconos";
import { LogoDmc } from "@/components/dmc/logo";
import { Sheet } from "@/components/dmc/sheet";
import { useToast } from "@/components/dmc/toast";
import { Avatar, Campo, PillEstado, PillSla, PuntoPrioridad } from "@/components/dmc/ui";
import { ESTADOS, PRIOS, TIPOS, type Estado, type Prioridad, type TipoFalla } from "@/lib/dmc/catalogos";

// Muestrario del sistema visual. Los datos son de ejemplo, escritos a mano para
// comparar con el prototipo; no salen de ninguna fuente.

const COLORES = ["purple", "purple-hover", "purple-deep", "lilac", "lilac-soft", "lilac-line", "paper", "canvas", "ink", "muted", "line", "track", "grey",
  "amber", "amber-soft", "amber-bar", "red", "red-soft", "green", "green-soft", "blue", "blue-soft"];

const estados = Object.keys(ESTADOS) as Estado[];
const prioridades = Object.keys(PRIOS) as Prioridad[];

function Bloque({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="card" style={{ marginBottom: 16 }}>
      <div className="card-h"><h3>{titulo}</h3></div>
      <div style={{ padding: "14px 18px 18px", display: "grid", gap: 14 }}>{children}</div>
    </section>
  );
}

const Fila = ({ children }: { children: ReactNode }) => <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>{children}</div>;

export function Muestra() {
  const toast = useToast();
  const [panel, setPanel] = useState(false);
  const [prio, setPrio] = useState<Prioridad>("media");
  const [tipos, setTipos] = useState<TipoFalla[]>(["conect", "falsa"]);
  const [filtros, setFiltros] = useState<TipoFalla[]>(["nodet"]);
  const [tab, setTab] = useState<"todos" | "vigentes" | "sla">("todos");
  const [modo, setModo] = useState<"cli" | "int">("cli");

  return (
    <main className="view">
      <div className="ph">
        <div>
          <p className="eyebrow">Página interna</p>
          <h1>Muestra de componentes</h1>
          <p className="ph-meta">
            <Link href="/portal" className="lnk">Portal del cliente</Link>
            <Link href="/local" className="lnk">Portal del local</Link>
            <Link href="/mesa" className="lnk">Mesa de ayuda</Link>
          </p>
        </div>
        <LogoDmc style={{ width: 132, height: "auto" }} />
      </div>

      <Bloque titulo="Colores">
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(130px,1fr))", gap: 10 }}>
          {COLORES.map((c) => (
            <div key={c} className="file">
              <i style={{ width: 22, height: 22, borderRadius: 6, background: `var(--${c})`, border: "1px solid var(--line)", flex: "none" }} />
              <span>--{c}</span>
            </div>
          ))}
        </div>
      </Bloque>

      <Bloque titulo="Tipografías">
        <h1 className="tl-h1">Tickets (Outfit 34)</h1>
        <div className="ph"><h1>Estado del servicio EAS</h1></div>
        <p className="eyebrow">Panel de operación · Todas las tiendas</p>
        <p style={{ margin: 0 }}>Texto en Figtree 14: La antena no reporta al sistema de monitoreo desde la mañana.</p>
        <p className="tl-sub">Cómo está funcionando el servicio EAS en tus tiendas.</p>
      </Bloque>

      <Bloque titulo="Botones">
        <Fila>
          <button type="button" className="btn-pri"><Icono nombre="mas" />Nueva solicitud</button>
          <button type="button" className="btn-out"><Icono nombre="descargar" />Exportar</button>
          <button type="button" className="btn-danger">Eliminar</button>
          <button type="button" className="btn-pri sm">Guardar</button>
          <button type="button" className="btn-out sm">Cancelar</button>
          <button type="button" className="ibtn" aria-label="Cerrar"><Icono nombre="cerrar" /></button>
          <button type="button" className="icon-btn" aria-label="Notificaciones"><Icono nombre="campana" grosor={1.8} /></button>
          <button type="button" className="lnk">Ver todos los tickets <Icono nombre="flecha" /></button>
          <button type="button" className="chip-x">Tipo: Energía <Icono nombre="cerrar" /></button>
          <Menu boton={<><Icono nombre="descargar" />Exportar<Icono nombre="abajo" className="chev" /></>}>
            {(cerrar) => (
              <>
                <div className="menu-h">Exporta lo que ves en la lista</div>
                <button type="button" className="menu-i" onClick={cerrar}><Icono nombre="archivo" grosor={1.8} />Excel (.csv)</button>
                <button type="button" className="menu-i" onClick={cerrar}><Icono nombre="archivo" grosor={1.8} />PDF</button>
              </>
            )}
          </Menu>
        </Fila>
      </Bloque>

      <Bloque titulo="Formularios">
        <div className="g2">
          <Campo id="m-nom" etiqueta="Nombre"><input className="input" id="m-nom" placeholder="Quién recibe al técnico" /></Campo>
          <Campo id="m-tel" etiqueta="Teléfono" error="El teléfono debe tener 9 dígitos.">
            <div className="tel bad"><span>+56</span><input id="m-tel" inputMode="numeric" placeholder="9 1234 5678" /></div>
          </Campo>
        </div>
        <Campo id="m-sel" etiqueta="Zona">
          <select className="input" id="m-sel"><option>Todas las zonas</option><option>Santiago Oriente</option></select>
        </Campo>
        <Campo id="m-desc" etiqueta="Descripción">
          <textarea className="input" id="m-desc" placeholder="Qué ves, desde cuándo y en qué acceso de la tienda" />
        </Campo>
        <label className="drop"><Icono nombre="camara" grosor={1.8} />Adjuntar archivos<input type="file" className="sr" /></label>
        <div className="files">
          <div className="file"><Icono nombre="archivo" /><span>foto-antena.jpg</span><small>1.2 MB</small><button type="button" aria-label="Quitar"><Icono nombre="cerrar" /></button></div>
        </div>
        <label className="sw-row">
          <span><b>Ocultar datos de prueba</b><small>Registros como &quot;ZZ Sucursal prueba&quot; que llegaron a producción.</small></span>
          <span className="switch"><input type="checkbox" defaultChecked /><i /></span>
        </label>
      </Bloque>

      <Bloque titulo="Segmentados, chips y pestañas">
        <Segmentado etiqueta="Prioridad" valor={prio} onCambiar={setPrio} opciones={prioridades.map((k) => ({ k, n: PRIOS[k].n, color: PRIOS[k].c }))} />
        <span className="fr" style={{ margin: 0 }}><span className="hint">{PRIOS[prio].h}</span></span>
        <Chips tipos etiqueta="Tipo de falla" valores={tipos} onCambiar={setTipos} opciones={TIPOS.map((t) => ({ k: t.k, n: t.n, color: t.c }))} />
        <Chips id="fTipo" etiqueta="Filtro por tipo" valores={filtros} onCambiar={setFiltros} opciones={TIPOS.slice(0, 4).map((t) => ({ k: t.k, n: t.n, color: t.c }))} />
        <Pestanas etiqueta="Filtrar tickets" valor={tab} onCambiar={setTab}
          opciones={[{ k: "todos", n: "Todos" }, { k: "vigentes", n: "Vigentes", cuenta: 9 }, { k: "sla", n: "SLA vencido", cuenta: 2, alerta: true }]} />
        <Segmentado className="ad-modo" etiqueta="Tipo de mensaje" valor={modo} onCambiar={setModo} opciones={[{ k: "cli", n: "Al cliente" }, { k: "int", n: "Nota interna" }]} />
      </Bloque>

      <Bloque titulo="Estados, prioridad y SLA">
        <Fila>
          {estados.map((e) => <PillEstado key={e} estado={e} />)}
          <PillEstado estado="resuelto" texto="Por confirmar" />
        </Fila>
        <Fila>
          {prioridades.map((p) => <PuntoPrioridad key={p} prioridad={p} />)}
          <span className="flag test">Prueba</span>
          <span className="flag red">Vencido</span>
        </Fila>
        <Fila>
          <PillSla clase="ok">30h restantes</PillSla>
          <PillSla clase="warn">8h restantes</PillSla>
          <PillSla clase="bad">Vencido hace 14h</PillSla>
          <PillSla clase="done">Cumplido</PillSla>
          <PillSla clase="miss">No cumplido</PillSla>
        </Fila>
        <Fila>
          <span className="lp-st ok">Funcionando</span>
          <span className="lp-st warn">Falla reportada</span>
          <span className="lp-st vis">Técnico revisando</span>
          <span className="ti-est ok">Operativa</span>
          <span className="ti-est bad">Ticket vencido</span>
          <span className="ti-est warn">Ticket abierto</span>
          <span className="ti-est rep">Falla repetida</span>
          <span className="ti-est old">Sin mantención</span>
        </Fila>
        <div className="sla-box ok"><Icono nombre="check" /><div><b>En plazo</b>Quedan 30h de SLA.</div></div>
        <div className="sla-box bad"><Icono nombre="alerta" /><div><b>SLA vencido</b>Venció hace 14h.</div></div>
      </Bloque>

      <div className="tk-kpis">
        <button type="button" className="tk-k on"><span className="tk-k-l">Tickets vigentes</span><span className="tk-k-v">9</span><span className="tk-k-s">abiertos</span><span className="tk-d down">▲ 3 <em>vs. hace un mes (6)</em></span></button>
        <button type="button" className="tk-k"><span className="tk-k-l">Con técnico asignado</span><span className="tk-k-v">8</span><span className="tk-k-s">de 9 vigentes</span><span className="tk-d warn">1 espera técnico</span></button>
        <button type="button" className="tk-k"><span className="tk-k-l">Resueltos este mes</span><span className="tk-k-v">14</span><span className="tk-k-s">noviembre 2026</span><span className="tk-d up">▲ 2 <em>vs. oct (12)</em></span></button>
        <div className="tk-k alert"><span className="tk-k-l">Más antiguo abierto</span><span className="tk-k-v">2d 14h</span><span className="tk-k-s">TKT-2026-0151</span><span className="tk-d down">SLA vencido hace 14h</span></div>
      </div>

      <article className="card tk-last" style={{ marginBottom: 16 }}>
        <div className="card-h"><h3>Últimos tickets</h3><span className="sub">Tabla del panel</span></div>
        <table className="tk-tbl">
          <thead><tr><th>N° ticket</th><th>Estado</th><th>Prioridad</th><th>Tienda</th><th>Tipo de falla</th><th>Antigüedad</th><th>Técnico</th></tr></thead>
          <tbody>
            <tr tabIndex={0}>
              <td className="c-id"><span className="tk-id">TKT-2026-0158</span><span className="tk-sm">25-11-2026 · 07:45</span></td>
              <td className="c-st"><PillEstado estado="ingresado" /></td>
              <td className="c-pr"><PuntoPrioridad prioridad="alta" /></td>
              <td className="c-ti">Núcleo Puente</td>
              <td className="c-tf"><span className="tk-tf"><i style={{ background: "#6a4ce2" }} />Conectividad</span></td>
              <td className="c-ag"><span className="tk-age">1h</span></td>
              <td className="c-te"><span className="tk-tec none">Sin asignar</span></td>
              <td className="c-me"><PuntoPrioridad prioridad="alta" /><span className="tk-age">1h</span><span className="tk-tec none">Sin asignar</span></td>
            </tr>
            <tr tabIndex={0}>
              <td className="c-id"><span className="tk-id">TKT-2026-0151</span><span className="tk-sm">22-11-2026 · 18:45</span></td>
              <td className="c-st"><PillEstado estado="en_visita" /></td>
              <td className="c-pr"><PuntoPrioridad prioridad="critica" /></td>
              <td className="c-ti">Mall Plaza Vespucio</td>
              <td className="c-tf"><span className="tk-tf"><i style={{ background: "#f47230" }} />No detecta etiquetas</span></td>
              <td className="c-ag"><span className="tk-age sla">2d 14h · SLA vencido</span></td>
              <td className="c-te"><span className="tk-tec"><Avatar nombre="Iván Reyes" />Iván Reyes</span></td>
              <td className="c-me"><PuntoPrioridad prioridad="critica" /><span className="tk-age sla">2d 14h · SLA vencido</span><span className="tk-tec"><Avatar nombre="Iván Reyes" />Iván Reyes</span></td>
            </tr>
          </tbody>
        </table>
      </article>

      <Bloque titulo="Paneles laterales y avisos">
        <Fila>
          <button type="button" className="btn-pri" onClick={() => setPanel(true)}>Abrir panel lateral</button>
          <button type="button" className="btn-out" onClick={() => toast("Preferencias guardadas")}>Mostrar aviso</button>
        </Fila>
      </Bloque>

      <Bloque titulo="Estados vacíos">
        <div className="tk-empty">No hay tickets con este filtro.</div>
        <div className="tl-empty"><b>Ningún ticket coincide</b>Prueba con otra búsqueda.</div>
        <div className="lp-rp-empty"><span><Icono nombre="check" /></span><p>No hay reportes esperando tu confirmación.</p></div>
      </Bloque>

      <Sheet abierto={panel} onCerrar={() => setPanel(false)} etiquetadoPor="mShT">
        <div className="m-head">
          <div><h2 id="mShT">Nueva solicitud</h2><p>Cuéntanos qué pasa y un técnico de DMC lo toma.</p></div>
          <button type="button" className="ibtn" data-close aria-label="Cerrar"><Icono nombre="cerrar" /></button>
        </div>
        <div className="m-body">
          <div className="sec">
            <h3 className="sec-h"><b>1</b>Dónde<small>Zona y mall ayudan a encontrar la tienda</small></h3>
            <Campo id="m-sh-t" etiqueta="Tienda"><select className="input" id="m-sh-t"><option>Elige una tienda</option></select></Campo>
          </div>
          <dl className="dl">
            <div><dt>Equipo</dt><dd>SD-8088 · Acceso mall</dd></div>
            <div><dt>Técnico DMC</dt><dd>Iván Reyes</dd></div>
          </dl>
        </div>
        <div className="m-foot">
          <button type="button" className="btn-out" data-close>Cancelar</button>
          <button type="button" className="btn-pri" onClick={() => { setPanel(false); toast("Solicitud ingresada"); }}>Enviar solicitud</button>
        </div>
      </Sheet>
    </main>
  );
}
