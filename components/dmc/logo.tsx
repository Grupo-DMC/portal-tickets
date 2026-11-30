import type { CSSProperties } from "react";

// Logo SVG del prototipo. Las familias van por variable CSS porque next/font
// publica las tipografías con un nombre propio, no como "Outfit" o "Figtree".
export function LogoDmc({ className, style, decorativo = false }: { className?: string; style?: CSSProperties; decorativo?: boolean }) {
  const titulo = { fontFamily: "var(--f-title)" };
  const texto = { fontFamily: "var(--f-text)" };
  return (
    <svg
      className={className}
      style={style}
      viewBox="0 0 132 48"
      {...(decorativo ? { "aria-hidden": true } : { role: "img", "aria-label": "Grupo DMC, Ideas Tecnológicas de Seguridad" })}
    >
      <rect x="0" y="5" width="11" height="31" fill="#6A1F7E" />
      <text transform="translate(7.6 34) rotate(-90)" style={texto} fontSize="6.6" fontWeight="700" letterSpacing=".6" fill="#fff">GRUPO</text>
      <text x="15" y="36" style={titulo} fontSize="42" fontWeight="300" letterSpacing="-1.5">
        <tspan fill="#B88AC9">d</tspan>
        <tspan fill="#6A1F7E">MC</tspan>
      </text>
      <text x="0" y="46" style={texto} fontSize="6.4" fontWeight="600" fill="#5F5766" textLength="104" lengthAdjust="spacingAndGlyphs">
        IDEAS TECNOLÓGICAS DE SEGURIDAD
      </text>
    </svg>
  );
}
