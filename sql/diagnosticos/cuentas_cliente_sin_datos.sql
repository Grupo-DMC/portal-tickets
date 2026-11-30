/* =====================================================================
   Portal Tickets DMC · diagnóstico · cuentas de cliente que "no ven nada"
   SOLO LECTURA: únicamente SELECT (más una variable de tabla en memoria).
   No crea, borra ni modifica nada. No lleva número porque no es un cambio
   de esquema: no se ejecuta en orden con 001-011.

   USO: desde DataGrip sobre DMC_Core, o
     sqlcmd -S <servidor> -d DMC_Core -b -I -f 65001 -i cuentas_cliente_sin_datos.sql
   Corre TODO el archivo de una vez (es un solo lote): devuelve 4 resultados.

   Replica lo que hace el portal (lib/data/db/usuarios.ts y lib/dmc/servidor/db.ts):
     * Entra solo quien tiene fila en tickets.usuario_perfil.
     * CLIENTE_ADMIN ve todas las sucursales de su cliente.
     * CLIENTE_TIENDA y CLIENTE_OPERACIONES ven solo las de tickets.usuario_sucursal
       que sean de su mismo cliente.
     * Todo se filtra por cliente_id; tickets y equipos, además, solo activos.

   RESULTADO 1  cada cuenta con lo que ve y qué le falla (REVISAR primero).
   RESULTADO 2  la cruza por cliente: cuentas vs sucursales, equipos, tickets y visitas.
   RESULTADO 3  sucursales activas de clientes con cuentas que NINGUNA cuenta ve.
   RESULTADO 4  correos de cuenta de cliente que también existen como personal DMC
                (el login busca primero en personal DMC: esa cuenta de cliente no entra).
   ===================================================================== */

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;

IF OBJECT_ID(N'seguridad.usuario_cliente', N'U') IS NULL OR OBJECT_ID(N'tickets.usuario_perfil', N'U') IS NULL
    THROW 50070, 'Faltan seguridad.usuario_cliente o tickets.usuario_perfil: ¿estás en DMC_Core?', 1;

-- Qué sucursales ve cada cuenta (la regla del portal, en una sola tabla).
DECLARE @alcance TABLE (cuenta_id bigint NOT NULL, sucursal_id bigint NOT NULL, PRIMARY KEY (cuenta_id, sucursal_id));

INSERT INTO @alcance (cuenta_id, sucursal_id)
SELECT u.id, s.id
  FROM seguridad.usuario_cliente u
  JOIN tickets.usuario_perfil p ON p.usuario_cliente_id = u.id AND p.perfil = 'CLIENTE_ADMIN'
  JOIN clientes.sucursal s      ON s.cliente_id = u.cliente_id;

INSERT INTO @alcance (cuenta_id, sucursal_id)
SELECT DISTINCT us.usuario_cliente_id, us.sucursal_id
  FROM tickets.usuario_sucursal us
  JOIN seguridad.usuario_cliente u ON u.id = us.usuario_cliente_id
  JOIN tickets.usuario_perfil p    ON p.usuario_cliente_id = u.id AND p.perfil <> 'CLIENTE_ADMIN'
  JOIN clientes.sucursal s         ON s.id = us.sucursal_id AND s.cliente_id = u.cliente_id;

/* ---------------------------------------------------------------------
   RESULTADO 1 · cuenta por cuenta
   --------------------------------------------------------------------- */
SELECT
    CASE WHEN d.problemas = N'' THEN N'OK' ELSE N'REVISAR' END AS estado,
    u.id                AS cuenta_id,
    u.email,
    u.nombre,
    u.activo            AS cuenta_activa,
    u.ultimo_acceso_en,
    u.cliente_id,
    c.nombre_fantasia   AS cliente,
    p.perfil,
    m.tiendas_cliente,
    m.asignadas         AS tiendas_asignadas,
    m.visibles          AS tiendas_que_ve,
    m.equipos           AS equipos_que_ve,
    m.tickets           AS tickets_que_ve,
    m.creados           AS tickets_creados_por_ella,
    d.problemas
FROM seguridad.usuario_cliente u
JOIN clientes.cliente c ON c.id = u.cliente_id
LEFT JOIN tickets.usuario_perfil p ON p.usuario_cliente_id = u.id
CROSS APPLY (
    SELECT
        (SELECT COUNT(*) FROM clientes.sucursal s WHERE s.cliente_id = u.cliente_id) AS tiendas_cliente,
        (SELECT COUNT(*) FROM tickets.usuario_sucursal us WHERE us.usuario_cliente_id = u.id) AS asignadas,
        (SELECT COUNT(*) FROM tickets.usuario_sucursal us
           JOIN clientes.sucursal s ON s.id = us.sucursal_id
          WHERE us.usuario_cliente_id = u.id AND s.cliente_id <> u.cliente_id) AS asignadas_otro_cliente,
        (SELECT COUNT(*) FROM @alcance a WHERE a.cuenta_id = u.id) AS visibles,
        (SELECT COUNT(*) FROM @alcance a JOIN clientes.sucursal s ON s.id = a.sucursal_id
          WHERE a.cuenta_id = u.id AND s.activo = 1) AS visibles_activas,
        (SELECT COUNT(*) FROM @alcance a JOIN tickets.equipo e ON e.sucursal_id = a.sucursal_id AND e.activo = 1
          WHERE a.cuenta_id = u.id) AS equipos,
        (SELECT COUNT(*) FROM @alcance a JOIN tickets.ticket t ON t.sucursal_id = a.sucursal_id AND t.activo = 1
          WHERE a.cuenta_id = u.id) AS tickets,
        (SELECT COUNT(*) FROM tickets.ticket t WHERE t.creado_por_cliente = u.id) AS creados
) m
CROSS APPLY (
    SELECT CONCAT_WS(N' | ',
        CASE WHEN u.activo = 0 THEN N'CUENTA INACTIVA' END,
        CASE WHEN p.usuario_cliente_id IS NULL THEN N'SIN PERFIL en tickets.usuario_perfil (el login la trata como inexistente)' END,
        CASE WHEN c.activo = 0 THEN N'CLIENTE INACTIVO' END,
        CASE WHEN m.tiendas_cliente = 0 THEN N'EL CLIENTE NO TIENE SUCURSALES' END,
        CASE WHEN p.perfil IN ('CLIENTE_TIENDA', 'CLIENTE_OPERACIONES') AND m.asignadas = 0
             THEN N'SIN TIENDAS ASIGNADAS en tickets.usuario_sucursal' END,
        CASE WHEN m.asignadas_otro_cliente > 0
             THEN N'TIENE ' + CAST(m.asignadas_otro_cliente AS nvarchar(10)) + N' TIENDA(S) ASIGNADA(S) DE OTRO CLIENTE (el portal las ignora)' END,
        CASE WHEN m.visibles > 0 AND m.visibles_activas = 0 THEN N'TODAS SUS TIENDAS ESTAN INACTIVAS' END,
        CASE WHEN m.visibles > 0 AND m.equipos = 0 THEN N'SUS TIENDAS NO TIENEN EQUIPOS en tickets.equipo' END,
        CASE WHEN m.visibles > 0 AND m.tickets = 0 THEN N'SIN TICKETS en sus tiendas' END
    ) AS problemas
) d
ORDER BY CASE WHEN d.problemas = N'' THEN 1 ELSE 0 END, u.cliente_id, u.email;

/* ---------------------------------------------------------------------
   RESULTADO 2 · la cruza por cliente (solo clientes que tienen alguna cuenta)
   --------------------------------------------------------------------- */
SELECT
    c.id AS cliente_id,
    c.nombre_fantasia AS cliente,
    c.activo AS cliente_activo,
    (SELECT COUNT(*) FROM seguridad.usuario_cliente u WHERE u.cliente_id = c.id) AS cuentas,
    (SELECT COUNT(*) FROM seguridad.usuario_cliente u
       JOIN tickets.usuario_perfil p ON p.usuario_cliente_id = u.id
      WHERE u.cliente_id = c.id AND u.activo = 1) AS cuentas_activas_con_perfil,
    (SELECT COUNT(*) FROM clientes.sucursal s WHERE s.cliente_id = c.id) AS sucursales,
    (SELECT COUNT(*) FROM clientes.sucursal s WHERE s.cliente_id = c.id AND s.activo = 1) AS sucursales_activas,
    (SELECT COUNT(*) FROM tickets.equipo e JOIN clientes.sucursal s ON s.id = e.sucursal_id
      WHERE s.cliente_id = c.id AND e.activo = 1) AS equipos,
    (SELECT COUNT(*) FROM tickets.ticket t JOIN clientes.sucursal s ON s.id = t.sucursal_id
      WHERE s.cliente_id = c.id AND t.activo = 1) AS tickets,
    (SELECT COUNT(*) FROM tecnico.visita v JOIN clientes.sucursal s ON s.id = v.sucursal_id
      WHERE s.cliente_id = c.id) AS visitas
FROM clientes.cliente c
WHERE EXISTS (SELECT 1 FROM seguridad.usuario_cliente u WHERE u.cliente_id = c.id)
ORDER BY c.id;

/* ---------------------------------------------------------------------
   RESULTADO 3 · sucursales activas que ninguna cuenta del cliente ve
   (solo de clientes que tienen al menos una cuenta activa con perfil)
   --------------------------------------------------------------------- */
SELECT s.cliente_id, c.nombre_fantasia AS cliente, s.id AS sucursal_id, s.nombre AS sucursal, s.comuna
FROM clientes.sucursal s
JOIN clientes.cliente c ON c.id = s.cliente_id
WHERE s.activo = 1
  AND EXISTS (SELECT 1 FROM seguridad.usuario_cliente u
                JOIN tickets.usuario_perfil p ON p.usuario_cliente_id = u.id
               WHERE u.cliente_id = s.cliente_id AND u.activo = 1)
  AND NOT EXISTS (SELECT 1 FROM @alcance a
                    JOIN seguridad.usuario_cliente u ON u.id = a.cuenta_id AND u.activo = 1
                   WHERE a.sucursal_id = s.id)
ORDER BY s.cliente_id, s.nombre;

/* ---------------------------------------------------------------------
   RESULTADO 4 · correo repetido entre cuenta de cliente y personal DMC
   --------------------------------------------------------------------- */
SELECT u.id AS cuenta_cliente_id, u.email, u.cliente_id, d.id AS usuario_dmc_id, d.activo AS usuario_dmc_activo
FROM seguridad.usuario_cliente u
JOIN seguridad.usuario d ON d.email = u.email
ORDER BY u.email;
