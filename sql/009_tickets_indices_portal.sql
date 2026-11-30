/* =====================================================================
   Portal Tickets DMC · 009 · índices y vista para Tickets, Tiendas y Reportes
   PROPUESTA SIN APLICAR. Requiere 001, 003 y 004. Idempotente.
   Solo crea índices y una vista en el esquema tickets: no cambia datos.

     ix_ticket_equipo_resuelto   "Equipos que vuelven a fallar": busca, por
                                 equipo, los tickets resueltos antes de uno nuevo.
     ix_ticket_evento_tipo       Fecha de "técnico en tienda" (tipo 'visita') y
                                 quién cerró (tipo 'cierre') sin recorrer todos
                                 los eventos de cada ticket.
     ix_ticket_anterior          Ticket anterior relacionado (sql/004).
     v_ticket_repetido           Tickets cuyo equipo tuvo otro ticket resuelto en
                                 los 30 días anteriores. Hoy el portal lo calcula
                                 en el servidor; la vista queda para cuando el
                                 volumen pida hacerlo en la base.
   ===================================================================== */

SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF N'ñ' <> NCHAR(241) OR N'í' <> NCHAR(237)
    THROW 50001, 'El archivo no se leyó como UTF-8: vuelve a correr con sqlcmd -f 65001.', 1;
IF OBJECT_ID(N'tickets.ticket', N'U') IS NULL OR COL_LENGTH(N'tickets.ticket', N'ticket_anterior_id') IS NULL
    THROW 50048, 'Falta tickets.ticket o la columna ticket_anterior_id: aplica antes 001 y 004.', 1;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'tickets.ticket') AND name = N'ix_ticket_equipo_resuelto')
    CREATE INDEX ix_ticket_equipo_resuelto ON tickets.ticket (equipo_id, resuelto_en)
        INCLUDE (creado_en, sucursal_id) WHERE activo = 1 AND equipo_id IS NOT NULL;
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'tickets.ticket_evento') AND name = N'ix_ticket_evento_tipo')
    CREATE INDEX ix_ticket_evento_tipo ON tickets.ticket_evento (ticket_id, tipo)
        INCLUDE (creado_en, usuario_cliente_id);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID(N'tickets.ticket') AND name = N'ix_ticket_anterior')
    CREATE INDEX ix_ticket_anterior ON tickets.ticket (ticket_anterior_id) WHERE ticket_anterior_id IS NOT NULL;
GO

CREATE OR ALTER VIEW tickets.v_ticket_repetido AS
SELECT t.id AS ticket_id, s.cliente_id, t.sucursal_id, t.equipo_id, t.creado_en
FROM tickets.ticket t
JOIN clientes.sucursal s ON s.id = t.sucursal_id
WHERE t.activo = 1
  AND t.equipo_id IS NOT NULL
  AND EXISTS (
      SELECT 1 FROM tickets.ticket u
       WHERE u.equipo_id = t.equipo_id AND u.id <> t.id AND u.activo = 1
         AND u.resuelto_en IS NOT NULL
         AND u.resuelto_en <= t.creado_en
         AND u.resuelto_en >= DATEADD(DAY, -30, t.creado_en));
GO

IF NOT EXISTS (SELECT 1 FROM tickets.schema_version WHERE version = 9)
    INSERT INTO tickets.schema_version (version, descripcion) VALUES (9, N'Índices y vista para Tickets, Tiendas y Reportes del portal');
GO
