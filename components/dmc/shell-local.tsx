"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, useTransition, type ReactNode } from "react";
import { elegirSucursalAction } from "@/app/actions/local";
import { iniciales } from "@/lib/dmc/catalogos";
import { Combo } from "./combo";
import { Icono, type NombreIcono } from "./iconos";
import { LogoDmc } from "./logo";
import { useToast } from "./toast";

// Estructura del portal de tienda: barra superior; en celular la navegación pasa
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
  /** Solo si la cuenta tiene más de una tienda: las suyas y la elegida. */
  tiendas?: { id: number; nombre: string }[];
  elegida?: number;
  /** La cuenta no tiene tiendas asignadas: no hay menú ni datos. */
  sinTienda?: boolean;
};

export function ShellLocal({ usuario, tienda, sinLeer, tiendas, elegida, sinTienda, children }: DatosShellLocal & { children: ReactNode }) {
  const ruta = usePathname();
  const router = useRouter();
  const toast = useToast();
  const [, transicion] = useTransition();
  const [valor, setValor] = useState(elegida);

  const cambiar = (id: number) => {
    setValor(id);
    transicion(async () => {
      const r = await elegirSucursalAction(id);
      if (!r.ok) { setValor(elegida); toast(r.aviso); return; }
      // Un reporte de la otra tienda no existe aquí: se vuelve a la lista.
      if (/^\/local\/reportes\/[^/]+/.test(ruta)) router.replace("/local/reportes");
      router.refresh();
    });
  };

  return (
    <div className="lp-root">
      {tiendas && tiendas.length > 1 && (
        <div className="lp-tiendas">
          <span><b>Tus tiendas</b> · elige cuál ver</span>
          <label className="sr" htmlFor="lpTiendaSel">Tienda</label>
          <Combo id="lpTiendaSel" etiqueta="Tienda" valor={valor === undefined ? "" : String(valor)} onCambiar={(v) => cambiar(Number(v))}
            opciones={tiendas.map((t) => ({ valor: String(t.id), texto: t.nombre }))} />
        </div>
      )}
      <header className="lp-top">
        <div className="lp-in">
          <Link href="/local" className="lp-brand">
            <LogoDmc style={{ width: 92, height: "auto", display: "block" }} decorativo />
            <span>
              <b>{tienda.nombre}</b>
              <small>Portal del local{tienda.cliente ? ` · ${tienda.cliente}` : ""}</small>
            </span>
          </Link>
          {!sinTienda && (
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
          )}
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
