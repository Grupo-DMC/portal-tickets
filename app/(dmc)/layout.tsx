import type { Metadata } from "next";
import { Figtree, Outfit } from "next/font/google";
import { ProveedorToast } from "@/components/dmc/toast";

// Layout raíz propio del Sistema de Tickets: no carga app/globals.css.
// El orden de los CSS es el de la cascada del prototipo; no lo cambies.
import "./estilos/01-base.css";
import "./estilos/02-estructura.css";
import "./estilos/03-panel.css";
import "./estilos/04-notificaciones.css";
import "./estilos/05-superposiciones.css";
import "./estilos/06-tickets.css";
import "./estilos/07-reportes.css";
import "./estilos/08-tiendas.css";
import "./estilos/09-cuenta.css";
import "./estilos/10-local.css";
import "./estilos/11-mesa.css";
import "./estilos/12-formulario-local.css";
import "./estilos/13-responsivo.css";
import "./estilos/14-correcciones.css";
import "./estilos/15-mesa.css";
import "./estilos/16-cuenta.css";
import "./estilos/17-adjuntos.css";
import "./estilos/18-avisos.css";
import "./estilos/19-combo.css";
import "./estilos/20-calendario.css";
import "./estilos/21-vista.css";

const outfit = Outfit({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-outfit", display: "swap" });
const figtree = Figtree({ subsets: ["latin"], weight: ["400", "500", "600", "700"], variable: "--font-figtree", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Tickets DMC", template: "%s · Tickets DMC" },
  robots: { index: false, follow: false },
};

export default function LayoutDmc({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es" className={`${outfit.variable} ${figtree.variable}`}>
      <body suppressHydrationWarning>
        <ProveedorToast>{children}</ProveedorToast>
      </body>
    </html>
  );
}
