/* =====================================================================
   Portal Tickets DMC · 011 · cuenta de cliente CLIENTE_TIENDA
   Generado por scripts/generar-cuenta.mjs el 2026-11-30. NO se conectó a ninguna base.

   Qué hace : crea la cuenta encargado.tienda@ejemplo.cl (Encargado de Tienda de Ejemplo) del cliente 1, con el perfil
              CLIENTE_TIENDA y las sucursales 1.
              Inserta en seguridad.usuario_cliente, tickets.usuario_perfil y tickets.usuario_sucursal.
   Orden    : después de 001 a 008 (usa tickets.usuario_perfil.telefono, de 008).
   Depende  : clientes.cliente, clientes.sucursal, seguridad.usuario_cliente (extras.sql) y 001.
   Seguridad: sin DROP ni DELETE. Se puede ejecutar más de una vez: si el correo ya existe,
              no hace nada. Todo va en una transacción: o se crea completo o no se crea.
              Valida que cada sucursal sea del cliente (si no, falla sin crear nada).
   Clave    : este archivo trae solo el HASH bcrypt de una contraseña temporal. La contraseña
              quedó en scripts/.claves-generadas.txt (ignorado por git): entrégala por un canal
              seguro. La cuenta queda marcada para cambiarla (debe_cambiar_password).
   ===================================================================== */

SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

IF N'ñ' <> NCHAR(241) OR N'í' <> NCHAR(237)
    THROW 50001, 'El archivo no se leyó como UTF-8: vuelve a correr con sqlcmd -f 65001.', 1;
IF OBJECT_ID(N'seguridad.usuario_cliente', N'U') IS NULL OR OBJECT_ID(N'tickets.usuario_perfil', N'U') IS NULL
    THROW 50060, 'Faltan seguridad.usuario_cliente o tickets.usuario_perfil: aplica antes extras.sql y 001 a 008.', 1;
GO

IF EXISTS (SELECT 1 FROM seguridad.usuario_cliente WHERE email = N'encargado.tienda@ejemplo.cl')
    PRINT 'La cuenta encargado.tienda@ejemplo.cl ya existe: no se hizo nada.';
ELSE
BEGIN
    DECLARE @cliente bigint = 1;
    DECLARE @id bigint;

    IF NOT EXISTS (SELECT 1 FROM clientes.cliente WHERE id = @cliente)
        THROW 50062, 'El cliente indicado no existe.', 1;
    IF NOT EXISTS (SELECT 1 FROM clientes.sucursal WHERE id = 1 AND cliente_id = @cliente)
        THROW 50061, 'La sucursal 1 no existe o no es del cliente indicado.', 1;

    BEGIN TRANSACTION;

    INSERT INTO seguridad.usuario_cliente (cliente_id, email, nombre, password_hash, debe_cambiar_password)
    VALUES (@cliente, N'encargado.tienda@ejemplo.cl', N'Encargado de Tienda de Ejemplo', N'$2b$10$K1FyfDwZcG9Lsnok6NvLcuAgbxvc4GkAKh4LV3k0uX08Wvv4RkReu', 1);
    SET @id = SCOPE_IDENTITY();

    INSERT INTO tickets.usuario_perfil (usuario_cliente_id, perfil, cargo, telefono)
    VALUES (@id, 'CLIENTE_TIENDA', N'Encargado de tienda', '987654321');
    INSERT INTO tickets.usuario_sucursal (usuario_cliente_id, sucursal_id) VALUES (@id, 1);

    COMMIT TRANSACTION;
    PRINT 'Cuenta encargado.tienda@ejemplo.cl creada.';
END;
GO
