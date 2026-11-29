import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Icon } from "@/components/icons";
import { clienteActivo, porRegion, type TipoLocal } from "@/lib/clientes";
import { abierto } from "@/lib/format";
import { logoDe } from "@/lib/logo";
import { listarTickets, listarTiendas } from "@/lib/repo";

export const metadata: Metadata = { title: "Cliente" };

const FILTROS: { v: "" | TipoLocal; l: string }[] = [{ v: "", l: "Todos" }, { v: "Mall", l: "Malls" }, { v: "Outlet", l: "Outlets" }];

const Stat = ({ valor, etiqueta }: { valor: number; etiqueta: string }) => (
  <div className="flex min-w-[96px] flex-col gap-0.5">
    <span className="text-[28px] leading-none font-medium tabular-nums text-ink">{valor}</span>
    <span className="text-[11px] tracking-[.09em] text-mute-2 uppercase">{etiqueta}</span>
  </div>
);

const TipoTag = ({ tipo }: { tipo: TipoLocal }) => (
  <span className="tag" style={tipo === "Mall" ? { background: "#e5dffa", color: "#3b2f8c" } : { background: "#f1dcae", color: "#85570c" }}>{tipo}</span>
);

export default async function ClientePage({ searchParams }: { searchParams: Promise<{ tipo?: string }> }) {
  const { tipo } = await searchParams;
  const filtro: "" | TipoLocal = tipo === "Mall" || tipo === "Outlet" ? tipo : "";

  const c = clienteActivo();
  const logo = logoDe(c);
  const visibles = c.locales.filter((l) => !filtro || l.tipo === filtro);
  const grupos = porRegion(visibles);

  const nMall = c.locales.filter((l) => l.tipo === "Mall").length;
  const nOutlet = c.locales.length - nMall;
  const nRegiones = new Set(c.locales.map((l) => l.region)).size;

  const [tiendas, tickets] = await Promise.all([listarTiendas(), listarTickets()]);
  const abiertos = tickets.filter(abierto);
  const ficha = (nombre: string) => {
    const t = tiendas.find((x) => x.n === nombre);
    return { id: t?.id, ab: t ? abiertos.filter((x) => x.ti === t.id).length : 0, off: t ? t.eq.filter((e) => !e.on).length : 0 };
  };

  return (
    <>
      <div className="mb-4"><div className="kicker">Mi cliente</div><h3 className="page-title">Cliente</h3></div>

      <section className="panel relative overflow-hidden">
        <div aria-hidden className="pointer-events-none absolute -top-24 -right-16 size-[320px] rounded-full opacity-[.14] blur-[70px]" style={{ background: c.acento }} />
        <div className="relative flex flex-wrap items-center gap-x-8 gap-y-6 p-7 max-[700px]:p-5">
          <div className="grid size-[112px] flex-none place-items-center rounded-2xl bg-white p-3.5 shadow-[0_0_0_1px_#d3c9ad]">
            {logo
              ? <Image src={logo} alt={`Logo de ${c.nombre}`} width={84} height={84} unoptimized priority className="max-h-full w-auto object-contain" />
              : <span aria-label={`Logo de ${c.nombre}`} className="text-[26px] font-black tracking-[-.04em]" style={{ color: c.acento }}>{c.nombre}</span>}
          </div>

          <div className="min-w-[260px] flex-1">
            <h2 className="m-0 text-ink" style={{ fontSize: "clamp(48px, 6vw, 76px)", lineHeight: 0.95, fontWeight: 600, letterSpacing: "-0.035em" }}>{c.nombre}</h2>
            <p className="mt-2.5 mb-0 text-[14px] text-mute">{c.razon}</p>
          </div>

          <div className="flex flex-wrap gap-x-8 gap-y-4 border-l border-line-2 pl-8 max-[900px]:border-l-0 max-[900px]:pl-0">
            <Stat valor={c.locales.length} etiqueta="Tiendas" />
            <Stat valor={nRegiones} etiqueta="Regiones" />
            <Stat valor={nMall} etiqueta="Malls" />
            <Stat valor={nOutlet} etiqueta="Outlets" />
            <Stat valor={abiertos.length} etiqueta="Tickets abiertos" />
          </div>
        </div>
      </section>

      <div className="mt-6 mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h5 className="sec-title">Tiendas con DMC</h5>
          <span className="text-xs text-mute-2">{visibles.length} de {c.locales.length} tiendas · {grupos.length} {grupos.length === 1 ? "región" : "regiones"}</span>
        </div>
        <nav aria-label="Filtrar por tipo de local" className="flex gap-1">
          {FILTROS.map(({ v, l }) => (
            <Link key={l} href={v ? `/cliente?tipo=${v}` : "/cliente"} aria-current={filtro === v ? "true" : undefined}
              className={`rounded-md border px-2.5 py-1 text-xs ${filtro === v ? "border-accent text-accent-300" : "border-line-2 text-ink-3 hover:text-ink-2"}`}>{l}</Link>
          ))}
        </nav>
      </div>

      <div style={{ columnWidth: 340, columnGap: 12 }}>
        {grupos.map(([region, locales]) => (
          <section key={region} className="panel mb-3 inline-block w-full overflow-hidden break-inside-avoid">
            <header className="flex items-center justify-between gap-3 px-4 py-3">
              <h5 className="sec-title">{region}</h5>
              <span className="text-xs text-mute-2 tabular-nums">{locales.length} {locales.length === 1 ? "tienda" : "tiendas"}</span>
            </header>
            <ul className="m-0 list-none p-0">
              {locales.map((l) => {
                const { id, ab, off } = ficha(l.nombre);
                return (
                  <li key={l.nombre} className="border-t border-line">
                    <Link href={id ? `/tiendas/${id}` : "/tiendas"} className="flex items-center gap-3 px-4 py-2.5 text-inherit hover:bg-white/[.04]">
                      <Icon name="store" size={17} className="flex-none text-mute-2" />
                      <div className="min-w-0 flex-1">
                        <div className="text-[13.5px] leading-snug text-ink">{l.nombre}</div>
                        <div className="text-xs text-mute">
                          {l.comuna}
                          {ab > 0 && <span style={{ color: "#85570c" }}> · {ab} ticket{ab > 1 ? "s" : ""} abierto{ab > 1 ? "s" : ""}</span>}
                          {off > 0 && <span style={{ color: "#a3312b" }}> · {off} antena{off > 1 ? "s" : ""} sin señal</span>}
                        </div>
                      </div>
                      <TipoTag tipo={l.tipo} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}
