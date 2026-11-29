/* =====================================================================
   Portal Tickets DMC · esquema de la base de datos — SQL Server 2022
   Archivo 1 de 2: objetos (esquema, tablas, índices, triggers, vistas,
   procedimiento del folio y catálogos). Los permisos del login de la
   aplicación están en 002_tickets_permisos.sql.

   QUÉ HACE
   Crea el esquema propio del portal (por defecto `tickets`) con todo lo que
   hoy no tiene tabla: tickets, comentarios, línea de tiempo, adjuntos, equipos
   instalados, cotizaciones, despachos, credenciales de locales, notificaciones
   y el vínculo cuenta → cliente/sucursal. NO modifica ninguna tabla de
   sys_tecnicos: solo las referencia con FK (clientes.sucursal, seguridad.usuario,
   tecnico.tecnico, tecnico.visita).

   ES IDEMPOTENTE: se puede correr de nuevo sin romper nada ni duplicar filas.

   USO (modo SQLCMD; en SSMS: Consulta > Modo SQLCMD)
   Los 4 nombres de esquema son OBLIGATORIOS (-v). Producción convive con dos
   bases, así que se eligen al correr, no en el archivo:

     DMC_Core (esquemas separados):
       sqlcmd -S <host>,<puerto> -d DMC_Core -U <usuario_migraciones> -P <clave> -b -I -f 65001 ^
         -v SCHEMA_TICKETS=tickets SCHEMA_TECNICO=tecnico SCHEMA_CLIENTES=clientes SCHEMA_SEGURIDAD=seguridad ^
         -i sql/001_tickets_esquema.sql

     DMC_Contingencia (todo en dmc):
       sqlcmd -S <host>,<puerto> -d DMC_Contingencia -U <usuario_migraciones> -P <clave> -b -I -f 65001 ^
         -v SCHEMA_TICKETS=tickets SCHEMA_TECNICO=dmc SCHEMA_CLIENTES=dmc SCHEMA_SEGURIDAD=dmc ^
         -i sql/001_tickets_esquema.sql

   Banderas que importan: -b (aborta y devuelve error ante el primer fallo),
   -I (QUOTED_IDENTIFIER ON: los índices filtrados lo exigen) y -f 65001 (el
   archivo está en UTF-8; sin esto las tildes se guardan mal. El script lo
   comprueba y se detiene si pasa).

   Debe correr con una cuenta que pueda hacer DDL (db_ddladmin o dueño), NO con
   la cuenta de la aplicación.
   Convenciones: singular, snake_case, pk_/uq_/ck_/fk_/ix_/df_/tg_, igual que
   sys_tecnicos (sql/dmc_contingencia_sqlserver.sql).
   ===================================================================== */

SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

/* ---------------------------------------------------------------------
   0. COMPROBACIONES PREVIAS (abortan antes de crear nada)
   --------------------------------------------------------------------- */
-- La codificación: si el archivo no se leyó como UTF-8, esta comparación falla.
IF N'ñ' <> NCHAR(241) OR N'í' <> NCHAR(237)
    THROW 50001, 'El archivo no se leyó como UTF-8: vuelve a correr con sqlcmd -f 65001.', 1;
GO

-- Las tablas de sys_tecnicos a las que apuntan las FK tienen que existir ya.
IF OBJECT_ID(N'$(SCHEMA_CLIENTES).sucursal', N'U') IS NULL
    THROW 50002, 'No existe $(SCHEMA_CLIENTES).sucursal: revisa -v SCHEMA_CLIENTES y que estés en la base correcta.', 1;
IF OBJECT_ID(N'$(SCHEMA_SEGURIDAD).usuario', N'U') IS NULL
    THROW 50003, 'No existe $(SCHEMA_SEGURIDAD).usuario: revisa -v SCHEMA_SEGURIDAD.', 1;
IF OBJECT_ID(N'$(SCHEMA_CLIENTES).cliente', N'U') IS NULL
    THROW 50004, 'No existe $(SCHEMA_CLIENTES).cliente: revisa -v SCHEMA_CLIENTES.', 1;
IF OBJECT_ID(N'$(SCHEMA_TECNICO).tecnico', N'U') IS NULL OR OBJECT_ID(N'$(SCHEMA_TECNICO).visita', N'U') IS NULL
    THROW 50005, 'No existen $(SCHEMA_TECNICO).tecnico / visita: revisa -v SCHEMA_TECNICO.', 1;
GO

IF SCHEMA_ID(N'$(SCHEMA_TICKETS)') IS NULL EXEC (N'CREATE SCHEMA $(SCHEMA_TICKETS)');
GO

/* =====================================================================
   1. CATÁLOGOS
   Los nombres son los que ve el usuario; el `codigo` es el que guardan las FK.
   ===================================================================== */

-- Estados del ticket. `abierto = 0` los saca de "tickets abiertos".
IF OBJECT_ID(N'$(SCHEMA_TICKETS).catalogo_estado', N'U') IS NULL
CREATE TABLE $(SCHEMA_TICKETS).catalogo_estado (
    codigo   varchar(20)   NOT NULL,
    nombre   nvarchar(40)  NOT NULL,
    orden    tinyint       NOT NULL,
    abierto  bit           NOT NULL,
    CONSTRAINT pk_catalogo_estado        PRIMARY KEY (codigo),
    CONSTRAINT uq_catalogo_estado_nombre UNIQUE (nombre)
);
GO

-- Prioridades y su plazo de resolución (SLA, en horas). Hoy todas valen 48 h,
-- que es lo que usa el portal (SLA_HORAS en lib/catalogos.ts).
IF OBJECT_ID(N'$(SCHEMA_TICKETS).catalogo_prioridad', N'U') IS NULL
CREATE TABLE $(SCHEMA_TICKETS).catalogo_prioridad (
    codigo     varchar(10)   NOT NULL,
    nombre     nvarchar(20)  NOT NULL,
    orden      tinyint       NOT NULL,
    sla_horas  smallint      NOT NULL CONSTRAINT df_catalogo_prioridad_sla DEFAULT (48),
    CONSTRAINT pk_catalogo_prioridad        PRIMARY KEY (codigo),
    CONSTRAINT uq_catalogo_prioridad_nombre UNIQUE (nombre),
    CONSTRAINT ck_catalogo_prioridad_sla    CHECK (sla_horas > 0)
);
GO

IF OBJECT_ID(N'$(SCHEMA_TICKETS).catalogo_tipo_falla', N'U') IS NULL
CREATE TABLE $(SCHEMA_TICKETS).catalogo_tipo_falla (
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

IF OBJECT_ID(N'$(SCHEMA_TICKETS).catalogo_subcategoria', N'U') IS NULL
CREATE TABLE $(SCHEMA_TICKETS).catalogo_subcategoria (
    id               int           IDENTITY(1,1) NOT NULL,
    tipo_falla_codigo varchar(30)  NOT NULL,
    nombre           nvarchar(60)  NOT NULL,
    activo           bit           NOT NULL CONSTRAINT df_catalogo_subcategoria_activo DEFAULT (1),
    CONSTRAINT pk_catalogo_subcategoria        PRIMARY KEY (id),
    CONSTRAINT uq_catalogo_subcategoria_nombre UNIQUE (tipo_falla_codigo, nombre),
    CONSTRAINT fk_catalogo_subcategoria_tipo   FOREIGN KEY (tipo_falla_codigo) REFERENCES $(SCHEMA_TICKETS).catalogo_tipo_falla (codigo)
);
GO

IF OBJECT_ID(N'$(SCHEMA_TICKETS).catalogo_modelo_equipo', N'U') IS NULL
CREATE TABLE $(SCHEMA_TICKETS).catalogo_modelo_equipo (
    codigo  varchar(20)  NOT NULL,            -- SD-8088, RF4210 TX…
    activo  bit          NOT NULL CONSTRAINT df_catalogo_modelo_equipo_activo DEFAULT (1),
    CONSTRAINT pk_catalogo_modelo_equipo PRIMARY KEY (codigo)
);
GO

/* =====================================================================
   2. EQUIPOS INSTALADOS (pantalla Equipos y tienda)
   ===================================================================== */
IF OBJECT_ID(N'$(SCHEMA_TICKETS).equipo', N'U') IS NULL
BEGIN
    CREATE TABLE $(SCHEMA_TICKETS).equipo (
        id                  bigint        IDENTITY(1,1) NOT NULL,
        sucursal_id         bigint        NOT NULL,
        serie               varchar(40)   NOT NULL,
        modelo_codigo       varchar(20)   NOT NULL,
        ubicacion           nvarchar(80)  NOT NULL,           -- "Pórtico entrada principal"
        en_linea            bit           NOT NULL CONSTRAINT df_equipo_en_linea DEFAULT (1),
        ultima_senal_en     datetime2(0)  NULL,                -- último latido recibido
        fecha_instalacion   date          NULL,
        ultima_mantencion   date          NULL,
        activo              bit           NOT NULL CONSTRAINT df_equipo_activo DEFAULT (1),
        motivo_inactivo     nvarchar(400) NULL,                -- obligatorio si activo = 0 (como en sys_tecnicos)
        creado_en           datetime2(0)  NOT NULL CONSTRAINT df_equipo_creado DEFAULT (SYSDATETIME()),
        actualizado_en      datetime2(0)  NOT NULL CONSTRAINT df_equipo_actualizado DEFAULT (SYSDATETIME()),
        CONSTRAINT pk_equipo             PRIMARY KEY (id),
        CONSTRAINT uq_equipo_serie       UNIQUE (serie),
        CONSTRAINT uq_equipo_id_sucursal UNIQUE (id, sucursal_id),   -- destino de la FK compuesta del ticket
        CONSTRAINT fk_equipo_sucursal    FOREIGN KEY (sucursal_id)   REFERENCES $(SCHEMA_CLIENTES).sucursal (id),
        CONSTRAINT fk_equipo_modelo      FOREIGN KEY (modelo_codigo) REFERENCES $(SCHEMA_TICKETS).catalogo_modelo_equipo (codigo),
        CONSTRAINT ck_equipo_motivo_inactivo CHECK (
            activo = 1 OR (motivo_inactivo IS NOT NULL AND LEN(LTRIM(RTRIM(motivo_inactivo))) > 0))
    );
    CREATE INDEX ix_equipo_sucursal ON $(SCHEMA_TICKETS).equipo (sucursal_id) WHERE activo = 1;
END;
GO

/* =====================================================================
   3. TICKETS
   ===================================================================== */

-- Contador de folios por año: TKT-2026-0001 vuelve a 0001 cada 1 de enero.
-- Lo avanza sp_siguiente_folio_ticket; nadie más debe tocarlo.
IF OBJECT_ID(N'$(SCHEMA_TICKETS).ticket_contador', N'U') IS NULL
CREATE TABLE $(SCHEMA_TICKETS).ticket_contador (
    anio    smallint  NOT NULL,
    ultimo  int       NOT NULL CONSTRAINT df_ticket_contador_ultimo DEFAULT (0),
    CONSTRAINT pk_ticket_contador PRIMARY KEY (anio),
    CONSTRAINT ck_ticket_contador CHECK (ultimo BETWEEN 0 AND 9999)    -- el folio lleva 4 dígitos
);
GO

IF OBJECT_ID(N'$(SCHEMA_TICKETS).ticket', N'U') IS NULL
BEGIN
    CREATE TABLE $(SCHEMA_TICKETS).ticket (
        id                  bigint         IDENTITY(1,1) NOT NULL,
        -- Lo entrega sp_siguiente_folio_ticket al crear el ticket (formato TKT-AAAA-NNNN).
        folio               varchar(16)    NOT NULL,
        -- El cliente NO se guarda aquí: sale de la sucursal, así no puede quedar
        -- un ticket de un cliente apuntando a la tienda de otro.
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
        visita_id           bigint         NULL,              -- la visita que atiende el ticket, si la hay
        creado_por          bigint         NOT NULL,          -- seguridad.usuario (cliente o DMC)
        creado_en           datetime2(0)   NOT NULL CONSTRAINT df_ticket_creado DEFAULT (SYSDATETIME()),
        actualizado_en      datetime2(0)   NOT NULL CONSTRAINT df_ticket_actualizado DEFAULT (SYSDATETIME()),
        asignado_en         datetime2(0)   NULL,
        resuelto_en         datetime2(0)   NULL,              -- lo fija tg_ticket al pasar a Resuelto/Cerrado
        cerrado_en          datetime2(0)   NULL,
        valoracion          tinyint        NULL,              -- 1 a 5, la pone el cliente
        valorado_en         datetime2(0)   NULL,
        -- Borrado lógico: un ticket no se borra (igual que las visitas).
        activo              bit            NOT NULL CONSTRAINT df_ticket_activo DEFAULT (1),
        CONSTRAINT pk_ticket           PRIMARY KEY (id),
        CONSTRAINT uq_ticket_folio     UNIQUE (folio),
        CONSTRAINT fk_ticket_sucursal  FOREIGN KEY (sucursal_id)       REFERENCES $(SCHEMA_CLIENTES).sucursal (id),
        -- Compuesta: el equipo tiene que ser de la MISMA sucursal del ticket.
        CONSTRAINT fk_ticket_equipo    FOREIGN KEY (equipo_id, sucursal_id) REFERENCES $(SCHEMA_TICKETS).equipo (id, sucursal_id),
        CONSTRAINT fk_ticket_tipo      FOREIGN KEY (tipo_falla_codigo) REFERENCES $(SCHEMA_TICKETS).catalogo_tipo_falla (codigo),
        CONSTRAINT fk_ticket_subcat    FOREIGN KEY (subcategoria_id)   REFERENCES $(SCHEMA_TICKETS).catalogo_subcategoria (id),
        CONSTRAINT fk_ticket_prioridad FOREIGN KEY (prioridad_codigo)  REFERENCES $(SCHEMA_TICKETS).catalogo_prioridad (codigo),
        CONSTRAINT fk_ticket_estado    FOREIGN KEY (estado_codigo)     REFERENCES $(SCHEMA_TICKETS).catalogo_estado (codigo),
        CONSTRAINT fk_ticket_tecnico   FOREIGN KEY (tecnico_id)        REFERENCES $(SCHEMA_TECNICO).tecnico (id),
        CONSTRAINT fk_ticket_visita    FOREIGN KEY (visita_id)         REFERENCES $(SCHEMA_TECNICO).visita (id),
        CONSTRAINT fk_ticket_creado_por FOREIGN KEY (creado_por)       REFERENCES $(SCHEMA_SEGURIDAD).usuario (id),
        CONSTRAINT ck_ticket_folio      CHECK (folio LIKE 'TKT-[0-9][0-9][0-9][0-9]-[0-9][0-9][0-9][0-9]'),
        CONSTRAINT ck_ticket_valoracion CHECK (valoracion IS NULL OR valoracion BETWEEN 1 AND 5),
        CONSTRAINT ck_ticket_descripcion CHECK (LEN(LTRIM(RTRIM(descripcion))) >= 12),     -- mismo mínimo que el formulario
        CONSTRAINT ck_ticket_ctx_enciende CHECK (ctx_enciende IS NULL OR ctx_enciende IN (N'Sí', N'No', N'Intermitente')),
        CONSTRAINT ck_ticket_ctx_alarma   CHECK (ctx_alarma   IS NULL OR ctx_alarma   IN (N'Sí', N'No', N'Solo en horario punta')),
        CONSTRAINT ck_ticket_ctx_reinicio CHECK (ctx_reinicio IS NULL OR ctx_reinicio IN (N'Sí, sin cambios', N'Sí, mejoró un rato', N'No')),
        CONSTRAINT ck_ticket_ctx_obras    CHECK (ctx_obras    IS NULL OR ctx_obras    IN (N'Sí', N'No', N'Hubo corte de energía'))
    );
    CREATE INDEX ix_ticket_sucursal  ON $(SCHEMA_TICKETS).ticket (sucursal_id, creado_en DESC) INCLUDE (estado_codigo, prioridad_codigo, tipo_falla_codigo);
    CREATE INDEX ix_ticket_estado    ON $(SCHEMA_TICKETS).ticket (estado_codigo, creado_en DESC) WHERE activo = 1;
    CREATE INDEX ix_ticket_creado    ON $(SCHEMA_TICKETS).ticket (creado_en DESC) WHERE activo = 1;
    CREATE INDEX ix_ticket_tecnico   ON $(SCHEMA_TICKETS).ticket (tecnico_id, estado_codigo) WHERE tecnico_id IS NOT NULL;
    CREATE INDEX ix_ticket_equipo    ON $(SCHEMA_TICKETS).ticket (equipo_id) WHERE equipo_id IS NOT NULL;
    CREATE INDEX ix_ticket_visita    ON $(SCHEMA_TICKETS).ticket (visita_id) WHERE visita_id IS NOT NULL;
    CREATE INDEX ix_ticket_creado_por ON $(SCHEMA_TICKETS).ticket (creado_por);
END;
GO

-- Línea de tiempo del ticket. Solo se agrega. `tipo` son las mismas claves que
-- pinta la interfaz: crea, asig, nota, visita, est, res, cierre.
IF OBJECT_ID(N'$(SCHEMA_TICKETS).ticket_evento', N'U') IS NULL
BEGIN
    CREATE TABLE $(SCHEMA_TICKETS).ticket_evento (
        id          bigint         IDENTITY(1,1) NOT NULL,
        ticket_id   bigint         NOT NULL,
        tipo        varchar(8)     NOT NULL,
        titulo      nvarchar(200)  NOT NULL,              -- "Ticket asignado a Iván Reyes"
        autor       nvarchar(160)  NOT NULL,              -- quién lo hizo, como se muestra
        usuario_id  bigint         NULL,
        creado_en   datetime2(0)   NOT NULL CONSTRAINT df_ticket_evento_creado DEFAULT (SYSDATETIME()),
        CONSTRAINT pk_ticket_evento         PRIMARY KEY (id),
        CONSTRAINT fk_ticket_evento_ticket  FOREIGN KEY (ticket_id)  REFERENCES $(SCHEMA_TICKETS).ticket (id),
        CONSTRAINT fk_ticket_evento_usuario FOREIGN KEY (usuario_id) REFERENCES $(SCHEMA_SEGURIDAD).usuario (id),
        CONSTRAINT ck_ticket_evento_tipo    CHECK (tipo IN ('crea', 'asig', 'nota', 'visita', 'est', 'res', 'cierre'))
    );
    CREATE INDEX ix_ticket_evento_ticket ON $(SCHEMA_TICKETS).ticket_evento (ticket_id, id);
END;
GO

-- Comentarios. `interno = 1` son notas del personal de DMC que el cliente NO
-- debe ver: toda lectura del portal de clientes pasa por v_ticket_comentario_cliente.
IF OBJECT_ID(N'$(SCHEMA_TICKETS).ticket_comentario', N'U') IS NULL
BEGIN
    CREATE TABLE $(SCHEMA_TICKETS).ticket_comentario (
        id                bigint         IDENTITY(1,1) NOT NULL,
        ticket_id         bigint         NOT NULL,
        origen            varchar(12)    NOT NULL,         -- Cliente | Soporte DMC
        autor_usuario_id  bigint         NULL,
        autor_nombre      nvarchar(160)  NOT NULL,
        texto             nvarchar(2000) NOT NULL,
        interno           bit            NOT NULL CONSTRAINT df_ticket_comentario_interno DEFAULT (0),
        creado_en         datetime2(0)   NOT NULL CONSTRAINT df_ticket_comentario_creado DEFAULT (SYSDATETIME()),
        CONSTRAINT pk_ticket_comentario         PRIMARY KEY (id),
        CONSTRAINT fk_ticket_comentario_ticket  FOREIGN KEY (ticket_id)        REFERENCES $(SCHEMA_TICKETS).ticket (id),
        CONSTRAINT fk_ticket_comentario_usuario FOREIGN KEY (autor_usuario_id) REFERENCES $(SCHEMA_SEGURIDAD).usuario (id),
        CONSTRAINT ck_ticket_comentario_origen  CHECK (origen IN ('CLIENTE', 'SOPORTE_DMC')),
        CONSTRAINT ck_ticket_comentario_texto   CHECK (LEN(LTRIM(RTRIM(texto))) > 0),
        -- Una nota interna solo la escribe DMC.
        CONSTRAINT ck_ticket_comentario_interno CHECK (interno = 0 OR origen = 'SOPORTE_DMC')
    );
    CREATE INDEX ix_ticket_comentario_ticket ON $(SCHEMA_TICKETS).ticket_comentario (ticket_id, id);
END;
GO

-- Adjuntos (fotos y videos). Aquí va solo el REGISTRO: el archivo vive en el
-- almacenamiento de objetos y `almacen_clave` es su ruta. Mismos límites que
-- lib/validacion/tickets.ts: JPG, PNG o MP4, hasta 25 MB y 6 por ticket.
IF OBJECT_ID(N'$(SCHEMA_TICKETS).ticket_adjunto', N'U') IS NULL
BEGIN
    CREATE TABLE $(SCHEMA_TICKETS).ticket_adjunto (
        id             bigint         IDENTITY(1,1) NOT NULL,
        ticket_id      bigint         NOT NULL,
        comentario_id  bigint         NULL,               -- NULL = adjunto de la solicitud original
        nombre         nvarchar(200)  NOT NULL,
        mime           varchar(40)    NOT NULL,
        bytes          int            NOT NULL,
        almacen_clave  nvarchar(400)  NULL,               -- NULL mientras la subida no termina
        creado_por     bigint         NULL,
        creado_en      datetime2(0)   NOT NULL CONSTRAINT df_ticket_adjunto_creado DEFAULT (SYSDATETIME()),
        activo         bit            NOT NULL CONSTRAINT df_ticket_adjunto_activo DEFAULT (1),
        CONSTRAINT pk_ticket_adjunto            PRIMARY KEY (id),
        CONSTRAINT fk_ticket_adjunto_ticket     FOREIGN KEY (ticket_id)     REFERENCES $(SCHEMA_TICKETS).ticket (id),
        CONSTRAINT fk_ticket_adjunto_comentario FOREIGN KEY (comentario_id) REFERENCES $(SCHEMA_TICKETS).ticket_comentario (id),
        CONSTRAINT fk_ticket_adjunto_usuario    FOREIGN KEY (creado_por)    REFERENCES $(SCHEMA_SEGURIDAD).usuario (id),
        CONSTRAINT ck_ticket_adjunto_mime       CHECK (mime IN ('image/jpeg', 'image/png', 'video/mp4')),
        CONSTRAINT ck_ticket_adjunto_bytes      CHECK (bytes BETWEEN 1 AND 26214400)
    );
    CREATE INDEX ix_ticket_adjunto_ticket ON $(SCHEMA_TICKETS).ticket_adjunto (ticket_id) WHERE activo = 1;
END;
GO

/* =====================================================================
   4. COTIZACIONES, DESPACHOS Y CREDENCIALES DE LOCALES
   ===================================================================== */

-- Cotizaciones que ve el cliente. `estado` es texto libre a propósito: los
-- estados reales los define quien las emite (sys_cot) y no están confirmados.
IF OBJECT_ID(N'$(SCHEMA_TICKETS).cotizacion', N'U') IS NULL
BEGIN
    CREATE TABLE $(SCHEMA_TICKETS).cotizacion (
        id           bigint         IDENTITY(1,1) NOT NULL,
        codigo       varchar(30)    NOT NULL,
        sucursal_id  bigint         NOT NULL,
        ticket_id    bigint         NULL,
        fecha        date           NOT NULL,
        monto        decimal(14,2)  NOT NULL,
        estado       nvarchar(30)   NOT NULL,
        creado_en    datetime2(0)   NOT NULL CONSTRAINT df_cotizacion_creado DEFAULT (SYSDATETIME()),
        actualizado_en datetime2(0) NOT NULL CONSTRAINT df_cotizacion_actualizado DEFAULT (SYSDATETIME()),
        activo       bit            NOT NULL CONSTRAINT df_cotizacion_activo DEFAULT (1),
        CONSTRAINT pk_cotizacion          PRIMARY KEY (id),
        CONSTRAINT uq_cotizacion_codigo   UNIQUE (codigo),
        CONSTRAINT fk_cotizacion_sucursal FOREIGN KEY (sucursal_id) REFERENCES $(SCHEMA_CLIENTES).sucursal (id),
        CONSTRAINT fk_cotizacion_ticket   FOREIGN KEY (ticket_id)   REFERENCES $(SCHEMA_TICKETS).ticket (id),
        CONSTRAINT ck_cotizacion_monto    CHECK (monto >= 0)
    );
    CREATE INDEX ix_cotizacion_sucursal ON $(SCHEMA_TICKETS).cotizacion (sucursal_id, fecha DESC) WHERE activo = 1;
    CREATE INDEX ix_cotizacion_ticket   ON $(SCHEMA_TICKETS).cotizacion (ticket_id) WHERE ticket_id IS NOT NULL;
END;
GO

-- Despachos y guías. Igual que cotizacion: el estado no está confirmado.
IF OBJECT_ID(N'$(SCHEMA_TICKETS).despacho', N'U') IS NULL
BEGIN
    CREATE TABLE $(SCHEMA_TICKETS).despacho (
        id           bigint         IDENTITY(1,1) NOT NULL,
        codigo       varchar(30)    NOT NULL,
        sucursal_id  bigint         NOT NULL,
        ticket_id    bigint         NULL,
        fecha        date           NOT NULL,
        estado       nvarchar(30)   NOT NULL,
        numero_guia  varchar(30)    NULL,
        creado_en    datetime2(0)   NOT NULL CONSTRAINT df_despacho_creado DEFAULT (SYSDATETIME()),
        actualizado_en datetime2(0) NOT NULL CONSTRAINT df_despacho_actualizado DEFAULT (SYSDATETIME()),
        activo       bit            NOT NULL CONSTRAINT df_despacho_activo DEFAULT (1),
        CONSTRAINT pk_despacho          PRIMARY KEY (id),
        CONSTRAINT uq_despacho_codigo   UNIQUE (codigo),
        CONSTRAINT fk_despacho_sucursal FOREIGN KEY (sucursal_id) REFERENCES $(SCHEMA_CLIENTES).sucursal (id),
        CONSTRAINT fk_despacho_ticket   FOREIGN KEY (ticket_id)   REFERENCES $(SCHEMA_TICKETS).ticket (id)
    );
    CREATE INDEX ix_despacho_sucursal ON $(SCHEMA_TICKETS).despacho (sucursal_id, fecha DESC) WHERE activo = 1;
    CREATE INDEX ix_despacho_ticket   ON $(SCHEMA_TICKETS).despacho (ticket_id) WHERE ticket_id IS NOT NULL;
END;
GO

-- Credenciales de acceso a los sistemas de cada local. El valor se guarda CIFRADO
-- por la aplicación (AES-256-GCM, clave en una variable de entorno, nunca en la
-- base) y el login del portal NO tiene permiso de lectura sobre esa columna
-- (ver 002_tickets_permisos.sql): la pantalla solo muestra sistema y usuario.
IF OBJECT_ID(N'$(SCHEMA_TICKETS).credencial_local', N'U') IS NULL
BEGIN
    CREATE TABLE $(SCHEMA_TICKETS).credencial_local (
        id               bigint          IDENTITY(1,1) NOT NULL,
        sucursal_id      bigint          NOT NULL,
        sistema          nvarchar(80)    NOT NULL,
        usuario          nvarchar(120)   NOT NULL,
        secreto_cifrado  varbinary(1024) NOT NULL,
        actualizada_en   datetime2(0)    NOT NULL CONSTRAINT df_credencial_local_actualizada DEFAULT (SYSDATETIME()),
        creado_en        datetime2(0)    NOT NULL CONSTRAINT df_credencial_local_creado DEFAULT (SYSDATETIME()),
        activo           bit             NOT NULL CONSTRAINT df_credencial_local_activo DEFAULT (1),
        CONSTRAINT pk_credencial_local          PRIMARY KEY (id),
        CONSTRAINT uq_credencial_local          UNIQUE (sucursal_id, sistema, usuario),
        CONSTRAINT fk_credencial_local_sucursal FOREIGN KEY (sucursal_id) REFERENCES $(SCHEMA_CLIENTES).sucursal (id)
    );
END;
GO

/* =====================================================================
   5. CUENTAS DE CLIENTE Y NOTIFICACIONES
   ===================================================================== */

-- Vínculo cuenta → cliente. Una cuenta de seguridad.usuario es de cliente si tiene
-- fila aquí. No se toca seguridad.usuario_rol (solo admite ADMIN/COORDINADOR/TECNICO):
-- el perfil del portal vive en esta tabla y tiene las mismas claves que RolPortal.
IF OBJECT_ID(N'$(SCHEMA_TICKETS).usuario_cliente', N'U') IS NULL
BEGIN
    CREATE TABLE $(SCHEMA_TICKETS).usuario_cliente (
        usuario_id  bigint        NOT NULL,
        cliente_id  bigint        NOT NULL,
        perfil      varchar(20)   NOT NULL,
        cargo       nvarchar(80)  NULL,                   -- "Jefa de prevención de pérdidas"
        creado_en   datetime2(0)  NOT NULL CONSTRAINT df_usuario_cliente_creado DEFAULT (SYSDATETIME()),
        CONSTRAINT pk_usuario_cliente         PRIMARY KEY (usuario_id),
        CONSTRAINT fk_usuario_cliente_usuario FOREIGN KEY (usuario_id) REFERENCES $(SCHEMA_SEGURIDAD).usuario (id),
        CONSTRAINT fk_usuario_cliente_cliente FOREIGN KEY (cliente_id) REFERENCES $(SCHEMA_CLIENTES).cliente (id),
        CONSTRAINT ck_usuario_cliente_perfil  CHECK (perfil IN ('CLIENTE_ADMIN', 'CLIENTE_TIENDA', 'CLIENTE_OPERACIONES'))
    );
    CREATE INDEX ix_usuario_cliente_cliente ON $(SCHEMA_TICKETS).usuario_cliente (cliente_id);
END;
GO

-- Tiendas que ve una cuenta. CLIENTE_ADMIN ve todas las de su cliente (sin filas
-- aquí); los demás perfiles ven solo las que se les asignan.
IF OBJECT_ID(N'$(SCHEMA_TICKETS).usuario_sucursal', N'U') IS NULL
BEGIN
    CREATE TABLE $(SCHEMA_TICKETS).usuario_sucursal (
        usuario_id   bigint        NOT NULL,
        sucursal_id  bigint        NOT NULL,
        creado_en    datetime2(0)  NOT NULL CONSTRAINT df_usuario_sucursal_creado DEFAULT (SYSDATETIME()),
        CONSTRAINT pk_usuario_sucursal          PRIMARY KEY (usuario_id, sucursal_id),
        CONSTRAINT fk_usuario_sucursal_usuario  FOREIGN KEY (usuario_id)  REFERENCES $(SCHEMA_TICKETS).usuario_cliente (usuario_id),
        CONSTRAINT fk_usuario_sucursal_sucursal FOREIGN KEY (sucursal_id) REFERENCES $(SCHEMA_CLIENTES).sucursal (id)
    );
    CREATE INDEX ix_usuario_sucursal_sucursal ON $(SCHEMA_TICKETS).usuario_sucursal (sucursal_id);
END;
GO

-- Campanita de notificaciones. `usuario_id` NULL = para todo el cliente.
IF OBJECT_ID(N'$(SCHEMA_TICKETS).notificacion', N'U') IS NULL
BEGIN
    CREATE TABLE $(SCHEMA_TICKETS).notificacion (
        id          bigint         IDENTITY(1,1) NOT NULL,
        cliente_id  bigint         NOT NULL,
        usuario_id  bigint         NULL,
        ticket_id   bigint         NULL,
        tipo        varchar(20)    NOT NULL,
        texto       nvarchar(300)  NOT NULL,
        creado_en   datetime2(0)   NOT NULL CONSTRAINT df_notificacion_creado DEFAULT (SYSDATETIME()),
        CONSTRAINT pk_notificacion         PRIMARY KEY (id),
        CONSTRAINT fk_notificacion_cliente FOREIGN KEY (cliente_id) REFERENCES $(SCHEMA_CLIENTES).cliente (id),
        CONSTRAINT fk_notificacion_usuario FOREIGN KEY (usuario_id) REFERENCES $(SCHEMA_SEGURIDAD).usuario (id),
        CONSTRAINT fk_notificacion_ticket  FOREIGN KEY (ticket_id)  REFERENCES $(SCHEMA_TICKETS).ticket (id),
        CONSTRAINT ck_notificacion_tipo    CHECK (tipo IN ('ticket_creado', 'ticket_asignado', 'ticket_estado', 'ticket_comentario', 'visita', 'sistema'))
    );
    CREATE INDEX ix_notificacion_cliente ON $(SCHEMA_TICKETS).notificacion (cliente_id, id DESC) INCLUDE (usuario_id, tipo);
END;
GO

-- Hasta qué notificación leyó cada persona (el mismo patrón de dmc.notificacion_usuario).
IF OBJECT_ID(N'$(SCHEMA_TICKETS).notificacion_lectura', N'U') IS NULL
CREATE TABLE $(SCHEMA_TICKETS).notificacion_lectura (
    usuario_id      bigint        NOT NULL,
    leido_hasta     bigint        NOT NULL CONSTRAINT df_notificacion_lectura_hasta DEFAULT (0),
    actualizado_en  datetime2(0)  NOT NULL CONSTRAINT df_notificacion_lectura_act DEFAULT (SYSDATETIME()),
    CONSTRAINT pk_notificacion_lectura         PRIMARY KEY (usuario_id),
    CONSTRAINT fk_notificacion_lectura_usuario FOREIGN KEY (usuario_id) REFERENCES $(SCHEMA_SEGURIDAD).usuario (id)
);
GO

-- Versión del esquema del portal (una fila por script aplicado). /api/salud
-- puede compararla con la que necesita la aplicación.
IF OBJECT_ID(N'$(SCHEMA_TICKETS).schema_version', N'U') IS NULL
CREATE TABLE $(SCHEMA_TICKETS).schema_version (
    version      smallint       NOT NULL,
    descripcion  nvarchar(200)  NOT NULL,
    aplicada_en  datetime2(0)   NOT NULL CONSTRAINT df_tickets_schema_version_aplicada DEFAULT (SYSDATETIME()),
    CONSTRAINT pk_tickets_schema_version PRIMARY KEY (version)
);
GO

/* =====================================================================
   6. FOLIO DEL TICKET
   Una sola llamada, atómica: reserva el siguiente número del año y devuelve
   'TKT-AAAA-NNNN'.

   Llámalo DENTRO de la misma transacción que hace el INSERT del ticket: si esa
   transacción se revierte, el número vuelve a quedar libre y no hay saltos (la
   fila del contador queda bloqueada hasta que termina, lo que serializa la
   creación de tickets durante unos milisegundos; es lo que se quiere).
   Si no hay una transacción abierta, el procedimiento abre y cierra la suya.
   Con más de 9999 tickets en un año lanza el error 50030 (el folio lleva 4 dígitos).
   ===================================================================== */
CREATE OR ALTER PROCEDURE $(SCHEMA_TICKETS).sp_siguiente_folio_ticket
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

        -- UPDLOCK + HOLDLOCK: bloquea también el hueco si la fila del año aún no existe,
        -- así dos tickets simultáneos del primer día del año no se pisan.
        UPDATE $(SCHEMA_TICKETS).ticket_contador WITH (UPDLOCK, HOLDLOCK)
           SET @n = ultimo = ultimo + 1
         WHERE anio = @anio AND ultimo < 9999;
        IF @@ROWCOUNT = 0
        BEGIN
            IF EXISTS (SELECT 1 FROM $(SCHEMA_TICKETS).ticket_contador WITH (UPDLOCK, HOLDLOCK) WHERE anio = @anio)
                THROW 50030, 'Se agotaron los folios del año (máximo 9999 tickets).', 1;
            INSERT INTO $(SCHEMA_TICKETS).ticket_contador (anio, ultimo) VALUES (@anio, 1);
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
   ===================================================================== */

-- Mantiene actualizado_en y las marcas de tiempo del ciclo de vida, sin importar
-- quién escriba (la app, un script o alguien con SSMS):
--   * resuelto_en  se fija al pasar a Resuelto/Cerrado y se borra si se reabre;
--   * cerrado_en   se fija al pasar a Cerrado y se borra si se reabre;
--   * asignado_en  se fija la primera vez que hay técnico.
CREATE OR ALTER TRIGGER $(SCHEMA_TICKETS).tg_ticket ON $(SCHEMA_TICKETS).ticket AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    -- Este trigger actualiza la misma tabla: no se vuelve a ejecutar a sí mismo.
    IF TRIGGER_NESTLEVEL(OBJECT_ID(N'$(SCHEMA_TICKETS).tg_ticket'), 'AFTER', 'DML') > 1 RETURN;

    UPDATE t SET
        actualizado_en = SYSDATETIME(),
        resuelto_en = CASE WHEN t.estado_codigo IN ('RESUELTO', 'CERRADO') THEN COALESCE(t.resuelto_en, SYSDATETIME()) ELSE NULL END,
        cerrado_en  = CASE WHEN t.estado_codigo = 'CERRADO'               THEN COALESCE(t.cerrado_en,  SYSDATETIME()) ELSE NULL END,
        asignado_en = CASE WHEN t.tecnico_id IS NOT NULL                  THEN COALESCE(t.asignado_en, SYSDATETIME()) ELSE t.asignado_en END
      FROM $(SCHEMA_TICKETS).ticket t
      JOIN inserted i ON i.id = t.id;
END;
GO

-- Un comentario o un evento nuevo "toca" el ticket: actualizado_en es la
-- "última actividad" que muestran las listas.
CREATE OR ALTER TRIGGER $(SCHEMA_TICKETS).tg_ticket_comentario_toca ON $(SCHEMA_TICKETS).ticket_comentario AFTER INSERT AS
BEGIN
    SET NOCOUNT ON;
    UPDATE t SET actualizado_en = SYSDATETIME()
      FROM $(SCHEMA_TICKETS).ticket t
     WHERE t.id IN (SELECT ticket_id FROM inserted);
END;
GO
CREATE OR ALTER TRIGGER $(SCHEMA_TICKETS).tg_ticket_evento_toca ON $(SCHEMA_TICKETS).ticket_evento AFTER INSERT AS
BEGIN
    SET NOCOUNT ON;
    UPDATE t SET actualizado_en = SYSDATETIME()
      FROM $(SCHEMA_TICKETS).ticket t
     WHERE t.id IN (SELECT ticket_id FROM inserted);
END;
GO

CREATE OR ALTER TRIGGER $(SCHEMA_TICKETS).tg_equipo_actualizado ON $(SCHEMA_TICKETS).equipo AFTER UPDATE AS
BEGIN
    SET NOCOUNT ON;
    UPDATE e SET actualizado_en = SYSDATETIME() FROM $(SCHEMA_TICKETS).equipo e JOIN inserted i ON i.id = e.id;
END;
GO
CREATE OR ALTER TRIGGER $(SCHEMA_TICKETS).tg_cotizacion_actualizado ON $(SCHEMA_TICKETS).cotizacion AFTER UPDATE AS
BEGIN
    SET NOCOUNT ON;
    UPDATE c SET actualizado_en = SYSDATETIME() FROM $(SCHEMA_TICKETS).cotizacion c JOIN inserted i ON i.id = c.id;
END;
GO
CREATE OR ALTER TRIGGER $(SCHEMA_TICKETS).tg_despacho_actualizado ON $(SCHEMA_TICKETS).despacho AFTER UPDATE AS
BEGIN
    SET NOCOUNT ON;
    UPDATE d SET actualizado_en = SYSDATETIME() FROM $(SCHEMA_TICKETS).despacho d JOIN inserted i ON i.id = d.id;
END;
GO

-- Las tiendas de una cuenta tienen que ser de SU cliente. No se puede expresar
-- con una FK porque sucursal no tiene un UNIQUE (id, cliente_id).
CREATE OR ALTER TRIGGER $(SCHEMA_TICKETS).tg_usuario_sucursal_coherente ON $(SCHEMA_TICKETS).usuario_sucursal AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1
          FROM inserted i
          JOIN $(SCHEMA_TICKETS).usuario_cliente uc ON uc.usuario_id = i.usuario_id
          JOIN $(SCHEMA_CLIENTES).sucursal s ON s.id = i.sucursal_id
         WHERE s.cliente_id <> uc.cliente_id)
    BEGIN
        THROW 50010, 'La sucursal no pertenece al cliente de la cuenta.', 1;
    END;
END;
GO

/* =====================================================================
   8. VISTAS (lo que lee el portal)
   Las vistas v_* no devuelven nada interno: sin notas internas, sin secretos.
   ===================================================================== */

-- Un ticket con todo resuelto para pintar la lista. `horas` es la antigüedad: hasta
-- que se resolvió o, si sigue abierto, hasta ahora. cliente_id sale de la sucursal.
CREATE OR ALTER VIEW $(SCHEMA_TICKETS).v_ticket AS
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
    t.creado_en,
    t.actualizado_en,
    t.asignado_en,
    t.resuelto_en,
    t.cerrado_en,
    t.valoracion,
    t.valorado_en,
    (SELECT COUNT(*) FROM $(SCHEMA_TICKETS).ticket_adjunto a WHERE a.ticket_id = t.id AND a.activo = 1) AS adjuntos,
    DATEDIFF(HOUR, t.creado_en, COALESCE(t.resuelto_en, SYSDATETIME())) AS horas,
    pr.sla_horas,
    CASE WHEN DATEDIFF(HOUR, t.creado_en, COALESCE(t.resuelto_en, SYSDATETIME())) <= pr.sla_horas THEN 1 ELSE 0 END AS dentro_sla
FROM $(SCHEMA_TICKETS).ticket t
JOIN $(SCHEMA_CLIENTES).sucursal s              ON s.id = t.sucursal_id
JOIN $(SCHEMA_TICKETS).catalogo_tipo_falla tf   ON tf.codigo = t.tipo_falla_codigo
JOIN $(SCHEMA_TICKETS).catalogo_prioridad pr    ON pr.codigo = t.prioridad_codigo
JOIN $(SCHEMA_TICKETS).catalogo_estado es       ON es.codigo = t.estado_codigo
LEFT JOIN $(SCHEMA_TICKETS).equipo e            ON e.id = t.equipo_id
LEFT JOIN $(SCHEMA_TICKETS).catalogo_subcategoria sc ON sc.id = t.subcategoria_id
LEFT JOIN $(SCHEMA_TECNICO).tecnico tec         ON tec.id = t.tecnico_id
WHERE t.activo = 1;
GO

-- Comentarios que el CLIENTE puede ver (sin notas internas).
CREATE OR ALTER VIEW $(SCHEMA_TICKETS).v_ticket_comentario_cliente AS
SELECT c.id, c.ticket_id, c.origen, c.autor_nombre, c.texto, c.creado_en
FROM $(SCHEMA_TICKETS).ticket_comentario c
WHERE c.interno = 0;
GO

-- Cuentas de cliente con su alcance, para la pantalla Configuración.
CREATE OR ALTER VIEW $(SCHEMA_TICKETS).v_usuario_cliente AS
SELECT
    uc.usuario_id,
    uc.cliente_id,
    u.nombre,
    u.email,
    uc.perfil,
    uc.cargo,
    u.activo,
    u.ultimo_acceso_en,
    CASE WHEN uc.perfil = 'CLIENTE_ADMIN' THEN N'Todas'
         ELSE COALESCE((SELECT STRING_AGG(s.nombre, N', ') WITHIN GROUP (ORDER BY s.nombre)
                          FROM $(SCHEMA_TICKETS).usuario_sucursal us
                          JOIN $(SCHEMA_CLIENTES).sucursal s ON s.id = us.sucursal_id
                         WHERE us.usuario_id = uc.usuario_id), N'Sin tiendas asignadas')
    END AS tiendas
FROM $(SCHEMA_TICKETS).usuario_cliente uc
JOIN $(SCHEMA_SEGURIDAD).usuario u ON u.id = uc.usuario_id;
GO

-- Estadísticas del dashboard y de reportes: creados y resueltos por mes.
CREATE OR ALTER VIEW $(SCHEMA_TICKETS).v_estadistica_mes AS
SELECT cliente_id, mes,
       SUM(creados)   AS creados,
       SUM(resueltos) AS resueltos
FROM (
    SELECT s.cliente_id, DATEFROMPARTS(YEAR(t.creado_en), MONTH(t.creado_en), 1) AS mes, 1 AS creados, 0 AS resueltos
      FROM $(SCHEMA_TICKETS).ticket t JOIN $(SCHEMA_CLIENTES).sucursal s ON s.id = t.sucursal_id
     WHERE t.activo = 1
    UNION ALL
    SELECT s.cliente_id, DATEFROMPARTS(YEAR(t.resuelto_en), MONTH(t.resuelto_en), 1), 0, 1
      FROM $(SCHEMA_TICKETS).ticket t JOIN $(SCHEMA_CLIENTES).sucursal s ON s.id = t.sucursal_id
     WHERE t.activo = 1 AND t.resuelto_en IS NOT NULL
) m
GROUP BY cliente_id, mes;
GO

-- Tickets por tipo de falla (gráfico de torta).
CREATE OR ALTER VIEW $(SCHEMA_TICKETS).v_estadistica_tipo_falla AS
SELECT s.cliente_id, tf.codigo, tf.nombre, tf.color, tf.orden, COUNT(*) AS tickets
FROM $(SCHEMA_TICKETS).ticket t
JOIN $(SCHEMA_CLIENTES).sucursal s            ON s.id = t.sucursal_id
JOIN $(SCHEMA_TICKETS).catalogo_tipo_falla tf ON tf.codigo = t.tipo_falla_codigo
WHERE t.activo = 1
GROUP BY s.cliente_id, tf.codigo, tf.nombre, tf.color, tf.orden;
GO

-- Ranking, cumplimiento de SLA y tiempo promedio por tienda. Solo cuenta tickets
-- ya resueltos para el cumplimiento y el tiempo; `tickets` cuenta todos.
CREATE OR ALTER VIEW $(SCHEMA_TICKETS).v_estadistica_tienda AS
SELECT
    s.cliente_id,
    s.id                       AS sucursal_id,
    s.nombre                   AS sucursal,
    COUNT(*)                   AS tickets,
    SUM(CASE WHEN t.resuelto_en IS NOT NULL THEN 1 ELSE 0 END) AS resueltos,
    CAST(100.0 * SUM(CASE WHEN t.resuelto_en IS NOT NULL AND DATEDIFF(HOUR, t.creado_en, t.resuelto_en) <= pr.sla_horas THEN 1 ELSE 0 END)
          / NULLIF(SUM(CASE WHEN t.resuelto_en IS NOT NULL THEN 1 ELSE 0 END), 0) AS decimal(5,1)) AS cumplimiento_sla,
    AVG(CASE WHEN t.resuelto_en IS NOT NULL THEN DATEDIFF(HOUR, t.creado_en, t.resuelto_en) END) AS horas_promedio
FROM $(SCHEMA_TICKETS).ticket t
JOIN $(SCHEMA_CLIENTES).sucursal s           ON s.id = t.sucursal_id
JOIN $(SCHEMA_TICKETS).catalogo_prioridad pr ON pr.codigo = t.prioridad_codigo
WHERE t.activo = 1
GROUP BY s.cliente_id, s.id, s.nombre;
GO

/* =====================================================================
   9. DATOS DE LOS CATÁLOGOS (los que el portal ya usa; idempotente)
   ===================================================================== */
INSERT INTO $(SCHEMA_TICKETS).catalogo_estado (codigo, nombre, orden, abierto)
SELECT v.codigo, v.nombre, v.orden, v.abierto
FROM (VALUES
    ('NUEVO',             N'Nuevo',             1, 1),
    ('ASIGNADO',          N'Asignado',          2, 1),
    ('EN_TERRENO',        N'En terreno',        3, 1),
    ('EN_ESPERA_CLIENTE', N'En espera cliente', 4, 1),
    ('RESUELTO',          N'Resuelto',          5, 0),
    ('CERRADO',           N'Cerrado',           6, 0)
) v(codigo, nombre, orden, abierto)
WHERE NOT EXISTS (SELECT 1 FROM $(SCHEMA_TICKETS).catalogo_estado e WHERE e.codigo = v.codigo);
GO

INSERT INTO $(SCHEMA_TICKETS).catalogo_prioridad (codigo, nombre, orden, sla_horas)
SELECT v.codigo, v.nombre, v.orden, v.sla
FROM (VALUES
    ('BAJA',    N'Baja',    1, 48),
    ('MEDIA',   N'Media',   2, 48),
    ('ALTA',    N'Alta',    3, 48),
    ('CRITICA', N'Crítica', 4, 48)
) v(codigo, nombre, orden, sla)
WHERE NOT EXISTS (SELECT 1 FROM $(SCHEMA_TICKETS).catalogo_prioridad p WHERE p.codigo = v.codigo);
GO

INSERT INTO $(SCHEMA_TICKETS).catalogo_tipo_falla (codigo, nombre, color, orden)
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
WHERE NOT EXISTS (SELECT 1 FROM $(SCHEMA_TICKETS).catalogo_tipo_falla f WHERE f.codigo = v.codigo);
GO

INSERT INTO $(SCHEMA_TICKETS).catalogo_subcategoria (tipo_falla_codigo, nombre)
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
WHERE NOT EXISTS (SELECT 1 FROM $(SCHEMA_TICKETS).catalogo_subcategoria s WHERE s.tipo_falla_codigo = v.tipo AND s.nombre = v.nombre);
GO

INSERT INTO $(SCHEMA_TICKETS).catalogo_modelo_equipo (codigo)
SELECT v.codigo
FROM (VALUES ('SD-8088'), ('SD-601'), ('SD-602'), ('RF4210 TX'), ('RF4210 RX')) v(codigo)
WHERE NOT EXISTS (SELECT 1 FROM $(SCHEMA_TICKETS).catalogo_modelo_equipo m WHERE m.codigo = v.codigo);
GO

IF NOT EXISTS (SELECT 1 FROM $(SCHEMA_TICKETS).schema_version WHERE version = 1)
    INSERT INTO $(SCHEMA_TICKETS).schema_version (version, descripcion)
    VALUES (1, N'Esquema inicial del portal de tickets: tickets, equipos, cotizaciones, despachos, credenciales, cuentas de cliente y notificaciones');
GO

/* =====================================================================
   10. VERIFICACIÓN: lo que debe haber al terminar
   ===================================================================== */
SELECT
    (SELECT COUNT(*) FROM sys.tables     WHERE schema_id = SCHEMA_ID(N'$(SCHEMA_TICKETS)')) AS tablas,        -- 19
    (SELECT COUNT(*) FROM sys.views      WHERE schema_id = SCHEMA_ID(N'$(SCHEMA_TICKETS)')) AS vistas,        -- 6
    (SELECT COUNT(*) FROM sys.triggers   WHERE parent_id IN (SELECT object_id FROM sys.tables WHERE schema_id = SCHEMA_ID(N'$(SCHEMA_TICKETS)'))) AS triggers,  -- 7
    (SELECT COUNT(*) FROM sys.procedures WHERE schema_id = SCHEMA_ID(N'$(SCHEMA_TICKETS)')) AS procedimientos, -- 1
    (SELECT MAX(version) FROM $(SCHEMA_TICKETS).schema_version) AS version_esquema;                          -- 1
GO
