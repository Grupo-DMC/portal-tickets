"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";

type Item = { href: string; label: string; icon: IconName; match: (p: string) => boolean; badge?: "abiertos" | "vencidos"; soloUsuarios?: true };

const NAV: Item[] = [
  { href: "/admin", label: "Resumen", icon: "gauge", match: (p) => p === "/admin" },
  { href: "/admin/tickets", label: "Cola de tickets", icon: "ticket", match: (p) => p.startsWith("/admin/tickets"), badge: "abiertos" },
  { href: "/admin/usuarios", label: "Usuarios y permisos", icon: "user", match: (p) => p.startsWith("/admin/usuarios"), soloUsuarios: true },
  { href: "/admin/sistema", label: "Sistema", icon: "gear", match: (p) => p.startsWith("/admin/sistema") },
];

export function AdminSidebar({ nAbiertos, nVencidos, puedeUsuarios }: { nAbiertos: number; nVencidos: number; puedeUsuarios: boolean }) {
  const path = usePathname();
  return (
    <aside className="sticky top-0 flex h-screen w-[228px] flex-none flex-col gap-3.5 bg-side px-3 py-4 shadow-[inset_-1px_0_0_#ddd4bc] max-[900px]:hidden">
      <div className="flex items-center gap-2.5 px-1.5 pt-0.5 pb-2.5">
        <Image src="/dmc-logo.png" alt="Grupo DMC" width={96} height={24} priority style={{ width: "auto", height: 24 }} />
        <span className="border-l border-line-3 pl-[9px] text-[10px] leading-tight tracking-[.1em] text-accent uppercase">Admin<br />DMC</span>
      </div>

      <nav className="flex flex-col gap-0.5" aria-label="Administración">
        {NAV.filter((n) => !n.soloUsuarios || puedeUsuarios).map((n) => (
          <Link key={n.href} href={n.href} className="nav-item" aria-current={n.match(path) ? "page" : undefined}>
            <Icon name={n.icon} size={18} className="relative flex-none" />
            <span className="relative">{n.label}</span>
            {n.badge && <span className="relative ml-auto rounded-md bg-line-2 px-[7px] py-px text-[11px] text-ink-3">{nAbiertos}</span>}
          </Link>
        ))}
      </nav>

      <div className="mt-auto flex flex-col gap-2">
        <div className="rounded-lg bg-panel-2 px-[11px] py-2.5 shadow-[inset_0_0_0_1px_#ddd4bc]">
          <div className="mb-1.5 text-[10px] tracking-[.09em] text-mute-2 uppercase">Fuera de SLA</div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-[22px] font-medium" style={{ color: nVencidos ? "#a3312b" : undefined }}>{nVencidos}</span>
            <span className="text-xs text-mute">ticket(s) vencidos</span>
          </div>
        </div>
        <Link href="/dashboard" className="nav-item !text-mute"><Icon name="store" size={18} className="flex-none" />Ver portal de clientes</Link>
      </div>
    </aside>
  );
}
