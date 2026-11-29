# Base de datos del portal Tickets

Dos scripts para SQL Server 2022, en este orden:

| Archivo | Qué hace | Cuenta que lo corre |
|---|---|---|
| `001_tickets_esquema.sql` | Crea el esquema `tickets`: tablas, índices, triggers, vistas, el procedimiento del folio y los catálogos. | DDL (`db_ddladmin`/dueño), **no** la de la app |
| `002_tickets_permisos.sql` | Crea el rol `rol_portal_tickets`, le da lo mínimo y se lo asigna al usuario de la app. | DDL |

Ambos son **idempotentes** (se pueden repetir) y **no modifican ninguna tabla de `sys_tecnicos`**: solo la
referencian con FK. Si falta algo del otro lado, abortan antes de crear nada con un mensaje que dice qué.

## Cómo correrlos

El nombre de cada esquema se pasa con `-v`, porque producción convive con dos bases:

```bat
:: DMC_Core (esquemas separados)
sqlcmd -S host,puerto -d DMC_Core -U usuario_migraciones -P ***** -b -I -f 65001 ^
  -v SCHEMA_TICKETS=tickets SCHEMA_TECNICO=tecnico SCHEMA_CLIENTES=clientes SCHEMA_SEGURIDAD=seguridad ^
  -i sql/001_tickets_esquema.sql

:: DMC_Contingencia (todo en dmc)
sqlcmd -S host,puerto -d DMC_Contingencia -U usuario_migraciones -P ***** -b -I -f 65001 ^
  -v SCHEMA_TICKETS=tickets SCHEMA_TECNICO=dmc SCHEMA_CLIENTES=dmc SCHEMA_SEGURIDAD=dmc ^
  -i sql/001_tickets_esquema.sql
```

Después el `002`, con las mismas variables más `DB_APP_USER=<login de la app>`. El **login** debe existir antes
en el servidor (una vez, en `master`, con contraseña larga y aleatoria; no va en ningún archivo):

```sql
CREATE LOGIN [dmc_app_tickets] WITH PASSWORD = N'<contraseña>', CHECK_POLICY = ON;
```

Banderas que importan: `-b` (aborta ante el primer error), `-I` (los índices filtrados lo exigen) y
`-f 65001` (el archivo es UTF-8; sin él las tildes se guardan mal y el script se detiene con un error claro).

Al terminar, el `001` muestra `tablas 19 · vistas 6 · triggers 7 · procedimientos 1 · versión 1` y el `002`
muestra los permisos efectivos del usuario de la app.

## Qué crea

- **Catálogos:** `catalogo_estado`, `catalogo_prioridad` (con el SLA en horas, hoy 48), `catalogo_tipo_falla`,
  `catalogo_subcategoria`, `catalogo_modelo_equipo`. Ya vienen cargados con lo que usa el portal.
- **Tickets:** `ticket`, `ticket_evento` (línea de tiempo), `ticket_comentario`, `ticket_adjunto`, `ticket_contador`.
- **Operación:** `equipo`, `cotizacion`, `despacho`, `credencial_local`.
- **Cuentas y avisos:** `usuario_cliente`, `usuario_sucursal`, `notificacion`, `notificacion_lectura`.
- **Control:** `schema_version`.
- **Vistas:** `v_ticket`, `v_ticket_comentario_cliente`, `v_usuario_cliente`, `v_estadistica_mes`,
  `v_estadistica_tipo_falla`, `v_estadistica_tienda`.
- **Procedimiento:** `sp_siguiente_folio_ticket` → `TKT-AAAA-NNNN`, reinicia cada año, sin duplicados ni saltos.

## Reglas que quedan garantizadas por la base (no solo por la app)

- El equipo de un ticket tiene que ser de **la misma sucursal** del ticket (FK compuesta). El cliente del ticket
  sale de la sucursal, así que no puede quedar un ticket de un cliente sobre la tienda de otro.
- Una **nota interna** solo la escribe DMC, y el portal de clientes lee los comentarios por
  `v_ticket_comentario_cliente`, que no las incluye. **Nunca** consultes `ticket_comentario` directo desde el portal.
- Las tiendas de una cuenta de cliente tienen que ser de **su** cliente (trigger).
- `resuelto_en`, `cerrado_en`, `asignado_en` y `actualizado_en` los fija un trigger: valen aunque alguien edite con SSMS.
  Reabrir un ticket limpia `resuelto_en`/`cerrado_en`.
- Adjuntos: JPG/PNG/MP4, hasta 25 MB. Descripción mínima de 12 caracteres, valoración 1 a 5.
- Los tickets **no se borran** (`activo = 0`).

## Permisos del login de la app (002)

Lee las tablas de `sys_tecnicos` y el esquema `tickets`; escribe solo `ticket`, `ticket_evento`, `ticket_comentario`,
`ticket_adjunto`, `notificacion`, `notificacion_lectura`, `usuario_cliente`, `usuario_sucursal` y `credencial_local`;
**no puede** borrar tickets, editar catálogos, tocar el contador de folios a mano ni escribir en `clientes`/`seguridad`/`tecnico`.

- `credencial_local.secreto_cifrado` está **denegada para lectura**: el portal puede registrarla, pero no leerla.
  Consecuencia: en esa tabla la app debe nombrar las columnas, un `SELECT *` falla.
- El folio se pide **dentro de la transacción** que inserta el ticket, para que un rollback no consuma el número.
- Las escrituras sobre `intento_login`, `auditoria` y `usuario.ultimo_acceso_en` quedan **comentadas** en el `002`
  hasta que se habilite esa escritura (`docs/DATOS_PENDIENTES.md`, 2.4).

## Qué verifiqué y qué no

Corrí los dos scripts completos en una base SQL Server 2022 desechable, con los dos diseños de esquema
(`tecnico/clientes/seguridad` y todo en `dmc`): doble corrida sin duplicados, tildes, reglas de integridad
(13 casos de datos inválidos que deben rechazarse y se rechazan), triggers, vistas, 200 folios pedidos en paralelo sin repetidos ni huecos,
y los permisos efectivos del login de la app. Las tablas de `sys_tecnicos` fueron reemplazadas por stubs mínimos.
**No lo corrí contra producción.**

Antes de producción: respaldo completo de la base, correrlo primero en `DMC_Core` de prueba y revisar que las
columnas de `seguridad.usuario`, `clientes.sucursal`, `tecnico.tecnico` y `tecnico.visita` sean las del script
de `sys_tecnicos` (el `001` se detiene si falta una tabla, pero no compara columnas más allá de las que usa).

## Lo que este esquema NO resuelve (hace falta además)

1. **Código:** el portal sigue en `DATA_SOURCE=mock` o `db` de solo lectura. Para usar estas tablas hay que
   agregar el grupo `tickets` a `lib/db/esquema.ts` (variable `DB_SCHEMA_TICKETS`), escribir las consultas en
   `lib/data/db/` sobre las vistas, y habilitar las escrituras que hoy lanzan `SoloLecturaError`.
2. **Cuentas de cliente:** viven en `seguridad.usuario` + `tickets.usuario_cliente`, **sin** fila en `usuario_rol`
   (esa tabla solo admite ADMIN/COORDINADOR/TECNICO y no se toca). `mapear()` en `lib/data/db/usuarios.ts` hoy descarta
   cuentas sin esos roles: hay que adaptarlo. Y confirma con una cuenta de prueba que el login de `sys_tecnicos`
   rechaza una cuenta sin rol antes de crear cuentas reales, porque comparten la misma tabla.
3. **Datos a cargar:** `equipo` (los equipos instalados por tienda) está vacía y no hay de dónde sacarla salvo las
   planillas de `sys_tecnicos/sql/Tiendas`. Las sucursales ya existen en `clientes.sucursal`; no se duplican.
4. **Adjuntos:** la tabla guarda el registro; el archivo necesita un almacenamiento de objetos (p. ej. Vercel Blob).
5. **Credenciales de locales:** la app tiene que cifrar el secreto (AES-256-GCM) con una clave en una variable de
   entorno antes de guardarlo. Decisión pendiente: quién puede verlas.
6. **Cotizaciones y despachos:** `estado` es texto libre porque los estados reales no están confirmados; si la fuente
   es `sys_cot`/`sys_bodega`, estas tablas pueden pasar a ser vistas sobre ellas.
7. **Trabajos planificados:** no hay tabla a propósito; salen de `tecnico.visita` (estado `PROGRAMADA`/`REAGENDADA`).
