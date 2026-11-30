/* =====================================================================
   Portal Tickets DMC · esquema `tickets` en DMC_Core — SQL Server 2022
   Archivo 1 de 2: objetos. Los permisos van en 002_tickets_permisos.sql.

   Crea: tickets, comentarios, línea de tiempo, adjuntos, equipos instalados,
   cotizaciones, despachos, credenciales de locales, notificaciones y el
   perfil/alcance de cada cuenta de cliente. No modifica tablas de tecnico,
   clientes ni seguridad: solo las referencia con FK.

   Dos tipos de cuenta (modelo de DMC_Core):
     * personal DMC  -> seguridad.usuario          (columnas *_usuario_id / creado_por)
     * cliente       -> seguridad.usuario_cliente  (columnas *_cliente_id / creado_por_cliente)

   ES IDEMPOTENTE. Las FK hacia otros esquemas están en la sección 5, aparte,
   porque reconstruir.ps1 las borra al recargar y este archivo las vuelve a crear.

   USO: desde DataGrip sobre DMC_Core, o
     sqlcmd -S <servidor> -d DMC_Core -b -I -f 65001 -i 001_tickets_esquema.sql
   Requiere DDL (db_ddladmin o dueño) y haber aplicado antes ../extras.sql.
   Convenciones: singular, snake_case, pk_/uq_/ck_/fk_/ix_/df_/tg_.
   ===================================================================== */

SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

/* ---------------------------------------------------------------------
   0. COMPROBACIONES PREVIAS (abortan antes de crear nada)
   --------------------------------------------------------------------- */
IF N'ñ' <> NCHAR(241) OR N'í' <> NCHAR(237)
    THROW 50001, 'El archivo no se leyó como UTF-8: vuelve a correr con sqlcmd -f 65001.', 1;
IF OBJECT_ID(N'clientes.cliente', N'U') IS NULL OR OBJECT_ID(N'clientes.sucursal', N'U') IS NULL
    THROW 50002, 'No existen clientes.cliente / clientes.sucursal: ¿estás en DMC_Core?', 1;
IF OBJECT_ID(N'seguridad.usuario', N'U') IS NULL OR OBJECT_ID(N'seguridad.usuario_cliente', N'U') IS NULL
    THROW 50003, 'No existen seguridad.usuario / usuario_cliente: aplica antes extras.sql.', 1;
IF OBJECT_ID(N'tecnico.tecnico', N'U') IS NULL OR OBJECT_ID(N'tecnico.visita', N'U') IS NULL
    THROW 50005, 'No existen tecnico.tecnico / tecnico.visita.', 1;
GO

IF SCHEMA_ID(N'tickets') IS NULL EXEC (N'CREATE SCHEMA tickets AUTHORIZATION dbo');
GO

/* =====================================================================
   1. CATÁLOGOS
   El `nombre` es lo que ve el usuario; el `codigo` es lo que guardan las FK.
   ===================================================================== */

-- Estados del ticket. `abierto = 0` los saca de "tickets abiertos".
IF OBJECT_ID(N'tickets.catalogo_estado', N'U') IS NULL
CREATE TABLE tickets.catalogo_estado (
    codigo   varchar(20)   NOT NULL,
    nombre   nvarchar(40)  NOT NULL,
    orden    tinyint       NOT NULL,
    abierto  bit           NOT NULL,
    CONSTRAINT pk_catalogo_estado        PRIMARY KEY (codigo),
    CONSTRAINT uq_catalogo_estado_nombre UNIQUE (nombre)
);
GO

-- Prioridades y su plazo de resolución (SLA, en horas).
IF OBJECT_ID(N'tickets.catalogo_prioridad', N'U') IS NULL
CREATE TABLE tickets.catalogo_prioridad (
    codigo     varchar(10)   NOT NULL,
    nombre     nvarchar(20)  NOT NULL,
    orden      tinyint       NOT NULL,
    sla_horas  smallint      NOT NULL CONSTRAINT df_catalogo_prioridad_sla DEFAULT (48),
    CONSTRAINT pk_catalogo_prioridad        PRIMARY KEY (codigo),
    CONSTRAINT uq_catalogo_prioridad_nombre UNIQUE (nombre),
    CONSTRAINT ck_catalogo_prioridad_sla    CHECK (sla_horas > 0)
);
GO

IF OBJECT_ID(N'tickets.catalogo_tipo_falla', N'U') IS NULL
CREATE TABLE tickets.catalogo_tipo_falla (
    codigo  varchar(30)   NOT NULL,
    nombre  nvarchar(60)  NOT NULL,
    color   char(7)       NOT NULL,           -- #rrggbb, el del gráfico del dashboard
    orden   tinyint       NOT NULL,
    activo  bit           NOT NULL CONSTRAINT df_catalogo_tipo_falla_activo DEFAULT (1),
    CONSTRAINT pk_catalogo_tipo_falla        PRIMARY KEY (codigo),
    CONSTRAINT uq_catalogo_tipo_falla_nombre UNIQUE (nombre),
    CONSTRAINT ck_catalogo_tipo_falla_color  CHECK (color LIKE '#[0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F]')
);
GO

IF OBJECT_ID(N'tickets.catalogo_subcategoria', N'U') IS NULL
CREATE TABLE tickets.catalogo_subcategoria (
    id                int           IDENTITY(1,1) NOT NULL,
    tipo_falla_codigo varchar(30)   NOT NULL,
    nombre            nvarchar(60)  NOT NULL,
    activo            bit           NOT NULL CONSTRAINT df_catalogo_subcategoria_activo DEFAULT (1),
    CONSTRAINT pk_catalogo_subcategoria        PRIMARY KEY (id),
    CONSTRAINT uq_catalogo_subcategoria_nombre UNIQUE (tipo_falla_codigo, nombre),
    CONSTRAINT uq_catalogo_subcategoria_id_tipo UNIQUE (id, tipo_falla_codigo),   -- destino de la FK compuesta del ticket
    CONSTRAINT fk_catalogo_subcategoria_tipo   FOREIGN KEY (tipo_falla_codigo) REFERENCES tickets.catalogo_tipo_falla (codigo)
);
GO

IF OBJECT_ID(N'tickets.catalogo_modelo_equipo', N'U') IS NULL
CREATE TABLE tickets.catalogo_modelo_equipo (
    codigo  varchar(20)  NOT NULL,            -- SD-8088, RF4210 TX…
    activo  bit          NOT NULL CONSTRAINT df_catalogo_modelo_equipo_activo DEFAULT (1),
    CONSTRAINT pk_catalogo_modelo_equipo PRIMARY KEY (codigo)
);
GO

/* =====================================================================
   2. EQUIPOS INSTALADOS Y TICKETS
   ===================================================================== */
IF OBJECT_ID(N'tickets.equipo', N'U') IS NULL
BEGIN
    CREATE TABLE tickets.equipo (
        id                  bigint        IDENTITY(1,1) NOT NULL,
        sucursal_id         bigint        NOT NULL,
        serie               varchar(40)   NOT NULL,
        modelo_codigo       varchar(20)   NOT NULL,
        ubicacion           nvarchar(80)  NOT NULL,            -- "Pórtico entrada principal"
        en_linea            bit           NOT NULL CONSTRAINT df_equipo_en_linea DEFAULT (1),
        ultima_senal_en     datetime2(0)  NULL,                -- último latido recibido
        fecha_instalacion   date          NULL,
        ultima_mantencion   date          NULL,
        activo              bit           NOT NULL CONSTRAINT df_equipo_activo DEFAULT (1),
        motivo_inactivo     nvarchar(400) NULL,                -- obligatorio si activo = 0
        creado_en           datetime2(0)  NOT NULL CONSTRAINT df_equipo_creado DEFAULT (SYSDATETIME()),
        actualizado_en      datetime2(0)  NOT NULL CONSTRAINT df_equipo_actualizado DEFAULT (SYSDATETIME()),
        CONSTRAINT pk_equipo             PRIMARY KEY (id),
        CONSTRAINT uq_equipo_serie       UNIQUE (serie),
        CONSTRAINT uq_equipo_id_sucursal UNIQUE (id, sucursal_id),   -- destino de la FK compuesta del ticket
        CONSTRAINT fk_equipo_modelo      FOREIGN KEY (modelo_codigo) REFERENCES tickets.catalogo_modelo_equipo (codigo),
        CONSTRAINT ck_equipo_motivo_inactivo CHECK (
            activo = 1 OR (motivo_inactivo IS NOT NULL AND LEN(LTRIM(RTRIM(motivo_inactivo))) > 0))
    );
    CREATE INDEX ix_equipo_sucursal ON tickets.equipo (sucursal_id) WHERE activo = 1;
END;
GO

-- Contador de folios por año: TKT-2026-0001 vuelve a 0001 cada 1 de enero.
-- Lo avanza sp_siguiente_folio_ticket; nadie más debe tocarlo.
IF OBJECT_ID(N'tickets.ticket_contador', N'U') IS NULL
CREATE TABLE tickets.ticket_contador (
    anio    smallint  NOT NULL,
    ultimo  int       NOT NULL CONSTRAINT df_ticket_contador_ultimo DEFAULT (0),
    CONSTRAINT pk_ticket_contador PRIMARY KEY (anio),
    CONSTRAINT ck_ticket_contador CHECK (ultimo BETWEEN 0 AND 9999)    -- el folio lleva 4 dígitos
);
GO

IF OBJECT_ID(N'tickets.ticket', N'U') IS NULL
BEGIN
    CREATE TABLE tickets.ticket (
        id                  bigint         IDENTITY(1,1) NOT NULL,
        folio               varchar(16)    NOT NULL,          -- lo entrega sp_siguiente_folio_ticket
        -- El cliente NO se guarda aquí: sale de la sucursal.
        sucursal_id         bigint         NOT NULL,
        equipo_id           bigint         NULL,
        tipo_falla_codigo   varchar(30)    NOT NULL,
        subcategoria_id     int            NULL,
        prioridad_codigo    varchar(10)    NOT NULL CONSTRAINT df_ticket_prioridad DEFAULT ('MEDIA'),
        estado_codigo       varchar(20)    NOT NULL CONSTRAINT df_ticket_estado DEFAULT ('NUEVO'),
        descripcion         nvarchar(2000) NOT NULL,
        -- Las cuatro preguntas de contexto del formulario "Nueva solicitud".
        ctx_enciende        nvarchar(12)   NULL,
        ctx_alarma          nvarchar(24)   NULL,
        ctx_reinicio        nvarchar(24)   NULL,
        ctx_obras           nvarchar(24)   NULL,
        -- A quién llamar en la tienda para este ticket.
        contacto_nombre     nvarchar(80)   NULL,
        contacto_cargo      nvarchar(80)   NULL,
        contacto_telefono   varchar(30)    NULL,
        contacto_horario    nvarchar(60)   NULL,
        tecnico_id          bigint         NULL,              -- NULL = "Por asignar"
        visita_id           bigint         NULL,              -- la visita que atiende el ticket
        creado_por          bigint         NULL,              -- seguridad.usuario (personal DMC)
        creado_por_cliente  bigint         NULL,              -- seguridad.usuario_cliente
        creado_en           datetime2(0)   NOT NULL CONSTRAINT df_ticket_creado DEFAULT (SYSDATETIME()),
        actualizado_en      datetime2(0)   NOT NULL CONSTRAINT df_ticket_actualizado DEFAULT (SYSDATETIME()),
        asignado_en         datetime2(0)   NULL,
        resuelto_en         datetime2(0)   NULL,              -- lo fija tg_ticket
        cerrado_en          datetime2(0)   NULL,
        valoracion          tinyint        NULL,              -- 1 a 5, la pone el cliente
        valorado_en         datetime2(0)   NULL,
        activo              bit            NOT NULL CONSTRAINT df_ticket_activo DEFAULT (1),   -- borrado lógico
        CONSTRAINT pk_ticket             PRIMARY KEY (id),
        CONSTRAINT uq_ticket_folio       UNIQUE (folio),
        CONSTRAINT uq_ticket_id_sucursal UNIQUE (id, sucursal_id),   -- destino de cotizacion y despacho
        -- Compuestas: el equipo es de la MISMA sucursal y la subcategoría del MISMO tipo.
        CONSTRAINT fk_ticket_equipo    FOREIGN KEY (equipo_id, sucursal_id) REFERENCES tickets.equipo (id, sucursal_id),
        CONSTRAINT fk_ticket_subcat    FOREIGN KEY (subcategoria_id, tipo_falla_codigo) REFERENCES tickets.catalogo_subcategoria (id, tipo_falla_codigo),
        CONSTRAINT fk_ticket_tipo      FOREIGN KEY (tipo_falla_codigo) REFERENCES tickets.catalogo_tipo_falla (codigo),
        CONSTRAINT fk_ticket_prioridad FOREIGN KEY (prioridad_codigo)  REFERENCES tickets.catalogo_prioridad (codigo),
        CONSTRAINT fk_ticket_estado    FOREIGN KEY (estado_codigo)     REFERENCES tickets.catalogo_estado (codigo),
        CONSTRAINT ck_ticket_autor       CHECK ((creado_por IS NULL AND creado_por_cliente IS NOT NULL)
                                             OR (creado_por IS NOT NULL AND creado_por_cliente IS NULL)),
        CONSTRAINT ck_ticket_folio       CHECK (folio LIKE 'TKT-[0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9]'),
        CONSTRAINT ck_ticket_valoracion  CHECK (valoracion IS NULL OR valoracion BETWEEN 1 AND 5),
        CONSTRAINT ck_ticket_descripcion CHECK (LEN(LTRIM(RTRIM(descripcion))) >= 12),
        CONSTRAINT ck_ticket_ctx_enciende CHECK (ctx_enciende IS NULL OR ctx_enciende IN (N'Sí', N'No', N'Intermitente')),
        CONSTRAINT ck_ticket_ctx_alarma   CHECK (ctx_alarma   IS NULL OR ctx_alarma   IN (N'Sí', N'No', N'Solo en horario punta')),
        CONSTRAINT ck_ticket_ctx_reinicio CHECK (ctx_reinicio IS NULL OR ctx_reinicio IN (N'Sí, sin cambios', N'Sí, mejoró un rato', N'No')),
        CONSTRAINT ck_ticket_ctx_obras    CHECK (ctx_obras    IS NULL OR ctx_obras    IN (N'Sí', N'No', N'Hubo corte de energía'))
    );
    CREATE INDEX ix_ticket_sucursal   ON tickets.ticket (sucursal_id, creado_en DESC) INCLUDE (estado_codigo, prioridad_codigo, tipo_falla_codigo);
    CREATE INDEX ix_ticket_estado     ON tickets.ticket (estado_codigo, creado_en DESC) WHERE activo = 1;
    CREATE INDEX ix_ticket_creado     ON tickets.ticket (creado_en DESC) WHERE activo = 1;
    CREATE INDEX ix_ticket_tecnico    ON tickets.ticket (tecnico_id, estado_codigo) WHERE tecnico_id IS NOT NULL;
    CREATE INDEX ix_ticket_equipo     ON tickets.ticket (equipo_id) WHERE equipo_id IS NOT NULL;
    CREATE INDEX ix_ticket_visita     ON tickets.ticket (visita_id) WHERE visita_id IS NOT NULL;
    CREATE INDEX ix_ticket_creado_por ON tickets.ticket (creado_por) WHERE creado_por IS NOT NULL;
    CREATE INDEX ix_ticket_creado_por_cliente ON tickets.ticket (creado_por_cliente) WHERE creado_por_cliente IS NOT NULL;
END;
GO

-- Línea de tiempo del ticket. Solo se agrega.
IF OBJECT_ID(N'tickets.ticket_evento', N'U') IS NULL
BEGIN
    CREATE TABLE tickets.ticket_evento (
        id                  bigint         IDENTITY(1,1) NOT NULL,
        ticket_id           bigint         NOT NULL,
        tipo                varchar(8)     NOT NULL,
        titulo              nvarchar(200)  NOT NULL,          -- "Ticket asignado a Iván Reyes"
        autor               nvarchar(160)  NOT NULL,          -- quién lo hizo, como se muestra
        usuario_id          bigint         NULL,
        usuario_cliente_id  bigint         NULL,
        creado_en           datetime2(0)   NOT NULL CONSTRAINT df_ticket_evento_creado DEFAULT (SYSDATETIME()),
        CONSTRAINT pk_ticket_evento        PRIMARY KEY (id),
        CONSTRAINT fk_ticket_evento_ticket FOREIGN KEY (ticket_id) REFERENCES tickets.ticket (id),
        CONSTRAINT ck_ticket_evento_tipo   CHECK (tipo IN ('crea', 'asig', 'nota', 'visita', 'est', 'res', 'cierre')),
        CONSTRAINT ck_ticket_evento_autor  CHECK (usuario_id IS NULL OR usuario_cliente_id IS NULL)
    );
    CREATE INDEX ix_ticket_evento_ticket ON tickets.ticket_evento (ticket_id, id);
END;
GO

-- Comentarios. `interno = 1` son notas de DMC que el cliente NO debe ver:
-- el portal de clientes lee solo v_ticket_comentario_cliente.
IF OBJECT_ID(N'tickets.ticket_comentario', N'U') IS NULL
BEGIN
    CREATE TABLE tickets.ticket_comentario (
        id                bigint         IDENTITY(1,1) NOT NULL,
        ticket_id         bigint         NOT NULL,
        origen            varchar(12)    NOT NULL,         -- CLIENTE | SOPORTE_DMC
        autor_usuario_id  bigint         NULL,
        autor_cliente_id  bigint         NULL,
        autor_nombre      nvarchar(160)  NOT NULL,
        texto             nvarchar(2000) NOT NULL,
        interno           bit            NOT NULL CONSTRAINT df_ticket_comentario_interno DEFAULT (0),
        creado_en         datetime2(0)   NOT NULL CONSTRAINT df_ticket_comentario_creado DEFAULT (SYSDATETIME()),
        CONSTRAINT pk_ticket_comentario           PRIMARY KEY (id),
        CONSTRAINT uq_ticket_comentario_id_ticket UNIQUE (id, ticket_id),   -- destino de la FK compuesta del adjunto
        CONSTRAINT fk_ticket_comentario_ticket    FOREIGN KEY (ticket_id) REFERENCES tickets.ticket (id),
        CONSTRAINT ck_ticket_comentario_origen    CHECK (origen IN ('CLIENTE', 'SOPORTE_DMC')),
        CONSTRAINT ck_ticket_comentario_texto     CHECK (LEN(LTRIM(RTRIM(texto))) > 0),
        CONSTRAINT ck_ticket_comentario_autor     CHECK ((origen = 'CLIENTE' AND autor_usuario_id IS NULL)
                                                      OR (origen = 'SOPORTE_DMC' AND autor_cliente_id IS NULL)),
        CONSTRAINT ck_ticket_comentario_interno   CHECK (interno = 0 OR origen = 'SOPORTE_DMC')
    );
    CREATE INDEX ix_ticket_comentario_ticket ON tickets.ticket_comentario (ticket_id, id);
END;
GO

-- Adjuntos: aquí va solo el REGISTRO; el archivo vive en el almacenamiento de
-- objetos (`almacen_clave`). JPG, PNG o MP4, hasta 25 MB. El máximo de 6 por
-- ticket lo controla la aplicación.
IF OBJECT_ID(N'tickets.ticket_adjunto', N'U') IS NULL
BEGIN
    CREATE TABLE tickets.ticket_adjunto (
        id                  bigint         IDENTITY(1,1) NOT NULL,
        ticket_id           bigint         NOT NULL,
        comentario_id       bigint         NULL,             -- NULL = adjunto de la solicitud original
        nombre              nvarchar(200)  NOT NULL,
        mime                varchar(40)    NOT NULL,
        bytes               int            NOT NULL,
        almacen_clave       nvarchar(400)  NULL,             -- NULL mientras la subida no termina
        creado_por          bigint         NULL,
        creado_por_cliente  bigint         NULL,
        creado_en           datetime2(0)   NOT NULL CONSTRAINT df_ticket_adjunto_creado DEFAULT (SYSDATETIME()),
        activo              bit            NOT NULL CONSTRAINT df_ticket_adjunto_activo DEFAULT (1),
        CONSTRAINT pk_ticket_adjunto            PRIMARY KEY (id),
        CONSTRAINT fk_ticket_adjunto_ticket     FOREIGN KEY (ticket_id) REFERENCES tickets.ticket (id),
        -- Compuesta: el comentario tiene que ser del MISMO ticket.
        CONSTRAINT fk_ticket_adjunto_comentario FOREIGN KEY (comentario_id, ticket_id) REFERENCES tickets.ticket_comentario (id, ticket_id),
        CONSTRAINT ck_ticket_adjunto_mime       CHECK (mime IN ('image/jpeg', 'image/png', 'video/mp4')),
        CONSTRAINT ck_ticket_adjunto_bytes      CHECK (bytes BETWEEN 1 AND 26214400),
        CONSTRAINT ck_ticket_adjunto_autor      CHECK (creado_por IS NULL OR creado_por_cliente IS NULL)
    );
    CREATE INDEX ix_ticket_adjunto_ticket ON tickets.ticket_adjunto (ticket_id) WHERE activo = 1;
END;
GO

/* =====================================================================
   3. COTIZACIONES, DESPACHOS Y CREDENCIALES DE LOCALES
   ===================================================================== */

-- Cotizaciones que ve el cliente. `estado` es texto libre: los estados reales
-- los define quien las emite y no están confirmados.
IF OBJECT_ID(N'tickets.cotizacion', N'U') IS NULL
BEGIN
    CREATE TABLE tickets.cotizacion (
        id             bigint         IDENTITY(1,1) NOT NULL,
        codigo         varchar(30)    NOT NULL,
        sucursal_id    bigint         NOT NULL,
        ticket_id      bigint         NULL,
        fecha          date           NOT NULL,
        monto          decimal(14,2)  NOT NULL,
        estado         nvarchar(30)   NOT NULL,
        creado_en      datetime2(0)   NOT NULL CONSTRAINT df_cotizacion_creado DEFAULT (SYSDATETIME()),
        actualizado_en datetime2(0)   NOT NULL CONSTRAINT df_cotizacion_actualizado DEFAULT (SYSDATETIME()),
        activo         bit            NOT NULL CONSTRAINT df_cotizacion_activo DEFAULT (1),
        CONSTRAINT pk_cotizacion        PRIMARY KEY (id),
        CONSTRAINT uq_cotizacion_codigo UNIQUE (codigo),
        CONSTRAINT fk_cotizacion_ticket FOREIGN KEY (ticket_id, sucursal_id) REFERENCES tickets.ticket (id, sucursal_id),
        CONSTRAINT ck_cotizacion_monto  CHECK (monto >= 0)
    );
    CREATE INDEX ix_cotizacion_sucursal ON tickets.cotizacion (sucursal_id, fecha DESC) WHERE activo = 1;
    CREATE INDEX ix_cotizacion_ticket   ON tickets.cotizacion (ticket_id) WHERE ticket_id IS NOT NULL;
END;
GO

IF OBJECT_ID(N'tickets.despacho', N'U') IS NULL
BEGIN
    CREATE TABLE tickets.despacho (
        id             bigint         IDENTITY(1,1) NOT NULL,
        codigo         varchar(30)    NOT NULL,
        sucursal_id    bigint         NOT NULL,
        ticket_id      bigint         NULL,
        fecha          date           NOT NULL,
        estado         nvarchar(30)   NOT NULL,
        numero_guia    varchar(30)    NULL,
        creado_en      datetime2(0)   NOT NULL CONSTRAINT df_despacho_creado DEFAULT (SYSDATETIME()),
        actualizado_en datetime2(0)   NOT NULL CONSTRAINT df_despacho_actualizado DEFAULT (SYSDATETIME()),
        activo         bit            NOT NULL CONSTRAINT df_despacho_activo DEFAULT (1),
        CONSTRAINT pk_despacho        PRIMARY KEY (id),
        CONSTRAINT uq_despacho_codigo UNIQUE (codigo),
        CONSTRAINT fk_despacho_ticket FOREIGN KEY (ticket_id, sucursal_id) REFERENCES tickets.ticket (id, sucursal_id)
    );
    CREATE INDEX ix_despacho_sucursal ON tickets.despacho (sucursal_id, fecha DESC) WHERE activo = 1;
    CREATE INDEX ix_despacho_ticket   ON tickets.despacho (ticket_id) WHERE ticket_id IS NOT NULL;
END;
GO

-- Credenciales de los sistemas de cada local. El secreto se guarda CIFRADO por
-- la aplicación (AES-256-GCM, clave fuera de la base) y el login del portal no
-- puede leer esa columna (002_tickets_permisos.sql).
IF OBJECT_ID(N'tickets.credencial_local', N'U') IS NULL
CREATE TABLE tickets.credencial_local (
    id               bigint          IDENTITY(1,1) NOT NULL,
    sucursal_id      bigint          NOT NULL,
    sistema          nvarchar(80)    NOT NULL,
    usuario          nvarchar(120)   NOT NULL,
    secreto_cifrado  varbinary(1024) NOT NULL,
    actualizada_en   datetime2(0)    NOT NULL CONSTRAINT df_credencial_local_actualizada DEFAULT (SYSDATETIME()),
    creado_en        datetime2(0)    NOT NULL CONSTRAINT df_credencial_local_creado DEFAULT (SYSDATETIME()),
    activo           bit             NOT NULL CONSTRAINT df_credencial_local_activo DEFAULT (1),
    CONSTRAINT pk_credencial_local PRIMARY KEY (id),
    CONSTRAINT uq_credencial_local UNIQUE (sucursal_id, sistema, usuario)
);
GO

/* =====================================================================
   4. PERFIL DE LAS CUENTAS DE CLIENTE Y NOTIFICACIONES
   ===================================================================== */

-- Perfil dentro del portal de una cuenta de seguridad.usuario_cliente.
-- El cliente de la cuenta ya está en esa tabla: aquí no se repite.
IF OBJECT_ID(N'tickets.usuario_perfil', N'U') IS NULL
CREATE TABLE tickets.usuario_perfil (
    usuario_cliente_id  bigint        NOT NULL,
    perfil              varchar(20)   NOT NULL,
    cargo               nvarchar(80)  NULL,               -- "Jefa de prevención de pérdidas"
    creado_en           datetime2(0)  NOT NULL CONSTRAINT df_usuario_perfil_creado DEFAULT (SYSDATETIME()),
    CONSTRAINT pk_usuario_perfil        PRIMARY KEY (usuario_cliente_id),
    CONSTRAINT ck_usuario_perfil_perfil CHECK (perfil IN ('CLIENTE_ADMIN', 'CLIENTE_TIENDA', 'CLIENTE_OPERACIONES'))
);
GO

-- Tiendas que ve una cuenta. CLIENTE_ADMIN ve todas las de su cliente (sin filas
-- aquí); los demás perfiles ven solo las que se les asignan.
IF OBJECT_ID(N'tickets.usuario_sucursal', N'U') IS NULL
BEGIN
    CREATE TABLE tickets.usuario_sucursal (
        usuario_cliente_id  bigint        NOT NULL,
        sucursal_id         bigint        NOT NULL,
        creado_en           datetime2(0)  NOT NULL CONSTRAINT df_usuario_sucursal_creado DEFAULT (SYSDATETIME()),
        CONSTRAINT pk_usuario_sucursal        PRIMARY KEY (usuario_cliente_id, sucursal_id),
        CONSTRAINT fk_usuario_sucursal_perfil FOREIGN KEY (usuario_cliente_id) REFERENCES tickets.usuario_perfil (usuario_cliente_id)
    );
    CREATE INDEX ix_usuario_sucursal_sucursal ON tickets.usuario_sucursal (sucursal_id);
END;
GO

-- Campanita de notificaciones. `usuario_cliente_id` NULL = para todo el cliente.
IF OBJECT_ID(N'tickets.notificacion', N'U') IS NULL
BEGIN
    CREATE TABLE tickets.notificacion (
        id                  bigint         IDENTITY(1,1) NOT NULL,
        cliente_id          bigint         NOT NULL,
        usuario_cliente_id  bigint         NULL,
        ticket_id           bigint         NULL,
        tipo                varchar(20)    NOT NULL,
        texto               nvarchar(300)  NOT NULL,
        creado_en           datetime2(0)   NOT NULL CONSTRAINT df_notificacion_creado DEFAULT (SYSDATETIME()),
        CONSTRAINT pk_notificacion        PRIMARY KEY (id),
        CONSTRAINT fk_notificacion_ticket FOREIGN KEY (ticket_id) REFERENCES tickets.ticket (id),
        CONSTRAINT ck_notificacion_tipo   CHECK (tipo IN ('ticket_creado', 'ticket_asignado', 'ticket_estado', 'ticket_comentario', 'visita', 'sistema'))
    );
    CREATE INDEX ix_notificacion_cliente ON tickets.notificacion (cliente_id, id DESC) INCLUDE (usuario_cliente_id, tipo);
END;
GO

-- Hasta qué notificación leyó cada cuenta.
IF OBJECT_ID(N'tickets.notificacion_lectura', N'U') IS NULL
CREATE TABLE tickets.notificacion_lectura (
    usuario_cliente_id  bigint        NOT NULL,
    leido_hasta         bigint        NOT NULL CONSTRAINT df_notificacion_lectura_hasta DEFAULT (0),
    actualizado_en      datetime2(0)  NOT NULL CONSTRAINT df_notificacion_lectura_act DEFAULT (SYSDATETIME()),
    CONSTRAINT pk_notificacion_lectura PRIMARY KEY (usuario_cliente_id)
);
GO

-- Versión del esquema (una fila por cambio aplicado).
IF OBJECT_ID(N'tickets.schema_version', N'U') IS NULL
CREATE TABLE tickets.schema_version (
    version      smallint       NOT NULL,
    descripcion  nvarchar(200)  NOT NULL,
    aplicada_en  datetime2(0)   NOT NULL CONSTRAINT df_tickets_schema_version_aplicada DEFAULT (SYSDATETIME()),
    CONSTRAINT pk_tickets_schema_version PRIMARY KEY (version)
);
GO

/* =====================================================================
   5. LLAVES FORÁNEAS HACIA OTROS ESQUEMAS
   Cada una se crea solo si falta: reconstruir.ps1 las borra al recargar
   tecnico / clientes / seguridad y vuelve a ejecutar este archivo.
   WITH CHECK: si la recarga dejó una referencia huérfana, falla aquí.
   ===================================================================== */
DECLARE @sql nvarchar(max) = N'';
SELECT @sql += N'ALTER TABLE tickets.' + v.tabla + N' WITH CHECK ADD CONSTRAINT ' + v.fk
             + N' FOREIGN KEY (' + v.columna + N') REFERENCES ' + v.destino + N' (id);'
FROM (VALUES
    (N'equipo',               N'fk_equipo_sucursal',              N'sucursal_id',        N'clientes.sucursal'),
    (N'ticket',               N'fk_ticket_sucursal',              N'sucursal_id',        N'clientes.sucursal'),
    (N'ticket',               N'fk_ticket_tecnico',               N'tecnico_id',         N'tecnico.tecnico'),
    (N'ticket',               N'fk_ticket_visita',                N'visita_id',          N'tecnico.visita'),
    (N'ticket',               N'fk_ticket_creado_por',            N'creado_por',         N'seguridad.usuario'),
    (N'ticket',               N'fk_ticket_creado_por_cliente',    N'creado_por_cliente', N'seguridad.usuario_cliente'),
    (N'ticket_evento',        N'fk_ticket_evento_usuario',        N'usuario_id',         N'seguridad.usuario'),
    (N'ticket_evento',        N'fk_ticket_evento_cliente',        N'usuario_cliente_id', N'seguridad.usuario_cliente'),
    (N'ticket_comentario',    N'fk_ticket_comentario_usuario',    N'autor_usuario_id',   N'seguridad.usuario'),
    (N'ticket_comentario',    N'fk_ticket_comentario_cliente',    N'autor_cliente_id',   N'seguridad.usuario_cliente'),
    (N'ticket_adjunto',       N'fk_ticket_adjunto_usuario',       N'creado_por',         N'seguridad.usuario'),
    (N'ticket_adjunto',       N'fk_ticket_adjunto_cliente',       N'creado_por_cliente', N'seguridad.usuario_cliente'),
    (N'cotizacion',           N'fk_cotizacion_sucursal',          N'sucursal_id',        N'clientes.sucursal'),
    (N'despacho',             N'fk_despacho_sucursal',            N'sucursal_id',        N'clientes.sucursal'),
    (N'credencial_local',     N'fk_credencial_local_sucursal',    N'sucursal_id',        N'clientes.sucursal'),
    (N'usuario_perfil',       N'fk_usuario_perfil_cuenta',        N'usuario_cliente_id', N'seguridad.usuario_cliente'),
    (N'usuario_sucursal',     N'fk_usuario_sucursal_sucursal',    N'sucursal_id',        N'clientes.sucursal'),
    (N'notificacion',         N'fk_notificacion_cliente',         N'cliente_id',         N'clientes.cliente'),
    (N'notificacion',         N'fk_notificacion_cuenta',          N'usuario_cliente_id', N'seguridad.usuario_cliente'),
    (N'notificacion_lectura', N'fk_notificacion_lectura_cuenta',  N'usuario_cliente_id', N'seguridad.usuario_cliente')
) v(tabla, fk, columna, destino)
WHERE OBJECT_ID(N'tickets.' + v.fk, N'F') IS NULL;
EXEC sys.sp_executesql @sql;
GO

/* =====================================================================
   6. FOLIO DEL TICKET
   Reserva el siguiente número del año y devuelve 'TKT-AAAA-NNNN'.
   Llamarlo DENTRO de la misma transacción que inserta el ticket: si se
   revierte, el número queda libre y no hay saltos.
   ===================================================================== */
CREATE OR ALTER PROCEDURE tickets.sp_siguiente_folio_ticket
    @folio varchar(16) OUTPUT
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;
    DECLARE @anio smallint = YEAR(SYSDATETIME());
    DECLARE @n int;
    DECLARE @propia bit = CASE WHEN @@TRANCOUNT = 0 THEN 1 ELSE 0 END;

    BEGIN TRY
        IF @propia = 1 BEGIN TRANSACTION;

        -- UPDLOCK + HOLDLOCK: bloquea también el hueco si la fila del año aún no existe.
        UPDATE tickets.ticket_contador WITH (UPDLOCK, HOLDLOCK)
           SET @n = ultimo = ultimo + 1
         WHERE anio = @anio AND ultimo < 9999;
        IF @@ROWCOUNT = 0
        BEGIN
            IF EXISTS (SELECT 1 FROM tickets.ticket_contador WITH (UPDLOCK, HOLDLOCK) WHERE anio = @anio)
                THROW 50030, 'Se agotaron los folios del año (máximo 9999 tickets).', 1;
            INSERT INTO tickets.ticket_contador (anio, ultimo) VALUES (@anio, 1);
            SET @n = 1;
        END;

        IF @propia = 1 COMMIT TRANSACTION;
    END TRY
    BEGIN CATCH
        IF @propia = 1 AND XACT_STATE() <> 0 ROLLBACK TRANSACTION;
        THROW;
    END CATCH;

    SET @folio = CONCAT('TKT-', @anio, '-', FORMAT(@n, '0000'));
END;
GO

/* =====================================================================
   7. TRIGGERS
   Además de las marcas de tiempo, impiden mezclar datos de clientes distintos
   (lo que no se puede expresar con una FK).
   ===================================================================== */
CREATE OR ALTER TRIGGER tickets.tg_ticket ON tickets.ticket AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    -- Este trigger actualiza la misma tabla: no se vuelve a ejecutar a sí mismo.
    IF TRIGGER_NESTLEVEL(OBJECT_ID(N'tickets.tg_ticket'), 'AFTER', 'DML') > 1 RETURN;

    IF (UPDATE(creado_por_cliente) OR UPDATE(sucursal_id)) AND EXISTS (
        SELECT 1 FROM inserted i
          JOIN seguridad.usuario_cliente uc ON uc.id = i.creado_por_cliente
          JOIN clientes.sucursal s ON s.id = i.sucursal_id
         WHERE s.cliente_id <> uc.cliente_id)
        THROW 50011, 'La sucursal del ticket no pertenece al cliente de la cuenta que lo crea.', 1;

    IF (UPDATE(visita_id) OR UPDATE(sucursal_id)) AND EXISTS (
        SELECT 1 FROM inserted i
          JOIN tecnico.visita v ON v.id = i.visita_id
         WHERE v.sucursal_id <> i.sucursal_id)
        THROW 50012, 'La visita no es de la sucursal del ticket.', 1;

    UPDATE t SET
        actualizado_en = SYSDATETIME(),
        resuelto_en = CASE WHEN t.estado_codigo IN ('RESUELTO', 'CERRADO') THEN COALESCE(t.resuelto_en, SYSDATETIME()) ELSE NULL END,
        cerrado_en  = CASE WHEN t.estado_codigo = 'CERRADO'               THEN COALESCE(t.cerrado_en,  SYSDATETIME()) ELSE NULL END,
        asignado_en = CASE WHEN t.tecnico_id IS NOT NULL                  THEN COALESCE(t.asignado_en, SYSDATETIME()) ELSE t.asignado_en END
      FROM tickets.ticket t
      JOIN inserted i ON i.id = t.id;
END;
GO

-- Un comentario o un evento nuevo "toca" el ticket (última actividad).
CREATE OR ALTER TRIGGER tickets.tg_ticket_comentario_toca ON tickets.ticket_comentario AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1 FROM inserted i
          JOIN seguridad.usuario_cliente uc ON uc.id = i.autor_cliente_id
          JOIN tickets.ticket t ON t.id = i.ticket_id
          JOIN clientes.sucursal s ON s.id = t.sucursal_id
         WHERE s.cliente_id <> uc.cliente_id)
        THROW 50013, 'El autor del comentario no pertenece al cliente del ticket.', 1;

    UPDATE t SET actualizado_en = SYSDATETIME()
      FROM tickets.ticket t
     WHERE t.id IN (SELECT ticket_id FROM inserted);
END;
GO
CREATE OR ALTER TRIGGER tickets.tg_ticket_evento_toca ON tickets.ticket_evento AFTER INSERT AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1 FROM inserted i
          JOIN seguridad.usuario_cliente uc ON uc.id = i.usuario_cliente_id
          JOIN tickets.ticket t ON t.id = i.ticket_id
          JOIN clientes.sucursal s ON s.id = t.sucursal_id
         WHERE s.cliente_id <> uc.cliente_id)
        THROW 50014, 'El autor del evento no pertenece al cliente del ticket.', 1;

    UPDATE t SET actualizado_en = SYSDATETIME()
      FROM tickets.ticket t
     WHERE t.id IN (SELECT ticket_id FROM inserted);
END;
GO

CREATE OR ALTER TRIGGER tickets.tg_ticket_adjunto_coherente ON tickets.ticket_adjunto AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1 FROM inserted i
          JOIN seguridad.usuario_cliente uc ON uc.id = i.creado_por_cliente
          JOIN tickets.ticket t ON t.id = i.ticket_id
          JOIN clientes.sucursal s ON s.id = t.sucursal_id
         WHERE s.cliente_id <> uc.cliente_id)
        THROW 50015, 'El autor del adjunto no pertenece al cliente del ticket.', 1;
END;
GO

CREATE OR ALTER TRIGGER tickets.tg_notificacion_coherente ON tickets.notificacion AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1 FROM inserted i
          JOIN seguridad.usuario_cliente uc ON uc.id = i.usuario_cliente_id
         WHERE uc.cliente_id <> i.cliente_id)
    OR EXISTS (
        SELECT 1 FROM inserted i
          JOIN tickets.ticket t ON t.id = i.ticket_id
          JOIN clientes.sucursal s ON s.id = t.sucursal_id
         WHERE s.cliente_id <> i.cliente_id)
        THROW 50016, 'La notificación mezcla datos de clientes distintos.', 1;
END;
GO

CREATE OR ALTER TRIGGER tickets.tg_usuario_sucursal_coherente ON tickets.usuario_sucursal AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1 FROM inserted i
          JOIN seguridad.usuario_cliente uc ON uc.id = i.usuario_cliente_id
          JOIN clientes.sucursal s ON s.id = i.sucursal_id
         WHERE s.cliente_id <> uc.cliente_id)
        THROW 50010, 'La sucursal no pertenece al cliente de la cuenta.', 1;
END;
GO

CREATE OR ALTER TRIGGER tickets.tg_equipo_actualizado ON tickets.equipo AFTER UPDATE AS
BEGIN
    SET NOCOUNT ON;
    UPDATE e SET actualizado_en = SYSDATETIME() FROM tickets.equipo e JOIN inserted i ON i.id = e.id;
END;
GO
CREATE OR ALTER TRIGGER tickets.tg_cotizacion_actualizado ON tickets.cotizacion AFTER UPDATE AS
BEGIN
    SET NOCOUNT ON;
    UPDATE c SET actualizado_en = SYSDATETIME() FROM tickets.cotizacion c JOIN inserted i ON i.id = c.id;
END;
GO
CREATE OR ALTER TRIGGER tickets.tg_despacho_actualizado ON tickets.despacho AFTER UPDATE AS
BEGIN
    SET NOCOUNT ON;
    UPDATE d SET actualizado_en = SYSDATETIME() FROM tickets.despacho d JOIN inserted i ON i.id = d.id;
END;
GO

/* =====================================================================
   8. VISTAS (lo que lee el portal). Todas llevan cliente_id: el portal
   SIEMPRE filtra por el cliente de la sesión.
   ===================================================================== */

-- Un ticket con todo resuelto para pintar la lista.
CREATE OR ALTER VIEW tickets.v_ticket AS
SELECT
    t.id,
    t.folio,
    s.cliente_id,
    t.sucursal_id,
    s.nombre                        AS sucursal,
    t.equipo_id,
    e.serie                         AS equipo_serie,
    e.modelo_codigo                 AS equipo_modelo,
    e.ubicacion                     AS equipo_ubicacion,
    tf.nombre                       AS tipo_falla,
    sc.nombre                       AS subcategoria,
    pr.nombre                       AS prioridad,
    es.codigo                       AS estado_codigo,
    es.nombre                       AS estado,
    es.abierto                      AS abierto,
    t.descripcion,
    t.ctx_enciende, t.ctx_alarma, t.ctx_reinicio, t.ctx_obras,
    t.contacto_nombre, t.contacto_cargo, t.contacto_telefono, t.contacto_horario,
    t.tecnico_id,
    tec.nombre_completo             AS tecnico,
    t.visita_id,
    t.creado_por,
    t.creado_por_cliente,
    t.creado_en,
    t.actualizado_en,
    t.asignado_en,
    t.resuelto_en,
    t.cerrado_en,
    t.valoracion,
    t.valorado_en,
    -- No cuenta los adjuntos de notas internas.
    (SELECT COUNT(*) FROM tickets.ticket_adjunto a
       LEFT JOIN tickets.ticket_comentario c ON c.id = a.comentario_id
      WHERE a.ticket_id = t.id AND a.activo = 1 AND ISNULL(c.interno, 0) = 0) AS adjuntos,
    DATEDIFF(HOUR, t.creado_en, COALESCE(t.resuelto_en, SYSDATETIME())) AS horas,
    pr.sla_horas,
    CASE WHEN DATEDIFF(HOUR, t.creado_en, COALESCE(t.resuelto_en, SYSDATETIME())) <= pr.sla_horas THEN 1 ELSE 0 END AS dentro_sla
FROM tickets.ticket t
JOIN clientes.sucursal s              ON s.id = t.sucursal_id
JOIN tickets.catalogo_tipo_falla tf   ON tf.codigo = t.tipo_falla_codigo
JOIN tickets.catalogo_prioridad pr    ON pr.codigo = t.prioridad_codigo
JOIN tickets.catalogo_estado es       ON es.codigo = t.estado_codigo
LEFT JOIN tickets.equipo e            ON e.id = t.equipo_id
LEFT JOIN tickets.catalogo_subcategoria sc ON sc.id = t.subcategoria_id
LEFT JOIN tecnico.tecnico tec         ON tec.id = t.tecnico_id
WHERE t.activo = 1;
GO

-- Comentarios que el CLIENTE puede ver (sin notas internas).
CREATE OR ALTER VIEW tickets.v_ticket_comentario_cliente AS
SELECT c.id, c.ticket_id, s.cliente_id, c.origen, c.autor_nombre, c.texto, c.creado_en
FROM tickets.ticket_comentario c
JOIN tickets.ticket t     ON t.id = c.ticket_id AND t.activo = 1
JOIN clientes.sucursal s  ON s.id = t.sucursal_id
WHERE c.interno = 0;
GO

-- Adjuntos que el CLIENTE puede ver (sin los de notas internas).
CREATE OR ALTER VIEW tickets.v_ticket_adjunto_cliente AS
SELECT a.id, a.ticket_id, s.cliente_id, a.comentario_id, a.nombre, a.mime, a.bytes, a.almacen_clave, a.creado_en
FROM tickets.ticket_adjunto a
JOIN tickets.ticket t     ON t.id = a.ticket_id AND t.activo = 1
JOIN clientes.sucursal s  ON s.id = t.sucursal_id
LEFT JOIN tickets.ticket_comentario c ON c.id = a.comentario_id
WHERE a.activo = 1 AND ISNULL(c.interno, 0) = 0;
GO

-- Cuentas de cliente con su alcance, para la pantalla Configuración.
CREATE OR ALTER VIEW tickets.v_usuario_cliente AS
SELECT
    u.id AS usuario_cliente_id,
    u.cliente_id,
    u.nombre,
    u.email,
    p.perfil,
    p.cargo,
    u.activo,
    u.ultimo_acceso_en,
    CASE WHEN p.perfil = 'CLIENTE_ADMIN' THEN N'Todas'
         ELSE COALESCE((SELECT STRING_AGG(CAST(s.nombre AS nvarchar(max)), N', ') WITHIN GROUP (ORDER BY s.nombre)
                          FROM tickets.usuario_sucursal us
                          JOIN clientes.sucursal s ON s.id = us.sucursal_id
                         WHERE us.usuario_cliente_id = u.id), N'Sin tiendas asignadas')
    END AS tiendas
FROM tickets.usuario_perfil p
JOIN seguridad.usuario_cliente u ON u.id = p.usuario_cliente_id;
GO

-- Creados y resueltos por mes.
CREATE OR ALTER VIEW tickets.v_estadistica_mes AS
SELECT cliente_id, mes,
       SUM(creados)   AS creados,
       SUM(resueltos) AS resueltos
FROM (
    SELECT s.cliente_id, DATEFROMPARTS(YEAR(t.creado_en), MONTH(t.creado_en), 1) AS mes, 1 AS creados, 0 AS resueltos
      FROM tickets.ticket t JOIN clientes.sucursal s ON s.id = t.sucursal_id
     WHERE t.activo = 1
    UNION ALL
    SELECT s.cliente_id, DATEFROMPARTS(YEAR(t.resuelto_en), MONTH(t.resuelto_en), 1), 0, 1
      FROM tickets.ticket t JOIN clientes.sucursal s ON s.id = t.sucursal_id
     WHERE t.activo = 1 AND t.resuelto_en IS NOT NULL
) m
GROUP BY cliente_id, mes;
GO

-- Tickets por tipo de falla (gráfico de torta).
CREATE OR ALTER VIEW tickets.v_estadistica_tipo_falla AS
SELECT s.cliente_id, tf.codigo, tf.nombre, tf.color, tf.orden, COUNT(*) AS tickets
FROM tickets.ticket t
JOIN clientes.sucursal s            ON s.id = t.sucursal_id
JOIN tickets.catalogo_tipo_falla tf ON tf.codigo = t.tipo_falla_codigo
WHERE t.activo = 1
GROUP BY s.cliente_id, tf.codigo, tf.nombre, tf.color, tf.orden;
GO

-- Ranking, cumplimiento de SLA y tiempo promedio por tienda.
CREATE OR ALTER VIEW tickets.v_estadistica_tienda AS
SELECT
    s.cliente_id,
    s.id                       AS sucursal_id,
    s.nombre                   AS sucursal,
    COUNT(*)                   AS tickets,
    SUM(CASE WHEN t.resuelto_en IS NOT NULL THEN 1 ELSE 0 END) AS resueltos,
    CAST(100.0 * SUM(CASE WHEN t.resuelto_en IS NOT NULL AND DATEDIFF(HOUR, t.creado_en, t.resuelto_en) <= pr.sla_horas THEN 1 ELSE 0 END)
          / NULLIF(SUM(CASE WHEN t.resuelto_en IS NOT NULL THEN 1 ELSE 0 END), 0) AS decimal(5,1)) AS cumplimiento_sla,
    AVG(CASE WHEN t.resuelto_en IS NOT NULL THEN DATEDIFF(HOUR, t.creado_en, t.resuelto_en) END) AS horas_promedio
FROM tickets.ticket t
JOIN clientes.sucursal s           ON s.id = t.sucursal_id
JOIN tickets.catalogo_prioridad pr ON pr.codigo = t.prioridad_codigo
WHERE t.activo = 1
GROUP BY s.cliente_id, s.id, s.nombre;
GO

/* =====================================================================
   9. DATOS DE LOS CATÁLOGOS (idempotente)
   ===================================================================== */
INSERT INTO tickets.catalogo_estado (codigo, nombre, orden, abierto)
SELECT v.codigo, v.nombre, v.orden, v.abierto
FROM (VALUES
    ('NUEVO',             N'Nuevo',             1, 1),
    ('ASIGNADO',          N'Asignado',          2, 1),
    ('EN_TERRENO',        N'En terreno',        3, 1),
    ('EN_ESPERA_CLIENTE', N'En espera cliente', 4, 1),
    ('RESUELTO',          N'Resuelto',          5, 0),
    ('CERRADO',           N'Cerrado',           6, 0)
) v(codigo, nombre, orden, abierto)
WHERE NOT EXISTS (SELECT 1 FROM tickets.catalogo_estado e WHERE e.codigo = v.codigo);
GO

INSERT INTO tickets.catalogo_prioridad (codigo, nombre, orden, sla_horas)
SELECT v.codigo, v.nombre, v.orden, v.sla
FROM (VALUES
    ('BAJA',    N'Baja',    1, 48),
    ('MEDIA',   N'Media',   2, 48),
    ('ALTA',    N'Alta',    3, 48),
    ('CRITICA', N'Crítica', 4, 48)
) v(codigo, nombre, orden, sla)
WHERE NOT EXISTS (SELECT 1 FROM tickets.catalogo_prioridad p WHERE p.codigo = v.codigo);
GO

INSERT INTO tickets.catalogo_tipo_falla (codigo, nombre, color, orden)
SELECT v.codigo, v.nombre, v.color, v.orden
FROM (VALUES
    ('CONECTIVIDAD',   N'Conectividad',          '#6050c4', 1),
    ('FALSA_ALARMA',   N'Falsa alarma',          '#4d86c0', 2),
    ('NO_DETECTA',     N'No detecta etiquetas',  '#c27d1c', 3),
    ('DANO_FISICO',    N'Daño físico',           '#d24e48', 4),
    ('ENERGIA',        N'Energía',               '#35905f', 5),
    ('SINCRONIZACION', N'Sincronización TX/RX',  '#8e83d6', 6),
    ('OTROS',          N'Otros',                 '#7f7968', 7)
) v(codigo, nombre, color, orden)
WHERE NOT EXISTS (SELECT 1 FROM tickets.catalogo_tipo_falla f WHERE f.codigo = v.codigo);
GO

INSERT INTO tickets.catalogo_subcategoria (tipo_falla_codigo, nombre)
SELECT v.tipo, v.nombre
FROM (VALUES
    ('CONECTIVIDAD',   N'Sin señal Ethernet'),
    ('CONECTIVIDAD',   N'Sin señal WiFi'),
    ('CONECTIVIDAD',   N'Puerto 8810 bloqueado'),
    ('CONECTIVIDAD',   N'IP duplicada'),
    ('FALSA_ALARMA',   N'Alarma sin mercadería'),
    ('FALSA_ALARMA',   N'Interferencia de equipos'),
    ('FALSA_ALARMA',   N'Etiqueta mal desactivada'),
    ('NO_DETECTA',     N'Solo etiquetas duras'),
    ('NO_DETECTA',     N'Solo etiquetas blandas'),
    ('NO_DETECTA',     N'Alcance reducido'),
    ('DANO_FISICO',    N'Carcasa suelta o rota'),
    ('DANO_FISICO',    N'Golpe de carro o vehículo'),
    ('DANO_FISICO',    N'Cableado expuesto'),
    ('ENERGIA',        N'No enciende'),
    ('ENERGIA',        N'Se reinicia solo'),
    ('ENERGIA',        N'Transformador dañado'),
    ('SINCRONIZACION', N'Pórtico desalineado'),
    ('SINCRONIZACION', N'Fuera de fase'),
    ('SINCRONIZACION', N'Cambio de ubicación'),
    ('OTROS',          N'Consulta técnica'),
    ('OTROS',          N'Capacitación'),
    ('OTROS',          N'Traslado de equipo')
) v(tipo, nombre)
WHERE NOT EXISTS (SELECT 1 FROM tickets.catalogo_subcategoria s WHERE s.tipo_falla_codigo = v.tipo AND s.nombre = v.nombre);
GO

INSERT INTO tickets.catalogo_modelo_equipo (codigo)
SELECT v.codigo
FROM (VALUES ('SD-8088'), ('SD-601'), ('SD-602'), ('RF4210 TX'), ('RF4210 RX')) v(codigo)
WHERE NOT EXISTS (SELECT 1 FROM tickets.catalogo_modelo_equipo m WHERE m.codigo = v.codigo);
GO

IF NOT EXISTS (SELECT 1 FROM tickets.schema_version WHERE version = 1)
    INSERT INTO tickets.schema_version (version, descripcion)
    VALUES (1, N'Esquema inicial del portal de tickets sobre DMC_Core');
GO

/* =====================================================================
   10. VERIFICACIÓN: lo que debe haber al terminar
   ===================================================================== */
SELECT
    (SELECT COUNT(*) FROM sys.tables     WHERE schema_id = SCHEMA_ID(N'tickets')) AS tablas,          -- 19
    (SELECT COUNT(*) FROM sys.views      WHERE schema_id = SCHEMA_ID(N'tickets')) AS vistas,          -- 7
    (SELECT COUNT(*) FROM sys.triggers   WHERE parent_id IN (SELECT object_id FROM sys.tables WHERE schema_id = SCHEMA_ID(N'tickets'))) AS triggers,  -- 9
    (SELECT COUNT(*) FROM sys.procedures WHERE schema_id = SCHEMA_ID(N'tickets')) AS procedimientos,  -- 1
    (SELECT COUNT(*) FROM sys.foreign_keys WHERE schema_id = SCHEMA_ID(N'tickets') AND is_not_trusted = 0) AS fks,  -- 35
    (SELECT MAX(version) FROM tickets.schema_version) AS version_esquema;                              -- 1
GO
