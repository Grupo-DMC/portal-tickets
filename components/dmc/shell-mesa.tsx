"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { logoutAction } from "@/app/actions/auth";
import { iniciales } from "@/lib/dmc/catalogos";
import { textoSinLeer } from "@/lib/dmc/mesa-soporte";
import { Icono, type NombreIcono } from "./iconos";
import { LogoDmc } from "./logo";

// Estructura de la mesa de ayuda DMC: menú lateral que en pantallas angostas pasa
// a barra superior (lo resuelve el CSS).

const NAV: { href: string; n: string; icono: NombreIcono }[] = [
  { href: "/mesa", n: "Bandeja", icono: "bandeja" },
  { href: "/mesa/tecnicos", n: "Técnicos", icono: "tecnicos" },
  { href: "/mesa/clientes", n: "Clientes", icono: "clientes" },
  { href: "/mesa/soporte", n: "Soporte", icono: "chat" },
];

export type DatosShellMesa = {
  /** Salen de la sesión. */
  usuario: { nombre: string; cargo: string };
  /** Contadores del menú; `sinAsignar` pinta en rojo el de la bandeja. */
  abiertos: number;
  sinAsignar: boolean;
  clientes: number;
  /** Mensajes de tiendas sin leer. */
  soporte: number;
};

export function ShellMesa({ usuario, abiertos, sinAsignar, clientes, soporte, children }: DatosShellMesa & { children: ReactNode }) {
  const ruta = usePathname();
  return (
    <div className="ad-shell">
      <aside className="ad-side" aria-label="Mesa de ayuda">
        <Link href="/mesa" className="ad-brand">
          <LogoDmc style={{ width: 92, height: "auto", display: "block" }} decorativo />
          <span>
            <b>Mesa de ayuda</b>
            <small>Sistema de tickets</small>
          </span>
        </Link>
        <nav className="ad-nav">
          {NAV.map((it) => {
            const on = it.href === "/mesa" ? ruta === "/mesa" : ruta.startsWith(it.href);
            return (
              <Link key={it.href} href={it.href} className={on ? "on" : undefined} aria-current={on ? "page" : undefined}>
                <Icono nombre={it.icono} grosor={1.8} />
                <span>{it.n}</span>
                {it.href === "/mesa" && <b className={sinAsignar ? "red" : undefined}>{abiertos}</b>}
                {it.href === "/mesa/clientes" && <b>{clientes}</b>}
                {it.href === "/mesa/soporte" && soporte > 0 && <b className="red" aria-label={textoSinLeer(soporte)}>{soporte}</b>}
              </Link>
            );
          })}
        </nav>
        <div className="ad-me">
          <span className="av">{iniciales(usuario.nombre)}</span>
          <span className="ad-me-t">
            <b title={usuario.nombre}>{usuario.nombre}</b>
            <small>{usuario.cargo}</small>
          </span>
          <form action={logoutAction}>
            <button className="icon-btn" aria-label="Cerrar sesión" title="Cerrar sesión"><Icono nombre="salir" grosor={1.8} /></button>
          </form>
        </div>
      </aside>
      <main className="ad-main">{children}</main>
    </div>
  );
}
