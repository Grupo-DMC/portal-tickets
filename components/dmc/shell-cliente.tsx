"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Fragment, useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { logoutAction } from "@/app/actions/auth";
import { iniciales } from "@/lib/dmc/catalogos";
import { Icono, type NombreIcono } from "./iconos";
import { LogoDmc } from "./logo";
import { Sheet } from "./sheet";

// Estructura del portal del cliente: menú lateral, barra superior y, en celular,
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
  usuario: { nombre: string; detalle: string };
  empresa: { nombre: string; rut?: string; /** Ruta del logo de la empresa, si la base lo tiene. */ logo?: string };
  /** Tickets abiertos y número de tiendas que muestra el menú. */
  abiertos?: number;
  tiendas?: number;
};

export function ShellCliente({ usuario, empresa, abiertos, tiendas, children }: DatosShellCliente & { children: ReactNode }) {
  const ruta = usePathname();
  const celular = useCelular();
  const [menu, setMenu] = useState(false);
  const [avisos, setAvisos] = useState(false);
  const buscador = useRef<HTMLInputElement>(null);
  const hamburguesa = useRef<HTMLButtonElement>(null);
  const cerrarAvisos = useCallback(() => setAvisos(false), []);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape" && menu) { setMenu(false); hamburguesa.current?.focus(); }
      if (e.key === "/" && !avisos && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName ?? "")) {
        e.preventDefault();
        buscador.current?.focus();
      }
    };
    document.addEventListener("keydown", tecla);
    return () => document.removeEventListener("keydown", tecla);
  }, [menu, avisos]);

  const campana = (
    <div className="dd">
      <button type="button" className="icon-btn" aria-label="Notificaciones" id="ntBtn" onClick={() => { setMenu(false); setAvisos(true); }}>
        <Icono nombre="campana" grosor={1.8} />
      </button>
    </div>
  );

  return (
    <div className={menu ? "app nav-open" : "app"}>
      <aside className="side" aria-label="Menú principal">
        <div className="side-head">
          <Link href="/portal" className="side-logo" aria-label="Ir al panel" onClick={() => setMenu(false)}>
            <LogoDmc className="side-logo-svg" decorativo />
          </Link>
          <div id="bellSide">{!celular && campana}</div>
          <button type="button" className="icon-btn side-x" aria-label="Cerrar menú" onClick={() => { setMenu(false); hamburguesa.current?.focus(); }}>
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
            <span className="av">{iniciales(usuario.nombre)}</span>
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
          <button ref={hamburguesa} type="button" className="ibtn burger" aria-label="Abrir menú" aria-expanded={menu} onClick={() => setMenu(true)}>
            <Icono nombre="menu" grosor={1.8} />
          </button>
          <div className="srch-wrap">
            <label className="srch">
              <Icono nombre="buscar" />
              <span className="sr">Buscar</span>
              <input ref={buscador} type="search" autoComplete="off" placeholder="Buscar ticket, tienda, serie o técnico" />
              <kbd>/</kbd>
            </label>
          </div>
          <div id="bellTop" style={{ marginLeft: "auto" }}>{celular && campana}</div>
        </header>
        <section className="view">{children}</section>
      </div>

      <Sheet abierto={avisos} onCerrar={cerrarAvisos} id="shNtf" etiquetadoPor="ntT">
        <div className="m-head">
          <div className="nt-h">
            <div style={{ flex: 1, minWidth: 0 }}>
              <h2 id="ntT">Notificaciones</h2>
              <p>Estás al día</p>
            </div>
            <div className="nt-hb">
              <button type="button" className="ibtn" data-close aria-label="Cerrar">
                <Icono nombre="cerrar" />
              </button>
            </div>
          </div>
        </div>
        <div className="m-body nt-body">
          <div className="nt-empty">
            <b>Sin notificaciones</b>Aquí aparece lo que pasa con tus tickets.
          </div>
        </div>
      </Sheet>
    </div>
  );
}
