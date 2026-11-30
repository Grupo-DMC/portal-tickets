"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { iniciales } from "@/lib/dmc/catalogos";
import { Icono, type NombreIcono } from "./iconos";
import { LogoDmc } from "./logo";

// Estructura del portal del local: barra superior; en celular la navegación pasa
// abajo (lo resuelve el CSS).

/** `clave` es el valor de data-lpnav: el CSS destaca "local-reportar" con él. */
const NAV: { href: string; clave: string; n: string; icono: NombreIcono }[] = [
  { href: "/local", clave: "local", n: "Inicio", icono: "inicio" },
  { href: "/local/reportar", clave: "local-reportar", n: "Reportar", icono: "mas" },
  { href: "/local/reportes", clave: "local-tickets", n: "Mis reportes", icono: "misReportes" },
  { href: "/local/soporte", clave: "local-soporte", n: "Soporte", icono: "chat" },
];

export type DatosShellLocal = {
  usuario: { nombre: string };
  tienda: { nombre: string; cliente: string };
  /** Mensajes de soporte sin leer. */
  sinLeer?: number;
};

export function ShellLocal({ usuario, tienda, sinLeer, children }: DatosShellLocal & { children: ReactNode }) {
  const ruta = usePathname();
  return (
    <div className="lp-root">
      <header className="lp-top">
        <div className="lp-in">
          <Link href="/local" className="lp-brand">
            <LogoDmc style={{ width: 92, height: "auto", display: "block" }} decorativo />
            <span>
              <b>{tienda.nombre}</b>
              <small>Portal del local · {tienda.cliente}</small>
            </span>
          </Link>
          <nav className="lp-nav" aria-label="Portal del local">
            {NAV.map((it) => {
              const on = it.href === "/local" ? ruta === it.href : ruta === it.href || ruta.startsWith(`${it.href}/`);
              return (
                <Link key={it.href} href={it.href} data-lpnav={it.clave} className={on ? "on" : undefined} aria-current={on ? "page" : undefined}>
                  <Icono nombre={it.icono} grosor={1.8} />
                  <span>{it.n}</span>
                  {it.clave === "local-soporte" && !!sinLeer && <b className="lp-dot">{sinLeer}</b>}
                </Link>
              );
            })}
          </nav>
          <div className="lp-me">
            <span>
              <b>{usuario.nombre}</b>
              <small>Encargado de tienda</small>
            </span>
            <span className="av">{iniciales(usuario.nombre)}</span>
          </div>
        </div>
      </header>
      <main className="lp-main">{children}</main>
    </div>
  );
}
