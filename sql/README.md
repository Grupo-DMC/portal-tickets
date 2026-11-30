# Esquema `tickets` en DMC_Core

La única base es **DMC_Core** (SQL Server 2022). Los esquemas son fijos: `tickets`, `tecnico`,
`clientes` y `seguridad`. El esquema `tickets` (versión 1) **ya está aplicado** desde el 2026-11-26.

**No hay que ejecutar nada de esta carpeta.** `001` y `002` son una copia exacta de lo aplicado,
para que el código y los tests tengan a mano la definición real. El original vive en
`DataGripProjects/DMC/migracion/tickets/` (lo aplica `reconstruir.ps1`); si allá cambia, se vuelve
a copiar aquí.

| Archivo | Qué hace | Depende de |
|---|---|---|
| `001_tickets_esquema.sql` | Tablas, índices, llaves, triggers, vistas, procedimiento del folio y catálogos | `tecnico`, `clientes`, `seguridad` y `extras.sql` (`seguridad.usuario_cliente`) |
| `002_tickets_permisos.sql` | Permisos de `dmc_app_portal` sobre `tickets` | `001` y que el usuario exista |

## Scripts 003 a 011

Estado según lo informado: **001 a 008 ya están ejecutados** en DMC_Core. **009, 010 y 011 están sin ejecutar**
(los ejecuta una persona; el código nunca lo hace). Todos son repetibles y ninguno lleva `DROP`.

| Archivo | Qué agrega | Estado |
|---|---|---|
| `003_tickets_tipos_por_ticket.sql` | `tickets.ticket_tipo`: varias fallas por ticket | ejecutado |
| `004_tickets_datos_ticket.sql` | `ticket.solucion`, `desde`, `ticket_anterior_id`; descripción mínima de 10 | ejecutado |
| `005_tickets_adjuntos.sql` | Más formatos de foto y video, hasta 50 MB | ejecutado |
| `006_tickets_avisos.sql` | `notificacion.regla`, `notificacion_preferencia`, `notificacion_leida` | ejecutado (la app aún no los usa) |
| `007_tickets_soporte_tienda.sql` | `tickets.soporte_mensaje`: chat de la tienda con la mesa de ayuda | ejecutado (si no existe, Soporte muestra solo Llamar, horario y reportes) |
| `008_tickets_perfil_cuenta.sql` | `usuario_perfil.telefono`, `tickets.usuario_cliente_foto` | ejecutado |
| `009_tickets_indices_portal.sql` | Índices y vista para Tickets, Tiendas y Reportes | **sin ejecutar** |
| `010_tickets_logo_cliente.sql` | `tickets.cliente_logo`: logo de cada empresa (PNG, JPEG o WebP) | **sin ejecutar** (sin él, cada empresa ve su inicial) |
| `011_cuenta_tienda_*.sql` | **Ejemplo** de cuenta `CLIENTE_TIENDA` generada con `npm run cuenta` (cliente y tienda de ejemplo: cámbialos) | **sin ejecutar** |

Para crear otra cuenta: `npm run cuenta -- --cliente 3 --sucursal 41 --correo tienda@cliente.cl --nombre "Ana Pérez" --perfil CLIENTE_TIENDA`.
Escribe un archivo nuevo en esta carpeta (siguiente número libre) con el hash de una clave temporal; la clave queda en
`scripts/.claves-generadas.txt` (ignorado por git). **No se conecta a la base.**

Si se aprueban 003 a 008 en otra base: copiarlas a `DataGripProjects/DMC/migracion/tickets/`, sumarlas al paso 8b de
`reconstruir.ps1` (sin eso, una reconstrucción deja `007` sin sus FK hacia `clientes` y `seguridad`).

## Cómo están modeladas las cuentas

| Cuenta | Tabla | Perfil y alcance |
|---|---|---|
| Personal DMC | `seguridad.usuario` | `seguridad.usuario_rol` (`ADMIN`, `COORDINADOR`, `TECNICO`) |
| Cliente | `seguridad.usuario_cliente` (con `cliente_id`) | `tickets.usuario_perfil` y `tickets.usuario_sucursal` |

### Mismas cuentas que sys_clientes (desde el 2026-11-30)

Las cuentas de cliente se crean y administran **solo en sys_clientes**; aquí se leen (`portal.cuenta`, `portal.rol`,
`portal.rol_permiso`, `portal.cuenta_region`, `portal.cuenta_sucursal`). Entonces:

- `tickets.usuario_perfil` y `tickets.usuario_sucursal` dejan de usarse para entrar.
- `012`, el ejemplo `011` y `npm run cuenta` quedan sin uso: una cuenta creada así no tiene ficha en `portal.cuenta` y no entra.
- No hay script nuevo que ejecutar en esta carpeta. Para revisar quién puede entrar:
  [`diagnosticos/cuentas_portal_requisitos.sql`](diagnosticos/cuentas_portal_requisitos.sql) (solo lectura).

## Reglas que garantiza la base

- El equipo de un ticket es de la misma sucursal, y la subcategoría del mismo tipo.
- El portal de clientes lee comentarios y adjuntos por `v_ticket_comentario_cliente` y
  `v_ticket_adjunto_cliente`, que excluyen las notas internas.
- Los triggers impiden mezclar datos de clientes distintos.
- `resuelto_en`, `cerrado_en`, `asignado_en` y `actualizado_en` los fija un trigger.
- El folio se pide con `sp_siguiente_folio_ticket` dentro de la transacción que inserta el ticket.
- Descripción de al menos 12 caracteres; adjuntos JPG, PNG o MP4 de hasta 25 MB.
- Los tickets no se borran (`activo = 0`).

Lo que el Sistema de Tickets necesita y la base todavía no tiene está en
[`../docs/DATOS_PENDIENTES.md`](../docs/DATOS_PENDIENTES.md). Cualquier cambio se conversa antes.

