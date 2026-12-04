"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { logoutAction } from "@/app/actions/auth";
import { iniciales } from "@/lib/dmc/catalogos";
import { Campana } from "./avisos/campana";
import { prepararSonido } from "./avisos/equipo";
import { PanelAvisos } from "./avisos/panel-avisos";
import { useAvisos } from "./avisos/usar-avisos";
import { Buscador } from "./buscador/buscador";
import { Icono, type NombreIcono } from "./iconos";
import { LogoDmc } from "./logo";

// Estructura del portal del cliente: menú lateral, barra superior (buscador) y, en celular,
// menú deslizable con la campanita arriba.

type Item = { href: string; n: string; icono: NombreIcono };

const NAV: { grupo: string; items: Item[] }[] = [
  {
    grupo: "Operación",
    items: [
      { href: "/portal", n: "Panel", icono: "panel" },
      { href: "/portal/tickets", n: "Tickets", icono: "tickets" },
      { href: "/portal/reportes", n: "Reportes", icono: "reportes" },
    ],
  },
  { grupo: "Mi empresa", items: [{ href: "/portal/tiendas", n: "Tiendas", icono: "tienda" }] },
];

const activo = (ruta: string, href: string) => (href === "/portal" ? ruta === href : ruta === href || ruta.startsWith(`${href}/`));

/** Las listas tienen su propio buscador: ahí «/» va a ese campo, como en el prototipo. */
const BUSCADOR_PROPIO: Record<string, string> = { "/portal/tickets": ".view .tl-q input", "/portal/tiendas": ".view .ti-q input" };

const CELULAR = "(max-width:900px)";
function useCelular() {
  return useSyncExternalStore(
    (avisar) => {
      const m = window.matchMedia(CELULAR);
      m.addEventListener("change", avisar);
      return () => m.removeEventListener("change", avisar);
    },
    () => window.matchMedia(CELULAR).matches,
    () => false,
  );
}

export type DatosShellCliente = {
  usuario: { nombre: string; detalle: string; /** Ruta de la foto de la cuenta, si tiene. */ foto?: string };
  empresa: { nombre: string; rut?: string; /** Ruta del logo de la empresa, si la base lo tiene. */ logo?: string };
  /** Tickets abiertos y número de tiendas que muestra el menú. */
  abiertos?: number;
  tiendas?: number;
};

export function ShellCliente({ usuario, empresa, abiertos, tiendas, children }: DatosShellCliente & { children: ReactNode }) {
  const ruta = usePathname();
  const celular = useCelular();
  const [menu, setMenu] = useState(false);
  const [panelAvisos, setPanelAvisos] = useState(false);
  const router = useRouter();
  const verTicket = useCallback((folio: string) => router.push(`/portal/tickets/${encodeURIComponent(folio)}`), [router]);
  const avisos = useAvisos(verTicket);
  const buscador = useRef<HTMLInputElement>(null);
  const hamburguesa = useRef<HTMLButtonElement>(null);
  const cerrarMenu = useRef<HTMLButtonElement>(null);
  const cerrarAvisos = useCallback(() => setPanelAvisos(false), []);

  // Con el botón «atrás» del navegador también se cierra el menú del celular.
  useEffect(() => setMenu(false), [ruta]);

  useEffect(() => {
    if (!menu) return;
    const foco = setTimeout(() => cerrarMenu.current?.focus(), 60);
    return () => clearTimeout(foco);
  }, [menu]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape" && menu) { setMenu(false); hamburguesa.current?.focus(); }
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey || menu || document.querySelector(".sheet.on")) return;
      const con = document.activeElement as HTMLElement | null;
      if (con && (/INPUT|TEXTAREA|SELECT/.test(con.tagName) || con.isContentEditable)) return;
      e.preventDefault();
      const propio = BUSCADOR_PROPIO[ruta];
      ((propio ? document.querySelector<HTMLInputElement>(propio) : null) ?? buscador.current)?.focus();
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [menu, ruta]);

  const campana = (
    <Campana
      vista={avisos.vista}
      onAbrir={() => {
        setMenu(false);
        setPanelAvisos(true);
        if (avisos.vista?.prefs.sonido) prepararSonido();
        avisos.alAbrir();
      }}
    />
  );

  return (
    <div className={menu ? "app nav-open" : "app"}>
      <aside className="side" id="side" aria-label="Menú principal">
        <div className="side-head">
          <Link href="/portal" className="side-logo" aria-label="Ir al panel" onClick={() => setMenu(false)}>
            <LogoDmc className="side-logo-svg" decorativo />
          </Link>
          <div id="bellSide">{!celular && campana}</div>
          <button ref={cerrarMenu} type="button" className="icon-btn side-x" aria-label="Cerrar menú" onClick={() => { setMenu(false); hamburguesa.current?.focus(); }}>
            <Icono nombre="cerrar" grosor={1.8} />
          </button>
        </div>
        <p className="side-sys">Sistema de tickets, Portal cliente</p>
        <div className="side-cli" title="Cliente">
          <span className="side-cli-av">
            {empresa.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={empresa.logo} alt="" style={{ width: "100%", height: "100%", objectFit: "contain", borderRadius: "inherit" }} />
            ) : (
              empresa.nombre[0]?.toUpperCase()
            )}
          </span>
          <span>
            <b>{empresa.nombre}</b>
            {empresa.rut && <small>RUT {empresa.rut}</small>}
          </span>
        </div>
        <nav className="side-nav" aria-label="Secciones">
          {NAV.map(({ grupo, items }) => (
            <Fragment key={grupo}>
              <p className="nav-g">{grupo}</p>
              {items.map((it) => {
                const on = activo(ruta, it.href);
                const cuenta = it.icono === "tickets" ? abiertos : it.icono === "tienda" ? tiendas : undefined;
                return (
                  <Link key={it.href} href={it.href} className={on ? "on" : undefined} aria-current={on ? "page" : undefined} onClick={() => setMenu(false)}>
                    <Icono nombre={it.icono} grosor={1.8} />
                    {it.n}
                    {!!cuenta && (
                      <span className={it.icono === "tickets" ? "cnt red" : "cnt"} title={it.icono === "tickets" ? "Tickets vigentes" : undefined}>{cuenta}</span>
                    )}
                  </Link>
                );
              })}
            </Fragment>
          ))}
        </nav>
        <div className="side-foot">
          <Link href="/portal/cuenta" className={activo(ruta, "/portal/cuenta") ? "me on" : "me"} onClick={() => setMenu(false)}>
            <span className={usuario.foto ? "av img" : "av"} style={usuario.foto ? { backgroundImage: `url(${usuario.foto})` } : undefined}>{iniciales(usuario.nombre)}</span>
            <span>
              <b>{usuario.nombre}</b>
              <small>{usuario.detalle}</small>
            </span>
          </Link>
          <form action={logoutAction} style={{ display: "contents" }}>
            <button className="icon-btn" aria-label="Cerrar sesión" title="Cerrar sesión">
              <Icono nombre="salir" grosor={1.8} />
            </button>
          </form>
        </div>
      </aside>
      <div className="scrim" onClick={() => setMenu(false)} />

      <div className="main">
        <header className="top">
          <button ref={hamburguesa} type="button" className="ibtn burger" aria-label="Abrir menú" aria-controls="side" aria-expanded={menu} onClick={() => setMenu(true)}>
            <Icono nombre="menu" grosor={1.8} />
          </button>
          <Buscador ref={buscador} />
          <div id="bellTop" style={{ marginLeft: "auto" }}>{celular && campana}</div>
        </header>
        <section className="view">{children}</section>
      </div>

      <PanelAvisos avisos={avisos} abierto={panelAvisos} onCerrar={cerrarAvisos} onVer={verTicket} />
    </div>
  );
}
