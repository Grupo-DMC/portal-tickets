/* =====================================================================
   Portal Tickets DMC · 010 · logo de cada empresa cliente
   Qué hace : crea tickets.cliente_logo, donde se guarda el logo (PNG, JPEG o WebP)
              de cada cliente. El portal lo muestra junto al nombre y el RUT de la
              empresa de la sesión (de clientes.cliente). Sin fila, muestra la inicial.
   Orden    : después de 001 y 002. Es independiente de 003 a 009.
   Depende  : clientes.cliente (esquema base), tickets.schema_version (001).
   Seguridad: no borra nada; se puede ejecutar más de una vez sin efectos.
              El portal solo LEE esta tabla. El logo lo carga DMC (ver el INSERT de
              ejemplo al final, comentado).
   Pendiente: la app no sube logos. Hasta cargar uno, cada empresa ve su inicial.
   ===================================================================== */

SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF N'ñ' <> NCHAR(241) OR N'í' <> NCHAR(237)
    THROW 50001, 'El archivo no se leyó como UTF-8: vuelve a correr con sqlcmd -f 65001.', 1;
IF OBJECT_ID(N'clientes.cliente', N'U') IS NULL OR OBJECT_ID(N'tickets.schema_version', N'U') IS NULL
    THROW 50049, 'Faltan clientes.cliente o tickets.schema_version: aplica antes la base y 001.', 1;
GO

IF OBJECT_ID(N'tickets.cliente_logo', N'U') IS NULL
CREATE TABLE tickets.cliente_logo (
    cliente_id      bigint         NOT NULL,
    mime            varchar(40)    NOT NULL,
    contenido       varbinary(max) NOT NULL,
    actualizado_en  datetime2(0)   NOT NULL CONSTRAINT df_cliente_logo_act DEFAULT (SYSDATETIME()),
    CONSTRAINT pk_cliente_logo         PRIMARY KEY (cliente_id),
    CONSTRAINT fk_cliente_logo_cliente FOREIGN KEY (cliente_id) REFERENCES clientes.cliente (id),
    -- Sin SVG: puede llevar código. Máximo 512 KB.
    CONSTRAINT ck_cliente_logo_mime    CHECK (mime IN ('image/png', 'image/jpeg', 'image/webp')),
    CONSTRAINT ck_cliente_logo_bytes   CHECK (DATALENGTH(contenido) BETWEEN 1 AND 524288)
);
GO

-- El portal solo lee: SELECT ya lo da el permiso sobre el esquema tickets (002).

IF NOT EXISTS (SELECT 1 FROM tickets.schema_version WHERE version = 10)
    INSERT INTO tickets.schema_version (version, descripcion) VALUES (10, N'Logo de cada empresa cliente');
GO

/* Para cargar un logo (ejecuta esto a mano; cambia el id y la ruta del archivo):

   MERGE tickets.cliente_logo AS d
   USING (SELECT 1 AS cliente_id, 'image/png' AS mime,
                 (SELECT BulkColumn FROM OPENROWSET(BULK N'C:\logos\cliente-1.png', SINGLE_BLOB) AS x) AS contenido) AS o
      ON d.cliente_id = o.cliente_id
    WHEN MATCHED THEN UPDATE SET mime = o.mime, contenido = o.contenido, actualizado_en = SYSDATETIME()
    WHEN NOT MATCHED THEN INSERT (cliente_id, mime, contenido) VALUES (o.cliente_id, o.mime, o.contenido);
*/
