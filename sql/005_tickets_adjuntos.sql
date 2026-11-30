/* =====================================================================
   Portal Tickets DMC · 005 · adjuntos como los pide el prototipo
   PROPUESTA SIN APLICAR. Requiere 001. Idempotente.

   El prototipo acepta fotos y videos de hasta 50 MB; hoy la base solo admite
   JPG, PNG y MP4 de 25 MB (un iPhone graba MOV y HEIC). La lista es cerrada a
   propósito: no entra image/svg+xml, que puede llevar código.

   Si prefieres dejar la base como está y limitar en pantalla, no apliques
   este archivo. El archivo en sí necesita almacenamiento aparte: aquí solo va
   el registro.
   ===================================================================== */

SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF N'ñ' <> NCHAR(241) OR N'í' <> NCHAR(237)
    THROW 50001, 'El archivo no se leyó como UTF-8: vuelve a correr con sqlcmd -f 65001.', 1;
IF OBJECT_ID(N'tickets.ticket_adjunto', N'U') IS NULL
    THROW 50042, 'No existe tickets.ticket_adjunto: aplica antes 001.', 1;
GO

BEGIN TRANSACTION;

IF EXISTS (SELECT 1 FROM sys.check_constraints
            WHERE object_id = OBJECT_ID(N'tickets.ck_ticket_adjunto_mime') AND definition NOT LIKE N'%video/quicktime%')
    ALTER TABLE tickets.ticket_adjunto DROP CONSTRAINT ck_ticket_adjunto_mime;
IF OBJECT_ID(N'tickets.ck_ticket_adjunto_mime', N'C') IS NULL
    ALTER TABLE tickets.ticket_adjunto WITH CHECK ADD CONSTRAINT ck_ticket_adjunto_mime
        CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif',
                        'video/mp4', 'video/quicktime', 'video/webm', 'video/3gpp'));

IF EXISTS (SELECT 1 FROM sys.check_constraints
            WHERE object_id = OBJECT_ID(N'tickets.ck_ticket_adjunto_bytes') AND definition LIKE N'%26214400%')
    ALTER TABLE tickets.ticket_adjunto DROP CONSTRAINT ck_ticket_adjunto_bytes;
IF OBJECT_ID(N'tickets.ck_ticket_adjunto_bytes', N'C') IS NULL
    ALTER TABLE tickets.ticket_adjunto WITH CHECK ADD CONSTRAINT ck_ticket_adjunto_bytes
        CHECK (bytes BETWEEN 1 AND 52428800);

COMMIT TRANSACTION;
GO

IF NOT EXISTS (SELECT 1 FROM tickets.schema_version WHERE version = 5)
    INSERT INTO tickets.schema_version (version, descripcion) VALUES (5, N'Adjuntos: más formatos y hasta 50 MB');
GO
