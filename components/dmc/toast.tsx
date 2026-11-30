"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";

const Contexto = createContext<(mensaje: string) => void>(() => {});

/** Aviso breve abajo al centro. */
export const useToast = () => useContext(Contexto);

export function ProveedorToast({ children }: { children: ReactNode }) {
  const [aviso, setAviso] = useState({ texto: "", visible: false });
  const reloj = useRef<ReturnType<typeof setTimeout>>(undefined);

  const mostrar = useCallback((texto: string) => {
    setAviso({ texto, visible: true });
    clearTimeout(reloj.current);
    reloj.current = setTimeout(() => setAviso((a) => ({ ...a, visible: false })), 2600);
  }, []);

  return (
    <Contexto.Provider value={mostrar}>
      {children}
      <div id="toast" className={aviso.visible ? "on" : undefined} role="status" aria-live="polite">{aviso.texto}</div>
    </Contexto.Provider>
  );
}
