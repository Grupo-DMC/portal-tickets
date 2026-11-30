/* =====================================================================
   Portal Tickets DMC · 004 · datos del ticket que usa el prototipo
   PROPUESTA SIN APLICAR. Requiere 001. Idempotente.

     solucion            "Qué se hizo": lo escribe DMC al resolver (10 a 600) y
                         el cliente lo confirma. La app la borra al reabrir.
     desde               "¿Desde cuándo pasa?" del formulario de la tienda.
     ticket_anterior_id  "Volver a reportar". OPCIONAL: el prototipo solo deja
                         el folio anterior escrito en la descripción.
     ck_ticket_descripcion  baja el mínimo de 12 a 10, como el prototipo.

   No toca v_ticket: 001 la vuelve a crear en cada reconstrucción. Estas
   columnas se leen uniendo con tickets.ticket.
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

IF COL_LENGTH(N'tickets.ticket', N'solucion') IS NULL
    ALTER TABLE tickets.ticket ADD solucion nvarchar(600) NULL;
IF COL_LENGTH(N'tickets.ticket', N'desde') IS NULL
    ALTER TABLE tickets.ticket ADD desde varchar(6) NULL;
IF COL_LENGTH(N'tickets.ticket', N'ticket_anterior_id') IS NULL
    ALTER TABLE tickets.ticket ADD ticket_anterior_id bigint NULL;
GO

IF OBJECT_ID(N'tickets.ck_ticket_solucion', N'C') IS NULL
    ALTER TABLE tickets.ticket WITH CHECK ADD CONSTRAINT ck_ticket_solucion
        CHECK (solucion IS NULL OR LEN(LTRIM(RTRIM(solucion))) >= 10);
IF OBJECT_ID(N'tickets.ck_ticket_desde', N'C') IS NULL
    ALTER TABLE tickets.ticket WITH CHECK ADD CONSTRAINT ck_ticket_desde
        CHECK (desde IS NULL OR desde IN ('hoy', 'ayer', 'semana', 'antes'));
IF OBJECT_ID(N'tickets.ck_ticket_anterior', N'C') IS NULL
    ALTER TABLE tickets.ticket WITH CHECK ADD CONSTRAINT ck_ticket_anterior
        CHECK (ticket_anterior_id IS NULL OR ticket_anterior_id <> id);
-- Compuesta: el ticket anterior es de la MISMA sucursal.
IF OBJECT_ID(N'tickets.fk_ticket_anterior', N'F') IS NULL
    ALTER TABLE tickets.ticket WITH CHECK ADD CONSTRAINT fk_ticket_anterior
        FOREIGN KEY (ticket_anterior_id, sucursal_id) REFERENCES tickets.ticket (id, sucursal_id);
GO

-- Descripción: mínimo 10 caracteres.
IF EXISTS (SELECT 1 FROM sys.check_constraints
            WHERE object_id = OBJECT_ID(N'tickets.ck_ticket_descripcion') AND definition LIKE N'%(12)%')
    ALTER TABLE tickets.ticket DROP CONSTRAINT ck_ticket_descripcion;
IF OBJECT_ID(N'tickets.ck_ticket_descripcion', N'C') IS NULL
    ALTER TABLE tickets.ticket WITH CHECK ADD CONSTRAINT ck_ticket_descripcion
        CHECK (LEN(LTRIM(RTRIM(descripcion))) >= 10);
GO

IF NOT EXISTS (SELECT 1 FROM tickets.schema_version WHERE version = 4)
    INSERT INTO tickets.schema_version (version, descripcion)
    VALUES (4, N'Solución, desde cuándo, ticket anterior y descripción mínima de 10');
GO
