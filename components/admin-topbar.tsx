"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { logoutAction } from "@/app/actions/auth";
import { Icon } from "./icons";

export function AdminTopbar({ user }: { user: { nombre: string; iniciales: string; rol: string } }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const down = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, []);

  return (
    <header ref={ref} className="sticky top-0 z-30 flex items-center gap-3 bg-bg/90 px-[22px] py-[11px] shadow-[inset_0_-1px_0_#e6dec9] backdrop-blur-[6px]">
      <form action="/admin/tickets" method="get" role="search" className="relative max-w-[420px] flex-1">
        <Icon name="search" size={15} className="absolute top-[11px] left-2.5 text-mute-2" />
        <input name="q" className="input !bg-panel pl-8" placeholder="Buscar ticket, tienda, serie o técnico…" aria-label="Buscar" maxLength={80} />
      </form>
      <div className="flex-1" />
      <div className="relative">
        <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
          className="flex cursor-pointer items-center gap-[9px] rounded-[9px] border border-line-2 bg-transparent py-1 pr-2 pl-1 text-inherit">
          <span className="grid size-7 flex-none place-items-center rounded-[7px] bg-accent-800 text-xs font-medium text-[#3b2f8c]">{user.iniciales}</span>
          <span className="text-left leading-tight">
            <span className="block text-[12.5px]">{user.nombre}</span>
            <span className="block text-[10.5px] text-mute-2">{user.rol}</span>
          </span>
          <Icon name="caret" size={13} className="text-mute" />
        </button>
        {open && (
          <div className="menu top-[46px] w-[230px]">
            <Link href="/dashboard" onClick={() => setOpen(false)} className="menu-item !text-ink">Ver portal de clientes</Link>
            <div className="mx-1 my-[5px] h-px bg-line-3" />
            <form action={logoutAction}><button className="menu-item !text-accent-300">Cerrar sesión</button></form>
          </div>
        )}
      </div>
    </header>
  );
}
