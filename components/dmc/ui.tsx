import Link from "next/link";
import type { ReactNode } from "react";
import { ESTADOS, PRIOS, iniciales, type ClaseSla, type Estado, type Prioridad } from "@/lib/dmc/catalogos";
import { MENSAJE_BASE_NO_RESPONDE } from "@/lib/db/errores";

// Piezas de presentación. Solo HTML y las clases del prototipo; sin estado.

export function PillEstado({ estado, texto }: { estado: Estado; texto?: string }) {
  return <span className={`pill st-${estado}`}>{texto ?? ESTADOS[estado]}</span>;
}

export function PuntoPrioridad({ prioridad }: { prioridad: Prioridad }) {
  return (
    <span className="prio">
      <i style={{ background: PRIOS[prioridad].c }} />
      {PRIOS[prioridad].n}
    </span>
  );
}

export function PillSla({ clase, children, title }: { clase: ClaseSla; children: ReactNode; title?: string }) {
  return <span className={`sla-p ${clase}`} title={title}>{children}</span>;
}

export function Avatar({ nombre, className = "" }: { nombre: string; className?: string }) {
  return <span className={`av ${className}`.trim()}>{iniciales(nombre)}</span>;
}

/** Campo de formulario: etiqueta, control y mensaje de error (`.fr`). */
export function Campo({ id, etiqueta, ayuda, error, children }: { id?: string; etiqueta: ReactNode; ayuda?: ReactNode; error?: string; children: ReactNode }) {
  return (
    <div className="fr">
      {id ? <label htmlFor={id}>{etiqueta}</label> : <span className="lbl">{etiqueta}</span>}
      {children}
      {ayuda && <span className="hint">{ayuda}</span>}
      <div className="msg">{error}</div>
    </div>
  );
}

/** Sección todavía sin construir, con el texto que usa el prototipo. */
export function SeccionPendiente({ titulo, volverA, volverTexto = "Volver al panel" }: { titulo: string; volverA: string; volverTexto?: string }) {
  return (
    <div className="empty-v">
      <h2>{titulo}</h2>
      <p>Esta sección se rediseña en un próximo paso.</p>
      <p>
        <Link href={volverA} className="lnk">{volverTexto}</Link>
      </p>
    </div>
  );
}

/** La base no responde: mensaje claro, sin datos técnicos (el detalle va al log del servidor). */
export function SinConexion() {
  return (
    <div className="empty-v">
      <h2>No pudimos conectar con el sistema</h2>
      <p>{MENSAJE_BASE_NO_RESPONDE}</p>
      <p>
        <a className="btn-pri" href="">Reintentar</a>
      </p>
    </div>
  );
}
