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

## Propuestas sin aplicar (`003` a `008`)

Cubren lo que el Sistema de Tickets necesita y la base no tiene. Su sintaxis está revisada con el
analizador de T-SQL (ScriptDom), pero **no se han ejecutado en ninguna base**. Cada una se puede
aprobar por separado.

| Archivo | Qué agrega |
|---|---|
| `003_tickets_tipos_por_ticket.sql` | `tickets.ticket_tipo`: varias fallas por ticket |
| `004_tickets_datos_ticket.sql` | `ticket.solucion`, `desde`, `ticket_anterior_id`; descripción mínima de 10 |
| `005_tickets_adjuntos.sql` | Más formatos de foto y video, hasta 50 MB |
| `006_tickets_avisos.sql` | `notificacion.regla`, `notificacion_preferencia`, `notificacion_leida` |
| `007_tickets_soporte_tienda.sql` | `tickets.soporte_mensaje` |
| `008_tickets_perfil_cuenta.sql` | `usuario_perfil.telefono`, `tickets.usuario_cliente_foto` |

Si se aprueban: copiarlas a `DataGripProjects/DMC/migracion/tickets/`, sumarlas al paso 8b de
`reconstruir.ps1` (sin eso, una reconstrucción deja `007` sin sus FK hacia `clientes` y
`seguridad`) y agregar los objetos nuevos a `lib/db/esquema.ts`.

## Cómo están modeladas las cuentas

| Cuenta | Tabla | Perfil y alcance |
|---|---|---|
| Personal DMC | `seguridad.usuario` | `seguridad.usuario_rol` (`ADMIN`, `COORDINADOR`, `TECNICO`) |
| Cliente | `seguridad.usuario_cliente` (con `cliente_id`) | `tickets.usuario_perfil` y `tickets.usuario_sucursal` |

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

### 009 · índices del portal del cliente (propuesta)

`009_tickets_indices_portal.sql` agrega índices para las pantallas Tickets, Tiendas y
Reportes (fallas repetidas por equipo, eventos por tipo, ticket anterior) y la vista
`v_ticket_repetido`. Solo crea objetos; no cambia datos. Correr después de 001 a 008.
