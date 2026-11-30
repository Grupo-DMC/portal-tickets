/* =====================================================================
   Portal Tickets DMC · 006 · avisos: tipo fino, preferencias y leídos
   PROPUESTA SIN APLICAR. Requiere 001 y 002. Idempotente.

     notificacion.regla        la regla de "Qué quiero ver" a la que pertenece.
     notificacion_preferencia  una fila por cuenta; sin fila = lo recomendado.
     notificacion_leida        avisos marcados de a uno. "Marcar todo" sigue en
                               notificacion_lectura.leido_hasta.

   "Avisos del navegador en este equipo" NO se guarda aquí: es de cada equipo.
   "Mis cambios" no necesita tabla: sale de ticket_evento y ticket_comentario.
   ===================================================================== */

SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF N'ñ' <> NCHAR(241) OR N'í' <> NCHAR(237)
    THROW 50001, 'El archivo no se leyó como UTF-8: vuelve a correr con sqlcmd -f 65001.', 1;
IF OBJECT_ID(N'tickets.notificacion', N'U') IS NULL OR OBJECT_ID(N'seguridad.usuario_cliente', N'U') IS NULL
    THROW 50043, 'Faltan tickets.notificacion o seguridad.usuario_cliente: aplica antes extras.sql y 001.', 1;
GO

IF COL_LENGTH(N'tickets.notificacion', N'regla') IS NULL
    ALTER TABLE tickets.notificacion ADD regla varchar(6) NULL;      -- NULL = aviso del sistema sin regla
GO
IF OBJECT_ID(N'tickets.ck_notificacion_regla', N'C') IS NULL
    ALTER TABLE tickets.notificacion WITH CHECK ADD CONSTRAINT ck_notificacion_regla
        CHECK (regla IS NULL OR regla IN ('asig', 'visita', 'msg', 'res', 'riesgo', 'sla', 'cierre', 'local'));
-- "Por vencer" y "vencido" ocurren una sola vez por ticket: la tarea programada no puede repetirlos.
IF NOT EXISTS (SELECT 1 FROM sys.indexes
                WHERE name = N'uq_notificacion_plazo' AND object_id = OBJECT_ID(N'tickets.notificacion'))
    CREATE UNIQUE INDEX uq_notificacion_plazo ON tickets.notificacion (ticket_id, regla)
        WHERE regla IN ('riesgo', 'sla') AND ticket_id IS NOT NULL;
GO

IF OBJECT_ID(N'tickets.notificacion_preferencia', N'U') IS NULL
CREATE TABLE tickets.notificacion_preferencia (
    usuario_cliente_id  bigint       NOT NULL,
    propios             bit          NOT NULL CONSTRAINT df_notificacion_pref_propios DEFAULT (1),
    sonido              bit          NOT NULL CONSTRAINT df_notificacion_pref_sonido  DEFAULT (0),
    asig                varchar(7)   NOT NULL CONSTRAINT df_notificacion_pref_asig    DEFAULT ('avisar'),
    visita              varchar(7)   NOT NULL CONSTRAINT df_notificacion_pref_visita  DEFAULT ('mostrar'),
    msg                 varchar(7)   NOT NULL CONSTRAINT df_notificacion_pref_msg     DEFAULT ('avisar'),
    res                 varchar(7)   NOT NULL CONSTRAINT df_notificacion_pref_res     DEFAULT ('avisar'),
    riesgo              varchar(7)   NOT NULL CONSTRAINT df_notificacion_pref_riesgo  DEFAULT ('avisar'),
    sla                 varchar(7)   NOT NULL CONSTRAINT df_notificacion_pref_sla     DEFAULT ('avisar'),
    cierre              varchar(7)   NOT NULL CONSTRAINT df_notificacion_pref_cierre  DEFAULT ('mostrar'),
    [local]             varchar(7)   NOT NULL CONSTRAINT df_notificacion_pref_local   DEFAULT ('avisar'),
    actualizado_en      datetime2(0) NOT NULL CONSTRAINT df_notificacion_pref_act     DEFAULT (SYSDATETIME()),
    CONSTRAINT pk_notificacion_preferencia PRIMARY KEY (usuario_cliente_id),
    CONSTRAINT fk_notificacion_preferencia_cuenta FOREIGN KEY (usuario_cliente_id) REFERENCES seguridad.usuario_cliente (id),
    CONSTRAINT ck_notificacion_preferencia_valor CHECK (
            asig    IN ('avisar', 'mostrar', 'ocultar') AND visita IN ('avisar', 'mostrar', 'ocultar')
        AND msg     IN ('avisar', 'mostrar', 'ocultar') AND res    IN ('avisar', 'mostrar', 'ocultar')
        AND riesgo  IN ('avisar', 'mostrar', 'ocultar') AND sla    IN ('avisar', 'mostrar', 'ocultar')
        AND cierre  IN ('avisar', 'mostrar', 'ocultar') AND [local] IN ('avisar', 'mostrar', 'ocultar'))
);
GO

IF OBJECT_ID(N'tickets.notificacion_leida', N'U') IS NULL
CREATE TABLE tickets.notificacion_leida (
    usuario_cliente_id  bigint       NOT NULL,
    notificacion_id     bigint       NOT NULL,
    leida_en            datetime2(0) NOT NULL CONSTRAINT df_notificacion_leida_en DEFAULT (SYSDATETIME()),
    CONSTRAINT pk_notificacion_leida PRIMARY KEY (usuario_cliente_id, notificacion_id),
    CONSTRAINT fk_notificacion_leida_cuenta FOREIGN KEY (usuario_cliente_id) REFERENCES seguridad.usuario_cliente (id),
    CONSTRAINT fk_notificacion_leida_aviso  FOREIGN KEY (notificacion_id)    REFERENCES tickets.notificacion (id)
);
GO

CREATE OR ALTER TRIGGER tickets.tg_notificacion_leida_coherente ON tickets.notificacion_leida AFTER INSERT, UPDATE AS
BEGIN
    SET NOCOUNT ON;
    IF EXISTS (
        SELECT 1 FROM inserted i
          JOIN seguridad.usuario_cliente uc ON uc.id = i.usuario_cliente_id
          JOIN tickets.notificacion n ON n.id = i.notificacion_id
         WHERE n.cliente_id <> uc.cliente_id
            OR (n.usuario_cliente_id IS NOT NULL AND n.usuario_cliente_id <> i.usuario_cliente_id))
        THROW 50044, 'El aviso no es de esa cuenta.', 1;
END;
GO

IF USER_ID(N'dmc_app_portal') IS NOT NULL
BEGIN
    GRANT INSERT, UPDATE ON tickets.notificacion_preferencia TO dmc_app_portal;
    GRANT INSERT         ON tickets.notificacion_leida       TO dmc_app_portal;
END;
GO

IF NOT EXISTS (SELECT 1 FROM tickets.schema_version WHERE version = 6)
    INSERT INTO tickets.schema_version (version, descripcion) VALUES (6, N'Avisos: regla, preferencias y leídos');
GO
