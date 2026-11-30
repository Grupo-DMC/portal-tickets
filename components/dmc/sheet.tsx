"use client";

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

// Panel lateral del prototipo (`.sheet`). El contenido trae sus propios
// `.m-head`, `.m-body` y `.m-foot`; todo botón con `data-close` lo cierra.

const sinSuscripcion = () => () => {};
const ENFOCABLES = 'button:not([disabled]), [href], input:not(.sr), select, textarea, [tabindex]:not([tabindex="-1"])';

export function Sheet({ abierto, onCerrar, etiquetadoPor, id, className = "", children }: {
  abierto: boolean;
  onCerrar: () => void;
  /** id del título dentro del panel. */
  etiquetadoPor: string;
  id?: string;
  className?: string;
  children: ReactNode;
}) {
  const montado = useSyncExternalStore(sinSuscripcion, () => true, () => false);
  const ref = useRef<HTMLElement>(null);
  const cerrar = useRef(onCerrar);
  cerrar.current = onCerrar;

  useEffect(() => {
    if (!abierto) return;
    const antes = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    const foco = setTimeout(() => {
      const p = ref.current;
      (p?.querySelector<HTMLElement>(".m-body input, .m-body select") ?? p?.querySelector<HTMLElement>("[data-close]"))?.focus();
    }, 60);
    const tecla = (e: KeyboardEvent) => {
      if (e.key === "Escape") return cerrar.current();
      if (e.key !== "Tab" || !ref.current) return;
      const f = [...ref.current.querySelectorAll<HTMLElement>(ENFOCABLES)].filter((x) => x.offsetParent !== null);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    };
    document.addEventListener("keydown", tecla);
    return () => {
      clearTimeout(foco);
      document.removeEventListener("keydown", tecla);
      document.body.style.overflow = "";
      antes?.focus?.();
    };
  }, [abierto]);

  if (!montado) return null;
  return createPortal(
    <>
      <div className={abierto ? "ov on" : "ov"} onClick={onCerrar} />
      <aside
        ref={ref}
        id={id}
        className={`sheet ${className} ${abierto ? "on" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={etiquetadoPor}
        onClick={(e) => { if ((e.target as HTMLElement).closest("[data-close]")) onCerrar(); }}
      >
        {children}
      </aside>
    </>,
    document.body,
  );
}
