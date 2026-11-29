# Datos pendientes de confirmar

Con `DATA_SOURCE=db` el portal lee SQL Server en **solo lectura**. Esta lista dice qué ya está
conectado, qué **no** (porque no existe en el esquema de `sys_tecnicos` y no se inventó nada) y
qué necesito que confirmes. Cada dato pendiente devuelve vacío y deja una línea `dato pendiente`
en el log; `/api/salud` los enumera en `pendientes`.

Fuente de la verificación: el script `sql/dmc_contingencia_sqlserver.sql` de `sys_tecnicos`
(migraciones 002 a 045). Si la base real difiere del script, avísame.

## 1. Lo que ya está conectado (columnas verificadas)

| Dato del portal | Tabla / columnas leídas | Archivo |
|---|---|---|
| Tiendas | `clientes.sucursal` (`id, cliente_id, nombre, direccion, comuna, telefono, activo`) | `lib/data/db/tiendas.ts` |
| Contacto de la tienda | `contacto_cargo` (`alcance_tipo='SUCURSAL'`, `alcance_id`, `cargo`) + `contacto` (`nombre, telefono, activo`) | idem |
| Visitas | `tecnico.visita` (`folio, cliente_id, sucursal_id, tecnico_id, motivo_codigo, estado, fecha_programada, hora_programada, trabajo_solicitado, activo`) + `tecnico.nombre_completo` + `catalogo_motivo.nombre` | idem |
| Técnicos (filtro) | `tecnico` (`nombre_completo, activo`) | idem |
| Cuentas (login) | `seguridad.usuario` (`id, email, password_hash, nombre, telefono, activo, sesion_version`) + `usuario_rol.rol` | `lib/data/db/usuarios.ts` |

## 2. Decisiones que necesito de ti

1. **`PORTAL_CLIENTE_ID`**: el `clientes.cliente.id` del cliente que atiende este despliegue
   (hoy PUMA, ver `lib/clientes.ts`). Filtra tiendas y visitas. ¿Un despliegue por cliente o un
   portal multi-cliente (entonces el id sale de la cuenta)?
2. **Usuarios de los clientes.** `seguridad.usuario_rol.rol` solo admite `ADMIN`, `COORDINADOR`
   y `TECNICO`, y no hay vínculo cuenta → cliente / sucursal / contacto. Para que un jefe de tienda
   entre al portal hace falta: un rol `CLIENTE` (o tabla aparte) y una tabla de vínculo
   (`usuario_id`, `cliente_id`, `sucursal_id` opcional). **Hoy, con `db`, solo entra personal de DMC
   con rol ADMIN o COORDINADOR** (regla provisional en `lib/data/db/usuarios.ts`); las cuentas
   `CLIENTE_*` solo existen en `mock`.
3. **Permisos por rol.** Mientras no exista el rol de cliente, los permisos están en código
   (`lib/permisos.ts`, `PERMISOS_POR_ROL`). ¿Se guardan en `seguridad.rol_permiso` como en `sys_tecnicos`?
4. **Escritura.** ¿Cuándo se habilita? Crear tickets, comentar, cambiar estado y valorar hoy lanzan
   `SoloLecturaError`; al habilitarlas hay que agregar también las tablas de auditoría e intentos
   de login (`seguridad.intento_login`, `seguridad.auditoria`), que el freno de intentos en memoria
   reemplaza provisionalmente.
5. **¿Puede el personal de DMC iniciar sesión en el portal del cliente?** (hoy sí, ver punto 2).

## 3. Dominios sin tabla en el esquema (necesito nombre de tabla/vista y columnas)

El script de `sys_tecnicos` **no** contiene nada de esto. Lo más cercano se anota como pista, no
como mapeo:

| Dominio | Qué muestra el portal | Qué necesito | Pista (no es un mapeo) |
|---|---|---|---|
| **Tickets** | id `TKT-AAAA-NNNN`, tienda, equipo (serie), tipo de falla, prioridad, estado (Nuevo, Asignado, En terreno, En espera cliente, Resuelto, Cerrado), fechas de creación y actualización, técnico, descripción, nº de adjuntos, valoración 1–5, comentarios y línea de tiempo | tabla(s) de tickets, comentarios y eventos; cómo se calcula `hrs` (antigüedad) | `tecnico.problema` nace dentro de una visita (`visita_id NOT NULL`): un cliente no puede abrir uno por sí mismo |
| **Equipos instalados** | serie, modelo (SD-8088, SD-601, SD-602, RF4210 TX/RX), ubicación, en línea, última señal, fecha de instalación y de mantención | tabla de equipos/inventario por sucursal | los modelos solo aparecen como texto libre en `problema_item.etiqueta` |
| **Cotizaciones** | id, tienda, fecha, monto, estado, ticket asociado | tabla de cotizaciones | solo hay etiquetas de checklist ("Repuesto cotizado") |
| **Despachos / guías** | id, tienda, fecha, estado, nº de guía, ticket asociado | tabla de despachos y guías | no existe (hay planillas `GUIAS DE DESPACHO*.xlsx` en `sql/Tiendas/Guias`) |
| **Trabajos planificados** | título, tienda, fecha, estado | confirmar si son `visita` con estado `PROGRAMADA` o una tabla propia | `tecnico.visita` |
| **Credenciales de locales** | sistema, usuario, fecha de actualización (**nunca** el valor del secreto en pantalla) | tabla, cómo se cifran y quién puede verlas | no existe |
| **Horario de la tienda** | "Lun a Dom · 10:00 – 21:00" | columna de horario en la sucursal | `sucursal` no tiene |
| **Incidencias por mes de una tienda** | 12 valores | se derivará de tickets | depende de tickets |
| **Estadísticas** (dashboard y reportes) | creados/resueltos por mes, horas por semana, tipos de falla, ranking y cumplimiento de SLA por tienda | se calculan de tickets; confirmar la regla de SLA (hoy 48 h, `SLA_HORAS`) | depende de tickets |
| **Usuarios de la cuenta** (pantalla Configuración) | nombre, correo, perfil, tiendas, último acceso | depende del punto 2.2 | `seguridad.usuario` (`ultimo_acceso_en`) |
| **Notificaciones** | texto, fecha relativa, color | de dónde salen | `tecnico.problema_historial` / `visita_estado_historial` como candidatas |
| **Adjuntos del ticket** | fotos/videos (JPG, PNG, MP4, 25 MB, 6 archivos) | dónde se guardan (hoy solo se registra el nombre) | `visita_foto`/`visita_video` (filtrar `interno = 0` y `activo = 1` si se exponen al cliente) |

## 4. Reglas de privacidad al exponer datos de visitas

- `visita_ejecucion.comentario_interno` y `visita_interno` son internos: **no** se exponen.
- Las vistas `v_*` no traen `cliente_id`; para filtrar por cliente hay que ir por las tablas base
  (`visita.cliente_id`), que es lo que hace el adaptador.

## 5. Permisos de la base de datos

El login `DB_USER` debe tener **solo lectura** (`db_datareader` o `SELECT` sobre los esquemas
`clientes`, `seguridad` y `tecnico`). El código además rechaza cualquier sentencia que no sea un
`SELECT` (`exigirSoloLectura`, `lib/data/sql.ts`), pero esa es la segunda barrera, no la primera.
`seguridad.usuario.password_hash` se lee **solo** para verificar el login.

## 6. Variables que debes completar

Ver `.env.example`. Para `DATA_SOURCE=db`: `SESSION_SECRET` (`npm run secreto`), `DB_SERVER`,
`DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_ENCRYPT`, `DB_TRUST_SERVER_CERT`, los tres
`DB_SCHEMA*` si la base es DMC_Core (`tecnico` / `clientes` / `seguridad`), `PORTAL_CLIENTE_ID` y
`HEALTHCHECK_TOKEN`.
