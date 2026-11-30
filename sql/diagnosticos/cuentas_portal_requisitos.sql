/* =====================================================================
   Portal Tickets DMC · diagnóstico · ¿se puede entrar con las cuentas de sys_clientes?
   SOLO LECTURA: únicamente SELECT. No crea, borra ni modifica nada. No lleva
   número porque no es un cambio de esquema.

   Córrelo ANTES de aplicar docs/propuestas/login-cuentas-sys-clientes.diff.

   USO: con una cuenta db_owner (NO con dmc_app_portal: la seguridad por fila le
   escondería todo), desde DataGrip sobre DMC_Core, o
     sqlcmd -S <servidor> -d DMC_Core -b -I -f 65001 -i cuentas_portal_requisitos.sql
   Corre TODO el archivo de una vez (es un solo lote).

   RESULTADO 1  ¿están las tablas de cuentas de sys_clientes?  Todo debe decir OK.
   RESULTADO 2  ¿el usuario del portal puede leerlas?          Todo debe decir OK.
   RESULTADO 3  seguridad por fila (RLS): informativo; el portal funciona encendida o apagada.
   RESULTADO 4  cuenta por cuenta: quién entrará a tickets, con qué perfil y por qué no.

   Si el RESULTADO 1 muestra FALTA: aplica antes las migraciones de sys_clientes
   (sys_clientes/sql/LEEME.md; como mínimo 005 a 010) y NO apliques el diff.

   Supuesto: sys_tickets y sys_clientes usan el mismo usuario SQL (dmc_app_portal).
   Si el de tickets es otro, cambia @usuario_app.
   ===================================================================== */

SET NOCOUNT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;

DECLARE @usuario_app sysname = N'dmc_app_portal';

/* ---- 1 · objetos ---------------------------------------------------- */
SELECT o.nombre AS objeto,
       CASE WHEN OBJECT_ID(o.nombre, N'U') IS NULL THEN N'FALTA' ELSE N'OK' END AS estado
  FROM (VALUES (N'portal.cuenta'), (N'portal.rol'), (N'portal.rol_permiso'), (N'portal.cuenta_region'),
               (N'portal.cuenta_sucursal'), (N'portal.cuenta_token'), (N'seguridad.usuario_cliente')) AS o(nombre);

/* ---- 2 · permisos de lectura del usuario del portal -------------------
   Mira los GRANT al propio usuario y a los roles de los que es miembro. */
IF DATABASE_PRINCIPAL_ID(@usuario_app) IS NULL
    SELECT CONCAT(N'No existe el usuario ', @usuario_app, N' en esta base') AS aviso;
ELSE
    WITH principales AS (
        SELECT DATABASE_PRINCIPAL_ID(@usuario_app) AS id
        UNION
        SELECT m.role_principal_id FROM sys.database_role_members m
         WHERE m.member_principal_id = DATABASE_PRINCIPAL_ID(@usuario_app)
    )
    SELECT o.nombre AS objeto,
           CASE WHEN EXISTS (
                    SELECT 1 FROM sys.database_permissions p
                      JOIN principales r ON r.id = p.grantee_principal_id
                     WHERE p.permission_name = N'SELECT' AND p.state IN ('G', 'W')
                       AND (   (p.class = 3 AND p.major_id = SCHEMA_ID(PARSENAME(o.nombre, 2)))
                            OR (p.class = 1 AND p.major_id = OBJECT_ID(o.nombre))
                            OR  p.class = 0))
                  OR IS_ROLEMEMBER(N'db_datareader', @usuario_app) = 1
                THEN N'OK' ELSE N'SIN SELECT' END AS lectura
      FROM (VALUES (N'portal.cuenta'), (N'portal.rol'), (N'portal.rol_permiso'), (N'portal.cuenta_region'),
                   (N'portal.cuenta_sucursal'), (N'portal.cuenta_token'), (N'seguridad.usuario_cliente'),
                   (N'clientes.cliente'), (N'clientes.sucursal')) AS o(nombre);

/* ---- 3 · seguridad por fila ------------------------------------------ */
SELECT CONCAT(SCHEMA_NAME(schema_id), N'.', name) AS politica,
       CASE WHEN is_enabled = 1 THEN N'ENCENDIDA' ELSE N'apagada' END AS estado
  FROM sys.security_policies
 ORDER BY 1;

/* ---- 4 · cuenta por cuenta -------------------------------------------- */
IF OBJECT_ID(N'portal.cuenta', N'U') IS NULL OR OBJECT_ID(N'portal.rol', N'U') IS NULL
   OR OBJECT_ID(N'portal.rol_permiso', N'U') IS NULL OR OBJECT_ID(N'portal.cuenta_token', N'U') IS NULL
BEGIN
    SELECT N'Faltan las tablas de cuentas de sys_clientes: no se puede revisar cuenta por cuenta.' AS aviso;
    RETURN;
END;

-- La misma regla que lib/data/db/cuentas-portal.ts y lib/cuenta-portal.ts.
WITH base AS (
    SELECT u.id, u.cliente_id, COALESCE(c.nombre_fantasia, c.razon_social) AS cliente,
           u.email, pc.usuario, u.nombre, u.activo, c.activo AS cliente_activo,
           u.ultimo_acceso_en, u.debe_cambiar_password,
           pc.cuenta_id, pc.alcance_tipo, r.codigo AS rol,
           CASE WHEN EXISTS (SELECT 1 FROM portal.rol_permiso p
                              WHERE p.rol_id = pc.rol_id AND p.cliente_id = u.cliente_id AND p.permiso = 'tk')
                THEN 1 ELSE 0 END AS permiso_tickets,
           CASE WHEN u.ultimo_acceso_en IS NULL AND EXISTS (
                    SELECT 1 FROM portal.cuenta_token t
                     WHERE t.cuenta_id = u.id AND t.cliente_id = u.cliente_id AND t.tipo = 'INVITACION'
                       AND t.usado_en IS NULL AND t.expira_en > SYSDATETIME())
                THEN 1 ELSE 0 END AS invitada,
           (SELECT COUNT(*) FROM clientes.sucursal s
             WHERE s.cliente_id = u.cliente_id AND s.activo = 1
               AND (   pc.alcance_tipo = 'todo'
                    OR (pc.alcance_tipo = 'regiones' AND EXISTS (
                            SELECT 1 FROM portal.cuenta_region cr
                             WHERE cr.cuenta_id = u.id AND cr.cliente_id = u.cliente_id AND cr.region = s.region))
                    OR (pc.alcance_tipo = 'sucursales' AND EXISTS (
                            SELECT 1 FROM portal.cuenta_sucursal cs
                             WHERE cs.cuenta_id = u.id AND cs.cliente_id = u.cliente_id AND cs.sucursal_id = s.id)))) AS tiendas,
           CASE WHEN EXISTS (SELECT 1 FROM seguridad.usuario d
                               JOIN seguridad.usuario_rol dr ON dr.usuario_id = d.id AND dr.rol IN ('ADMIN', 'COORDINADOR')
                              WHERE d.email = u.email)
                THEN 1 ELSE 0 END AS correo_de_dmc
      FROM seguridad.usuario_cliente u
      JOIN clientes.cliente c ON c.id = u.cliente_id
      LEFT JOIN portal.cuenta pc ON pc.cuenta_id = u.id AND pc.cliente_id = u.cliente_id
      LEFT JOIN portal.rol r ON r.id = pc.rol_id AND r.cliente_id = pc.cliente_id
), con_motivo AS (
    SELECT base.*,
           CASE WHEN cuenta_id IS NULL OR rol IS NULL THEN N'Sin ficha en portal.cuenta (la crea la migración 010 o el panel de sys_clientes)'
                WHEN permiso_tickets = 0 THEN N'Su rol no tiene el permiso de tickets (tk)'
                WHEN activo = 0 THEN N'Cuenta inactiva'
                WHEN cliente_activo = 0 THEN N'Empresa inactiva'
                WHEN invitada = 1 THEN N'Invitación sin aceptar'
                WHEN rol IN ('r-tienda', 'r-local') AND tiendas = 0 THEN N'Cuenta de tienda sin ninguna tienda activa'
                WHEN correo_de_dmc = 1 THEN N'Su correo es también de personal DMC: entra la cuenta DMC, no esta'
                ELSE N'' END AS motivo
      FROM base
)
SELECT CASE WHEN motivo = N'' THEN N'ENTRA' ELSE N'NO ENTRA' END AS resultado,
       id AS cuenta_id, email, usuario, nombre, cliente, rol, alcance_tipo,
       CASE WHEN motivo <> N'' THEN NULL
            WHEN rol = 'r-adm' AND alcance_tipo = 'todo' THEN N'CLIENTE_ADMIN'
            WHEN rol IN ('r-tienda', 'r-local') THEN N'CLIENTE_TIENDA'
            ELSE N'CLIENTE_OPERACIONES' END AS perfil_en_tickets,
       tiendas AS tiendas_que_ve,
       debe_cambiar_password AS tiene_clave_temporal,
       motivo AS por_que_no
  FROM con_motivo
 ORDER BY 1 DESC, cliente, email;
