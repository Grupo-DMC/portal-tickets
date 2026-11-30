"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { iniciales } from "@/lib/dmc/catalogos";
import { Icono, type NombreIcono } from "./iconos";
import { LogoDmc } from "./logo";

// Estructura de la mesa de ayuda DMC: menú lateral que en pantallas angostas pasa
// a barra superior (lo resuelve el CSS).

const NAV: { href: string; n: string; icono: NombreIcono }[] = [
  { href: "/mesa", n: "Bandeja", icono: "bandeja" },
  { href: "/mesa/tecnicos", n: "Técnicos", icono: "tecnicos" },
  { href: "/mesa/clientes", n: "Clientes", icono: "clientes" },
];

export type DatosShellMesa = {
  usuario: { nombre: string };
  /** Contadores del menú; `sinAsignar` pinta en rojo el de la bandeja. */
  abiertos?: number;
  sinAsignar?: boolean;
  clientes?: number;
};

export function ShellMesa({ usuario, abiertos, sinAsignar, clientes, children }: DatosShellMesa & { children: ReactNode }) {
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
            const on = it.href === "/mesa" ? ruta === "/mesa" || ruta.startsWith("/mesa/tickets") : ruta.startsWith(it.href);
            return (
              <Link key={it.href} href={it.href} className={on ? "on" : undefined} aria-current={on ? "page" : undefined}>
                <Icono nombre={it.icono} grosor={1.8} />
                <span>{it.n}</span>
                {it.href === "/mesa" && abiertos !== undefined && <b className={sinAsignar ? "red" : undefined}>{abiertos}</b>}
                {it.href === "/mesa/clientes" && clientes !== undefined && <b>{clientes}</b>}
              </Link>
            );
          })}
        </nav>
        <div className="ad-me">
          <span className="av">{iniciales(usuario.nombre)}</span>
          <span>
            <b>{usuario.nombre}</b>
            <small>Coordinación DMC</small>
          </span>
        </div>
      </aside>
      <main className="ad-main">{children}</main>
    </div>
  );
}
