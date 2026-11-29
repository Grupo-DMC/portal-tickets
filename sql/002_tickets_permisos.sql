/* =====================================================================
   Portal Tickets DMC · permisos del login de la aplicación — SQL Server 2022
   Archivo 2 de 2. Se corre DESPUÉS de 001_tickets_esquema.sql.

   QUÉ HACE
   Crea un rol de base de datos (`rol_portal_tickets`), le da lo mínimo que
   necesita el portal y se lo asigna al usuario de la aplicación. Principio:
     * LEE las tablas de sys_tecnicos (clientes, seguridad, técnico): nada más.
     * LEE y ESCRIBE solo el esquema del portal, y solo las tablas que el portal
       modifica. Los catálogos y el contador de folios quedan de solo lectura.
     * NO puede leer credencial_local.secreto_cifrado.

   ES IDEMPOTENTE.

   ANTES: el LOGIN debe existir en el servidor (se crea una sola vez, en master,
   con una contraseña larga y aleatoria; NO va en este archivo):
       CREATE LOGIN [dmc_app_tickets] WITH PASSWORD = N'<contraseña>', CHECK_POLICY = ON;

   USO (mismas variables que el archivo 001, más DB_APP_USER):
       sqlcmd -S <host>,<puerto> -d DMC_Core -U <usuario_migraciones> -P <clave> -b -I -f 65001 ^
         -v SCHEMA_TICKETS=tickets SCHEMA_TECNICO=tecnico SCHEMA_CLIENTES=clientes SCHEMA_SEGURIDAD=seguridad ^
            DB_APP_USER=dmc_app_tickets ^
         -i sql/002_tickets_permisos.sql
   ===================================================================== */

SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
GO

IF SCHEMA_ID(N'$(SCHEMA_TICKETS)') IS NULL
    THROW 50020, 'No existe el esquema $(SCHEMA_TICKETS): corre antes 001_tickets_esquema.sql.', 1;
GO

/* --- Usuario de la base y rol ---------------------------------------- */
IF DATABASE_PRINCIPAL_ID(N'$(DB_APP_USER)') IS NULL
    CREATE USER [$(DB_APP_USER)] FOR LOGIN [$(DB_APP_USER)];
GO
IF DATABASE_PRINCIPAL_ID(N'rol_portal_tickets') IS NULL
    CREATE ROLE rol_portal_tickets;
GO
IF NOT EXISTS (
    SELECT 1 FROM sys.database_role_members m
     WHERE m.role_principal_id = DATABASE_PRINCIPAL_ID(N'rol_portal_tickets')
       AND m.member_principal_id = DATABASE_PRINCIPAL_ID(N'$(DB_APP_USER)'))
    ALTER ROLE rol_portal_tickets ADD MEMBER [$(DB_APP_USER)];
GO

/* --- Lectura de las tablas de sys_tecnicos ---------------------------- */
-- seguridad.usuario.password_hash se lee solo para verificar el login; la
-- aplicación no lo selecciona en ninguna otra consulta.
GRANT SELECT ON SCHEMA::$(SCHEMA_CLIENTES)  TO rol_portal_tickets;
GRANT SELECT ON SCHEMA::$(SCHEMA_SEGURIDAD) TO rol_portal_tickets;
GRANT SELECT ON SCHEMA::$(SCHEMA_TECNICO)   TO rol_portal_tickets;
GO

/* --- Esquema del portal: lectura total ---------------------------------- */
GRANT SELECT ON SCHEMA::$(SCHEMA_TICKETS) TO rol_portal_tickets;
GO

/* --- Esquema del portal: escritura solo donde el portal escribe ------------
   INSERT/UPDATE, nunca DELETE: los tickets se desactivan (activo = 0), la línea
   de tiempo y los comentarios solo se agregan.                               */
GRANT INSERT, UPDATE ON $(SCHEMA_TICKETS).ticket              TO rol_portal_tickets;   -- crear, cambiar estado, valorar
GRANT INSERT         ON $(SCHEMA_TICKETS).ticket_evento       TO rol_portal_tickets;
GRANT INSERT         ON $(SCHEMA_TICKETS).ticket_comentario   TO rol_portal_tickets;
GRANT INSERT, UPDATE ON $(SCHEMA_TICKETS).ticket_adjunto      TO rol_portal_tickets;   -- UPDATE: completar almacen_clave
GRANT INSERT, UPDATE ON $(SCHEMA_TICKETS).notificacion_lectura TO rol_portal_tickets;
GRANT INSERT         ON $(SCHEMA_TICKETS).notificacion        TO rol_portal_tickets;
-- Cuentas de cliente: las administra el CLIENTE_ADMIN desde Configuración.
GRANT INSERT, UPDATE, DELETE ON $(SCHEMA_TICKETS).usuario_sucursal TO rol_portal_tickets;
GRANT INSERT, UPDATE ON $(SCHEMA_TICKETS).usuario_cliente     TO rol_portal_tickets;
-- Folio: el único camino para numerar un ticket.
GRANT EXECUTE ON OBJECT::$(SCHEMA_TICKETS).sp_siguiente_folio_ticket TO rol_portal_tickets;
GO

/* --- Credenciales de locales: el portal NO lee el secreto -------------------
   Puede registrar y actualizar una credencial (INSERT/UPDATE) y ver sistema y
   usuario, pero DENY de columna impide leer secreto_cifrado, incluso con el
   SELECT del esquema de arriba (DENY manda sobre GRANT).                     */
GRANT INSERT, UPDATE ON $(SCHEMA_TICKETS).credencial_local TO rol_portal_tickets;
DENY  SELECT (secreto_cifrado) ON $(SCHEMA_TICKETS).credencial_local TO rol_portal_tickets;
GO

/* --- Escrituras que el portal necesitará sobre sys_tecnicos -----------------
   Quedan COMENTADAS a propósito: mientras el login/auditoría de la aplicación
   siga en memoria (ver docs/DATOS_PENDIENTES.md, punto 2.4) no hacen falta.
   Descomenta solo cuando se habilite esa escritura.

GRANT INSERT ON $(SCHEMA_SEGURIDAD).intento_login TO rol_portal_tickets;
GRANT INSERT ON $(SCHEMA_SEGURIDAD).auditoria     TO rol_portal_tickets;
GRANT UPDATE (ultimo_acceso_en) ON $(SCHEMA_SEGURIDAD).usuario TO rol_portal_tickets;
*/

/* --- Verificación: permisos efectivos del usuario de la aplicación --------- */
EXECUTE AS USER = N'$(DB_APP_USER)';
SELECT
    HAS_PERMS_BY_NAME(N'$(SCHEMA_TICKETS).ticket',            'OBJECT', 'INSERT')   AS puede_crear_ticket,        -- 1
    HAS_PERMS_BY_NAME(N'$(SCHEMA_TICKETS).ticket',            'OBJECT', 'DELETE')   AS puede_borrar_ticket,       -- 0
    HAS_PERMS_BY_NAME(N'$(SCHEMA_TICKETS).catalogo_estado',   'OBJECT', 'UPDATE')   AS puede_editar_catalogo,     -- 0
    HAS_PERMS_BY_NAME(N'$(SCHEMA_CLIENTES).sucursal',         'OBJECT', 'UPDATE')   AS puede_editar_sucursal,     -- 0
    -- Con una columna denegada, `SELECT *` sobre credencial_local falla: la aplicación
    -- tiene que nombrar las columnas (sistema, usuario, actualizada_en…).
    HAS_PERMS_BY_NAME(N'$(SCHEMA_TICKETS).credencial_local',  'OBJECT', 'SELECT')   AS select_estrella_credencial, -- 0
    HAS_PERMS_BY_NAME(N'$(SCHEMA_TICKETS).credencial_local',  'OBJECT', 'SELECT', N'usuario',         'COLUMN') AS lee_usuario_credencial, -- 1
    HAS_PERMS_BY_NAME(N'$(SCHEMA_TICKETS).credencial_local',  'OBJECT', 'SELECT', N'secreto_cifrado', 'COLUMN') AS lee_secreto_credencial;  -- 0
REVERT;
GO
