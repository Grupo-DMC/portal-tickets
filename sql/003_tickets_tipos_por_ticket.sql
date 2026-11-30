/* =====================================================================
   Portal Tickets DMC · 003 · varias fallas por ticket
   PROPUESTA SIN APLICAR. Requiere 001 y 002. Idempotente.

   tickets.ticket.tipo_falla_codigo sigue siendo la falla PRINCIPAL (la que usan
   gráficos, vistas y reportes). tickets.ticket_tipo guarda TODAS las marcadas,
   incluida la principal con orden = 1. La app inserta ambas en la misma
   transacción.
   ===================================================================== */

SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF N'ñ' <> NCHAR(241) OR N'í' <> NCHAR(237)
    THROW 50001, 'El archivo no se leyó como UTF-8: vuelve a correr con sqlcmd -f 65001.', 1;
IF OBJECT_ID(N'tickets.ticket', N'U') IS NULL
    THROW 50040, 'No existe tickets.ticket: aplica antes 001.', 1;
GO

IF OBJECT_ID(N'tickets.ticket_tipo', N'U') IS NULL
BEGIN
    CREATE TABLE tickets.ticket_tipo (
        ticket_id          bigint       NOT NULL,
        tipo_falla_codigo  varchar(30)  NOT NULL,
        orden              tinyint      NOT NULL,          -- 1 = principal
        CONSTRAINT pk_ticket_tipo        PRIMARY KEY (ticket_id, tipo_falla_codigo),
        CONSTRAINT uq_ticket_tipo_orden  UNIQUE (ticket_id, orden),
        CONSTRAINT ck_ticket_tipo_orden  CHECK (orden BETWEEN 1 AND 7),
        CONSTRAINT fk_ticket_tipo_ticket FOREIGN KEY (ticket_id) REFERENCES tickets.ticket (id),
        CONSTRAINT fk_ticket_tipo_falla  FOREIGN KEY (tipo_falla_codigo) REFERENCES tickets.catalogo_tipo_falla (codigo)
    );
    CREATE INDEX ix_ticket_tipo_falla ON tickets.ticket_tipo (tipo_falla_codigo);
END;
GO

-- La fila con orden 1 es la falla principal del ticket, y solo ella.
CREATE OR ALTER TRIGGER tickets.tg_ticket_tipo_principal ON tickets.ticket_tipo AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1 FROM inserted i
          JOIN tickets.ticket t ON t.id = i.ticket_id
         WHERE (i.orden =  1 AND i.tipo_falla_codigo <> t.tipo_falla_codigo)
            OR (i.orden <> 1 AND i.tipo_falla_codigo =  t.tipo_falla_codigo))
        THROW 50041, 'La falla con orden 1 debe ser la principal del ticket.', 1;
END;
GO

-- Tickets que ya existen: su única falla pasa a ser la principal.
INSERT INTO tickets.ticket_tipo (ticket_id, tipo_falla_codigo, orden)
SELECT t.id, t.tipo_falla_codigo, 1
  FROM tickets.ticket t
 WHERE NOT EXISTS (SELECT 1 FROM tickets.ticket_tipo x WHERE x.ticket_id = t.id);
GO

IF USER_ID(N'dmc_app_portal') IS NOT NULL
    GRANT INSERT ON tickets.ticket_tipo TO dmc_app_portal;      -- SELECT ya viene del esquema (002)
GO

IF NOT EXISTS (SELECT 1 FROM tickets.schema_version WHERE version = 3)
    INSERT INTO tickets.schema_version (version, descripcion) VALUES (3, N'Varias fallas por ticket');
GO
