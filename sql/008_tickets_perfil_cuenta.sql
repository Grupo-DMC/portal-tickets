/* =====================================================================
   Portal Tickets DMC · 008 · teléfono y foto de las cuentas de cliente
   PROPUESTA SIN APLICAR. Requiere extras.sql, 001 y 002. Idempotente.

     usuario_perfil.telefono  "Mi cuenta" y el contacto que el formulario de la
                              tienda trae ya escrito.
     usuario_cliente_foto     JPEG de 256×256 que recorta la app. El nombre evita
                              chocar con seguridad.usuario_foto (personal DMC).
   ===================================================================== */

SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF N'ñ' <> NCHAR(241) OR N'í' <> NCHAR(237)
    THROW 50001, 'El archivo no se leyó como UTF-8: vuelve a correr con sqlcmd -f 65001.', 1;
IF OBJECT_ID(N'tickets.usuario_perfil', N'U') IS NULL OR OBJECT_ID(N'seguridad.usuario_cliente', N'U') IS NULL
    THROW 50047, 'Faltan tickets.usuario_perfil o seguridad.usuario_cliente: aplica antes extras.sql y 001.', 1;
GO

IF COL_LENGTH(N'tickets.usuario_perfil', N'telefono') IS NULL
    ALTER TABLE tickets.usuario_perfil ADD telefono varchar(30) NULL;
GO

IF OBJECT_ID(N'tickets.usuario_cliente_foto', N'U') IS NULL
CREATE TABLE tickets.usuario_cliente_foto (
    usuario_cliente_id  bigint         NOT NULL,
    mime                varchar(40)    NOT NULL,
    contenido           varbinary(max) NOT NULL,
    actualizado_en      datetime2(0)   NOT NULL CONSTRAINT df_usuario_cliente_foto_act DEFAULT (SYSDATETIME()),
    CONSTRAINT pk_usuario_cliente_foto        PRIMARY KEY (usuario_cliente_id),
    CONSTRAINT fk_usuario_cliente_foto_cuenta FOREIGN KEY (usuario_cliente_id) REFERENCES seguridad.usuario_cliente (id),
    CONSTRAINT ck_usuario_cliente_foto_mime   CHECK (mime = 'image/jpeg'),
    CONSTRAINT ck_usuario_cliente_foto_bytes  CHECK (DATALENGTH(contenido) BETWEEN 1 AND 262144)
);
GO

IF USER_ID(N'dmc_app_portal') IS NOT NULL
    GRANT INSERT, UPDATE, DELETE ON tickets.usuario_cliente_foto TO dmc_app_portal;
GO

IF NOT EXISTS (SELECT 1 FROM tickets.schema_version WHERE version = 8)
    INSERT INTO tickets.schema_version (version, descripcion) VALUES (8, N'Teléfono y foto de las cuentas de cliente');
GO
