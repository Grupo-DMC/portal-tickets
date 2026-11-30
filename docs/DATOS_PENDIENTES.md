# Base de datos: qué hay y qué falta

Base única: **DMC_Core**. Esquemas `tickets`, `tecnico`, `clientes`, `seguridad`. La app se conecta
con `dmc_app_portal`. Verificado leyendo los scripts de `DataGripProjects/DMC/migracion`
(`ddl_dmc_core.sql`, `extras.sql`, `tickets/001` y `002`, `reconstruir.ps1`). **No se consultó la base.**

## 1. Se resuelve en el código, sin cambiar la base

| Necesidad del prototipo | Cómo |
|---|---|
| Estados Ingresado → Cerrado | `NUEVO`, `ASIGNADO`, `EN_TERRENO`, `RESUELTO`, `CERRADO` (`lib/dmc/codigos.ts`). `EN_ESPERA_CLIENTE` se muestra como Asignado. |
| Prioridades y tipos de falla | Mismos conceptos, distinto código. Textos y colores salen del prototipo. |
| Notas internas | `ticket_comentario.interno = 1`; cliente y tienda leen solo las vistas `_cliente`. |
| "· tienda" u "· oficina" en un mensaje | Unir la vista con la tabla por `id` y mirar el perfil del autor. |
| Hora de llegada del técnico y forma de cierre | Se leen de `ticket_evento` (`visita`, `cierre`). |
| Plazo de 48 h | Se calcula en la app con las fechas. La columna `dentro_sla` de `v_ticket` cuenta horas enteras y da por cumplido hasta 48 h 59 min. |
| Hora actual | Se toma de la base (`SYSDATETIME()`), porque las fechas se guardan en hora del servidor. |
| Zona de la tienda | Derivarla de región y comuna con una tabla en el código (**por confirmar**). |
| Técnicos, carga y pantalla Clientes | `tecnico.tecnico`, `clientes.cliente`, `usuario_cliente`. |
| Visitas de mantención y próxima visita | `tecnico.visita` y `visita_ejecucion` (sin `comentario_interno`). |

## 2. Falta en la base (necesita tu decisión)

Los scripts propuestos para los puntos 1 a 11 están en `sql/003` a `sql/008`, **sin ejecutar**
(detalle en [`../sql/README.md`](../sql/README.md)). El punto 12 no lleva script.

| # | Falta | Qué se pierde sin eso | Cambio propuesto (no aplicado) |
|---|---|---|---|
| 1 | Varias fallas por ticket (hoy una) | Marcar varias y "Principal" | Tabla `tickets.ticket_tipo` (ticket, tipo, orden) |
| 2 | Solución escrita por DMC (10 a 600) | "Qué se hizo", que el cliente confirma | Columna `ticket.solucion nvarchar(600)` |
| 3 | Ticket anterior | "Volver a reportar" con referencia | Columna `ticket.ticket_anterior_id` |
| 4 | "¿Desde cuándo pasa?" | Pregunta del formulario de la tienda | Columna `ticket.desde varchar(10)` |
| 5 | Chat de soporte de la tienda | Pantalla Soporte | Tabla `tickets.soporte_mensaje` |
| 6 | Adjuntos solo JPG, PNG, MP4 de 25 MB | El prototipo acepta cualquier foto o video de 50 MB (un iPhone graba MOV y HEIC) | Ampliar `ck_ticket_adjunto_mime` y `ck_ticket_adjunto_bytes`, o bajar el límite en pantalla |
| 7 | Preferencias de aviso | "Qué quiero ver" | Tabla `tickets.notificacion_preferencia` |
| 8 | Lectura de un aviso suelto (hay solo "hasta aquí") | Marcar uno como leído | Tabla `tickets.notificacion_leida` |
| 9 | Tipo fino de aviso (por vencer, vencido, cierre) | Reglas separadas por tipo | Columna `notificacion.regla` |
| 10 | Teléfono y foto de la cuenta de cliente | Dos campos de "Mi cuenta" | Columnas en `tickets.usuario_perfil` |
| 11 | La descripción exige 12 caracteres; el prototipo pide 10 | Textos de validación | Bajar `ck_ticket_descripcion` a 10, o exigir 12 en pantalla |
| 12 | Sesiones por equipo | Ver y cerrar una sesión puntual | Dejar solo "Cerrar en los demás equipos" (`sesion_version`) |

Las tablas nuevas necesitan además sus permisos para `dmc_app_portal`.

## 3. Datos y operación

- `tickets.equipo` parte vacía en el script: hay que confirmar si ya se cargó.
- El prototipo no nombra los modelos `SD-602` ni `RF4210 TX` (antena o desactivador).
- Crear las cuentas de cliente: fila en `seguridad.usuario_cliente` **y** en `tickets.usuario_perfil`.
- Adjuntos: la base guarda solo el registro; el archivo necesita almacenamiento.
- Cierre automático a las 72 h: hace falta una tarea programada.

## 4. Seguridad

`reconstruir.ps1` da a `dmc_app_portal` **SELECT, INSERT, UPDATE, DELETE y EXECUTE** sobre `tecnico`,
`clientes` y `seguridad` completos. Con eso la app podría, por ejemplo, borrar cuentas de personal.
Conviene reducirlo a lectura más las columnas que "Mi cuenta" deba escribir.

## 5. Estado del código

Ver la sección "Conexión real y portal de tienda" más abajo: el portal ya lee y escribe en `tickets`, y el login consulta `seguridad.usuario_cliente`.

## Portal del cliente: Tickets, Tiendas y Reportes (2026-11-30)

Lo que las pantallas toman de lo más cercano que existe en DMC_Core:

- **Zona de la tienda**: no hay columna "zona"; se usa `clientes.sucursal.region`.
- **Duración de la visita** ("N min en tienda"): no se lee; `tecnico.visita_ejecucion`
  no se revisó. La intervención muestra el trabajo solicitado.
- **Cierre automático a las 72 h**: la pantalla muestra "Cerrado" pasado ese plazo,
  pero la base sigue en `RESUELTO` hasta que alguien lo cierre. Falta un proceso
  programado que lo persista.
- **Fecha "técnico en tienda"**: sale del primer `ticket_evento` de tipo `visita`.

## Conexión real y portal de tienda (2026-11-30)

El portal trabaja solo contra DMC_Core: no hay modo de demostración. Lo que falta o conviene saber:

**Scripts de /sql sin ejecutar**
- `010` (logo de la empresa): sin él, cada empresa ve su inicial en el menú. La app no sube logos: se cargan con el
  ejemplo comentado del propio script.
- `011` es solo un **ejemplo** de cuenta de tienda (cliente 1, sucursal 1): hay que regenerarlo con ids reales (`npm run cuenta`).
- `009` (índices) sigue sin ejecutar; el portal funciona sin él.

**Mesa de ayuda (`/mesa`)**: las pantallas Bandeja, Técnicos y Clientes **no están construidas** (muestran "se rediseña en un
próximo paso"). No tienen datos de demostración, pero tampoco leen la base. Los datos para ellas ya existen: los reportes de la
tienda quedan con `creado_por_cliente` de una cuenta `CLIENTE_TIENDA` (el portal del cliente ya los muestra como "ingresado
por <encargado> desde el portal del local").

**Notificaciones y buscador del portal del cliente**: la campanita muestra "Sin notificaciones" y el buscador de la barra no
está conectado. Ninguno trae datos (no hay nada que filtrar por cliente); falta construirlos.

**Soporte de la tienda**
- El chat usa `tickets.soporte_mensaje` (sql/007). Si la tabla no existe, la pantalla muestra solo "Llamar", el horario y la lista de reportes.
- Lo que escribe la tienda queda en la tabla; **nadie de DMC puede contestar todavía desde una pantalla** (falta la mesa de ayuda).
- El botón "Llamar" usa `SOPORTE_TELEFONO` (si no está definida, no se muestra). El horario ("Lunes a sábado, 9:00 a 20:00") es el del
  prototipo: confirmar el real. El prototipo decía "En línea · responde en unos 10 min": no se muestra porque la base no sabe si hay alguien conectado.

**Adjuntos**
- Los archivos se guardan en la carpeta `ADJUNTOS_DIR` del servidor (interfaz en `lib/adjuntos/almacen.ts`, lista para cambiarla por la nube).
- Todavía **no hay pantalla para ver o descargar** un adjunto: la ficha muestra solo el nombre.
- Subir hasta 6 × 50 MB por petición necesita un servidor propio (en Vercel el cuerpo de una función se limita a 4,5 MB).
- Se lee el archivo completo en memoria al subirlo (hasta ~300 MB por petición): con mucha concurrencia habría que pasar a subida por partes.

**Cuentas de tienda**
- El login trata como inexistente a un `CLIENTE_TIENDA` sin tienda asignada (`lib/data/db/usuarios.ts`), así que el aviso "tu cuenta no tiene
  tienda asignada" del portal solo se vería si se cambia esa regla. Propuesta (sin aplicar): `docs/propuestas/login-tienda-sin-sucursal.diff`.
- Si la base cae con una sesión abierta, `getSesion` devuelve "sin sesión" y la persona vuelve al login (que le dice "No se pudo validar el acceso").
  Para mostrar el mensaje del portal habría que dejar pasar `BaseNoDisponible` en `lib/auth.ts`: es cambio de login, queda a tu decisión.
- El teléfono de contacto del formulario sale de `usuario_perfil.telefono` (sql/008); si la cuenta no lo tiene, la persona lo escribe.

**Datos que la base no tiene**
- Zona de la tienda: se usa `clientes.sucursal.region`. Duración de la visita: no se muestra.
- Cierre automático a las 72 h: la pantalla muestra "Cerrado" pero la base sigue en `RESUELTO` hasta que un proceso lo persista.
- La hora "ahora" sale de `SYSDATETIME()` de la base (las fechas se guardan en hora del servidor).

## Cuentas compartidas con sys_clientes (2026-11-30)

- El login usa las cuentas de sys_clientes: `lib/data/db/cuentas-portal.ts` y `lib/cuenta-portal.ts`.
- Las lecturas del portal ya toman de `portal.cuenta` el rol de quien reporta o comenta y el encargado de cada tienda:
  necesitan que las tablas `portal.*` existan en la base.
- Cada consulta declara su cliente a la base (`lib/db/contexto.ts`) para la seguridad por fila de sys_clientes.
- Tickets no obliga a cambiar una contraseña temporal ni escribe `ultimo_acceso_en` ni `seguridad.intento_login`
  (el freno de intentos es en memoria, por instancia).
- Las sesiones de cada portal son independientes: se entra en cada uno con la misma cuenta y clave. Cambiar la clave en
  sys_clientes cierra también las sesiones de tickets (`sesion_version`).
- La mesa de ayuda (`/mesa`), donde entra el personal de DMC, sigue sin construir. Cuando consulte tablas de cliente
  tendrá que declarar `es_admin` para la seguridad por fila.
