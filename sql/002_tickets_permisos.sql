/* =====================================================================
   Portal Tickets DMC · permisos del login del portal (dmc_app_portal)
   Archivo 2 de 2. Correr después de 001_tickets_esquema.sql. Idempotente.
   Si el usuario no existe en la base, no hace nada (no crea logins).

   Mínimo necesario sobre `tickets`:
     * lee todo el esquema, MENOS credencial_local.secreto_cifrado;
     * catálogos y schema_version: solo lectura;
     * historial (eventos, comentarios, notificaciones): solo se agrega;
     * ticket_contador: solo a través de sp_siguiente_folio_ticket;
     * DELETE únicamente en la asignación de tiendas y perfiles.
   ===================================================================== */
IF USER_ID(N'dmc_app_portal') IS NOT NULL
BEGIN
    GRANT SELECT, EXECUTE ON SCHEMA::tickets TO dmc_app_portal;

    GRANT INSERT, UPDATE ON tickets.ticket               TO dmc_app_portal;
    GRANT INSERT         ON tickets.ticket_evento        TO dmc_app_portal;
    GRANT INSERT         ON tickets.ticket_comentario    TO dmc_app_portal;
    GRANT INSERT, UPDATE ON tickets.ticket_adjunto       TO dmc_app_portal;
    GRANT INSERT, UPDATE ON tickets.equipo               TO dmc_app_portal;
    GRANT INSERT, UPDATE ON tickets.cotizacion           TO dmc_app_portal;
    GRANT INSERT, UPDATE ON tickets.despacho             TO dmc_app_portal;
    GRANT INSERT, UPDATE ON tickets.credencial_local     TO dmc_app_portal;
    GRANT INSERT, UPDATE, DELETE ON tickets.usuario_perfil   TO dmc_app_portal;
    GRANT INSERT, DELETE         ON tickets.usuario_sucursal TO dmc_app_portal;
    GRANT INSERT         ON tickets.notificacion         TO dmc_app_portal;
    GRANT INSERT, UPDATE ON tickets.notificacion_lectura TO dmc_app_portal;

    DENY SELECT ON tickets.credencial_local (secreto_cifrado) TO dmc_app_portal;
END;
GO
