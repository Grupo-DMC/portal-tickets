"use client";

import { useRouter } from "next/navigation";
import { useTransition, type KeyboardEvent } from "react";
import { entrarVista } from "@/app/actions/vista";
import { FILTROS_MESA, aQueryMesa, type FilaCliente } from "@/lib/dmc/mesa";
import type { SucursalVista } from "@/lib/dmc/servidor/vista";
import { Combo } from "../combo";
import { Icono } from "../iconos";
import { useToast } from "../toast";

// Clientes: cómo va el servicio de cada uno. Al elegir uno se abre su bandeja.

const cero = <span className="ad-z">0</span>;
const alerta = (n: number) => (n ? <b className="ad-n red">{n}</b> : cero);

/** «Ver como cliente» / «Ver como tienda»: abre el portal de ese cliente o tienda en solo lectura. */
function VerComo({ id, nombre, tiendas }: { id: string; nombre: string; tiendas: SucursalVista[] }) {
  const toast = useToast();
  const [pendiente, transicion] = useTransition();
  const entrar = (sucursal: number | null) => transicion(async () => {
    const r = await entrarVista(Number(id), sucursal);
    if (r && !r.ok) toast(r.aviso);
  });
  return (
    // La fila entera abre la bandeja: los clics y teclas de aquí no deben llegar a ella.
    <td data-l="Ver como" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      <span className="ad-ver">
        <button type="button" className="btn-out sm" disabled={pendiente} onClick={() => entrar(null)} aria-label={`Ver el portal como ${nombre}`}>
          Ver como cliente
        </button>
        {tiendas.length > 0 && (
          <Combo
            className="input" valor="" placeholder="Ver como tienda…" deshabilitado={pendiente}
            etiqueta={`Ver el portal de una tienda de ${nombre}`}
            opciones={tiendas.map((t) => ({ valor: String(t.id), texto: t.nombre }))}
            onCambiar={(v) => { const s = Number(v); if (s > 0) entrar(s); }}
          />
        )}
      </span>
    </td>
  );
}

export function ClientesMesa({ filas, sucursales = {} }: { filas: FilaCliente[]; sucursales?: Record<string, SucursalVista[]> }) {
  const router = useRouter();
  const ver = (id: string) => router.push(`/mesa${aQueryMesa(FILTROS_MESA, { cli: id })}`);
  const tecla = (id: string) => (e: KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ver(id); }
  };
  return (
    <>
      <div className="ad-h">
        <div>
          <p className="ad-eye">Mesa de ayuda</p>
          <h1>Clientes</h1>
          <p className="ad-sub">Cómo va el servicio de cada cliente. Primero los que tienen tickets vencidos o sin técnico.</p>
        </div>
      </div>
      <section className="ad-card">
        {filas.length === 0 ? (
          <div className="lp-rp-empty"><span><Icono nombre="clientes" /></span><p>No hay clientes registrados.</p></div>
        ) : (
          <table className="ad-tbl ad-cl">
            <thead>
              <tr>
                <th>Cliente</th><th>Abiertos</th><th>Sin técnico</th><th>SLA vencido</th><th>Por confirmar</th>
                <th>Tickets, 30 días</th><th>A tiempo, 30 días</th><th>Ver como</th><th><span className="sr">Ver</span></th>
              </tr>
            </thead>
            <tbody>
              {filas.map((c) => (
                <tr key={c.id} className="ad-r" tabIndex={0} aria-label={`Ver tickets de ${c.nombre}`} onClick={() => ver(c.id)} onKeyDown={tecla(c.id)}>
                  <td className="ad-c-cl"><span className="ad-cl-av">{c.iniciales}</span><span><b>{c.nombre}</b><span>{c.sub}</span></span></td>
                  <td data-l="Abiertos"><b className="ad-n">{c.abiertos}</b></td>
                  <td data-l="Sin técnico">{alerta(c.sinTecnico)}</td>
                  <td data-l="SLA vencido">{alerta(c.vencidos)}</td>
                  <td data-l="Por confirmar">{c.porConfirmar || cero}</td>
                  <td data-l="Tickets, 30 días">{c.mes}</td>
                  <td data-l="A tiempo, 30 días"><b className={c.sla.cls ? `c-${c.sla.cls}` : undefined}>{c.sla.txt}</b><span>{c.promedio}</span></td>
                  <VerComo id={c.id} nombre={c.nombre} tiendas={sucursales[c.id] ?? []} />
                  <td className="ad-c-go"><Icono nombre="derecha" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </>
  );
}
