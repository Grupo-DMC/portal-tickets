/* =====================================================================
   Portal Tickets DMC · 007 · chat de soporte de la tienda
   PROPUESTA SIN APLICAR. Requiere extras.sql, 001 y 002. Idempotente.

   Una conversación por sucursal, entre sus encargados y la mesa de ayuda DMC.
   `leido_en` lo marca el lado que NO escribió el mensaje.

   Las FK hacia clientes y seguridad.usuario se borran cuando reconstruir.ps1
   recarga esas tablas: este archivo las vuelve a crear, así que hay que sumarlo
   a su lista de scripts (paso 8b).
   ===================================================================== */

SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF N'ñ' <> NCHAR(241) OR N'í' <> NCHAR(237)
    THROW 50001, 'El archivo no se leyó como UTF-8: vuelve a correr con sqlcmd -f 65001.', 1;
IF SCHEMA_ID(N'tickets') IS NULL OR OBJECT_ID(N'clientes.sucursal', N'U') IS NULL
   OR OBJECT_ID(N'seguridad.usuario_cliente', N'U') IS NULL
    THROW 50045, 'Faltan el esquema tickets, clientes.sucursal o seguridad.usuario_cliente.', 1;
GO

IF OBJECT_ID(N'tickets.soporte_mensaje', N'U') IS NULL
BEGIN
    CREATE TABLE tickets.soporte_mensaje (
        id                bigint          IDENTITY(1,1) NOT NULL,
        sucursal_id       bigint          NOT NULL,
        origen            varchar(12)     NOT NULL,          -- TIENDA | SOPORTE_DMC
        autor_usuario_id  bigint          NULL,              -- seguridad.usuario
        autor_cliente_id  bigint          NULL,              -- seguridad.usuario_cliente
        autor_nombre      nvarchar(160)   NOT NULL,
        texto             nvarchar(1000)  NOT NULL,
        creado_en         datetime2(0)    NOT NULL CONSTRAINT df_soporte_mensaje_creado DEFAULT (SYSDATETIME()),
        leido_en          datetime2(0)    NULL,
        CONSTRAINT pk_soporte_mensaje        PRIMARY KEY (id),
        CONSTRAINT ck_soporte_mensaje_origen CHECK (origen IN ('TIENDA', 'SOPORTE_DMC')),
        CONSTRAINT ck_soporte_mensaje_texto  CHECK (LEN(LTRIM(RTRIM(texto))) > 0),
        CONSTRAINT ck_soporte_mensaje_autor  CHECK (
               (origen = 'TIENDA'      AND autor_cliente_id IS NOT NULL AND autor_usuario_id IS NULL)
            OR (origen = 'SOPORTE_DMC' AND autor_cliente_id IS NULL))
    );
    CREATE INDEX ix_soporte_mensaje_sucursal ON tickets.soporte_mensaje (sucursal_id, id);
END;
GO

DECLARE @sql nvarchar(max) = N'';
SELECT @sql += N'ALTER TABLE tickets.soporte_mensaje WITH CHECK ADD CONSTRAINT ' + v.fk
             + N' FOREIGN KEY (' + v.columna + N') REFERENCES ' + v.destino + N' (id);'
  FROM (VALUES
    (N'fk_soporte_mensaje_sucursal', N'sucursal_id',      N'clientes.sucursal'),
    (N'fk_soporte_mensaje_usuario',  N'autor_usuario_id', N'seguridad.usuario'),
    (N'fk_soporte_mensaje_cliente',  N'autor_cliente_id', N'seguridad.usuario_cliente')
  ) v(fk, columna, destino)
 WHERE OBJECT_ID(N'tickets.' + v.fk, N'F') IS NULL;
EXEC sys.sp_executesql @sql;
GO

CREATE OR ALTER TRIGGER tickets.tg_soporte_mensaje_coherente ON tickets.soporte_mensaje AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1 FROM inserted i
          JOIN seguridad.usuario_cliente uc ON uc.id = i.autor_cliente_id
          JOIN clientes.sucursal s ON s.id = i.sucursal_id
         WHERE s.cliente_id <> uc.cliente_id)
        THROW 50046, 'El autor del mensaje no pertenece al cliente de la sucursal.', 1;
END;
GO

IF USER_ID(N'dmc_app_portal') IS NOT NULL
BEGIN
    GRANT INSERT ON tickets.soporte_mensaje TO dmc_app_portal;
    GRANT UPDATE ON tickets.soporte_mensaje (leido_en) TO dmc_app_portal;    -- el texto no se edita
END;
GO

IF NOT EXISTS (SELECT 1 FROM tickets.schema_version WHERE version = 7)
    INSERT INTO tickets.schema_version (version, descripcion) VALUES (7, N'Chat de soporte de la tienda');
GO
