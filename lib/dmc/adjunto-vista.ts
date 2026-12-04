// Lo que una pantalla necesita para mostrar un adjunto. El archivo se pide a
// GET /api/adjuntos/{id}, que comprueba quién lo mira. Sin dependencias de servidor.

export interface AdjuntoVista {
  /** tickets.ticket_adjunto.id */
  id: number;
  nombre: string;
  mime: string;
}
