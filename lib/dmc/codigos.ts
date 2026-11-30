// Traducción entre los códigos de la base (catálogos de `tickets`) y las claves
// del Sistema de Tickets (lib/dmc/catalogos.ts). Los textos y colores en pantalla
// salen del prototipo, no de los catálogos de la base.

import type { Estado, Prioridad, TipoFalla } from "./catalogos";

export const ESTADO_A_BD = {
  ingresado: "NUEVO",
  asignado: "ASIGNADO",
  en_visita: "EN_TERRENO",
  resuelto: "RESUELTO",
  cerrado: "CERRADO",
} as const satisfies Record<Estado, string>;

export const PRIORIDAD_A_BD = {
  baja: "BAJA",
  media: "MEDIA",
  alta: "ALTA",
  critica: "CRITICA",
} as const satisfies Record<Prioridad, string>;

export const TIPO_A_BD = {
  conect: "CONECTIVIDAD",
  falsa: "FALSA_ALARMA",
  nodet: "NO_DETECTA",
  dano: "DANO_FISICO",
  energ: "ENERGIA",
  sync: "SINCRONIZACION",
  otro: "OTROS",
} as const satisfies Record<TipoFalla, string>;

function invertir<K extends string>(mapa: Record<K, string>): (codigo: string) => K {
  const inverso = new Map(Object.entries(mapa).map(([k, v]) => [v as string, k as K]));
  return (codigo) => {
    const clave = inverso.get(codigo);
    if (!clave) throw new Error(`Código desconocido en la base: "${codigo}".`);
    return clave;
  };
}

const estadoConocido = invertir<Estado>(ESTADO_A_BD);

/**
 * La base tiene además EN_ESPERA_CLIENTE, que el prototipo no usa: se muestra
 * como "Asignado" (sigue abierto y con técnico).
 */
export const estadoDeBd = (codigo: string): Estado => (codigo === "EN_ESPERA_CLIENTE" ? "asignado" : estadoConocido(codigo));
export const prioridadDeBd = invertir<Prioridad>(PRIORIDAD_A_BD);
export const tipoDeBd = invertir<TipoFalla>(TIPO_A_BD);
