// Catálogos y reglas de negocio fijas del portal. Sin dependencias de servidor
// (los importan componentes de cliente). Los datos que cambian —tiendas, tickets,
// usuarios, estadísticas— salen del repositorio (lib/repo.ts), no de aquí.

export const SLA_HORAS = 48;

export const MODELOS = ["SD-8088", "SD-601", "SD-602", "RF4210 TX", "RF4210 RX"] as const;
export const ESTADOS = ["Nuevo", "Asignado", "En terreno", "En espera cliente", "Resuelto", "Cerrado"] as const;
export const PRIORIDADES = ["Baja", "Media", "Alta", "Crítica"] as const;

/** [tipo de falla, color]. Las cantidades salen de Estadisticas.tiposFalla. */
export const TIPOS_FALLA: readonly (readonly [string, string])[] = [
  ["Conectividad", "#6050c4"],
  ["Falsa alarma", "#4d86c0"],
  ["No detecta etiquetas", "#c27d1c"],
  ["Daño físico", "#d24e48"],
  ["Energía", "#35905f"],
  ["Sincronización TX/RX", "#8e83d6"],
  ["Otros", "#7f7968"],
];

export const SUBCATEGORIAS: Record<string, string[]> = {
  Conectividad: ["Sin señal Ethernet", "Sin señal WiFi", "Puerto 8810 bloqueado", "IP duplicada"],
  "Falsa alarma": ["Alarma sin mercadería", "Interferencia de equipos", "Etiqueta mal desactivada"],
  "No detecta etiquetas": ["Solo etiquetas duras", "Solo etiquetas blandas", "Alcance reducido"],
  "Daño físico": ["Carcasa suelta o rota", "Golpe de carro o vehículo", "Cableado expuesto"],
  Energía: ["No enciende", "Se reinicia solo", "Transformador dañado"],
  "Sincronización TX/RX": ["Pórtico desalineado", "Fuera de fase", "Cambio de ubicación"],
  Otros: ["Consulta técnica", "Capacitación", "Traslado de equipo"],
};
