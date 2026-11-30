# Arquitectura de referencia: `sys_tecnicos`

Análisis de solo lectura del sistema de técnicos (`C:\Proyectos\DMC\New\sys_tecnicos`), hecho para
que el portal de **Tickets** siga la misma arquitectura. No se copió ningún secreto: de los `.env*`
solo se leyeron los **nombres** de las variables.

> **Corrección de entrada:** el sistema de referencia **no es Java/Spring**. Es el mismo stack que
> este portal: Next.js 16 (App Router) + TypeScript + `mssql` (SQL Server). Por eso la "replicación"
> es de estructura, capas y convenciones, no de stack.

---

## 1. Stack y versiones

| Pieza | `sys_tecnicos` | `sys_tickets` (antes) | Nota |
|---|---|---|---|
| Framework | Next.js `^16.4.6` (App Router, Server Actions) | `^16.4.6` | Igual. `AGENTS.md` obliga a leer `node_modules/next/dist/docs/`. |
| UI | React `19.2.8` (fija), Tailwind CSS 4 (`@tailwindcss/postcss`) | React `^19.3.1`, Tailwind 4 | Igual. |
| Lenguaje | TypeScript 5, `strict`, alias `@/*` → raíz | TS `^5.9.3`, igual | Igual. |
| Acceso a datos | `mssql ^12.7.5` (driver tedious), SQL escrito a mano | `mssql ^12.7.14` (sin usar) | Sin ORM. Consultas parametrizadas. |
| Validación | Zod 4 | Zod 4 | Igual. |
| Contraseñas | `bcryptjs` (costo 12) | no tenía | Se adopta. |
| PDF | `pdf-lib` | `pdf-lib` | Igual. |
| Tests | Vitest 5 (+ RTL, jsdom), Playwright | ninguno | Se adopta Vitest. Playwright queda fuera del alcance. |
| Lint | ESLint 9 + `eslint-config-next` | ninguno | Se adopta. |
| Gestor / build | npm (`package-lock.json`), `next build` | npm | Igual. Despliegue en Vercel. |
| Extras | `web-push`, `gsap`, `fflate`, `@vercel/analytics`, Resend | — | No aplican al portal. |

## 2. Estructura de carpetas y capas

No hay controller/service/repository/DTO/entity de tipo Java. La convención es:

```
app/
  actions/        Server Actions: TODA mutación pasa por aquí (autoriza → valida → persiste)
  admin/ tecnico/ Áreas por modo, cada una con layout.tsx, loading.tsx, error.tsx
  login/          Acceso (página pública)
  api/            Route handlers: salud, sesion, cron, descargas protegidas
components/       admin/ mobile/ ui/  (compartidos en ui/)
lib/
  db/             config.ts (config del driver), pool.ts (pool perezoso), esquema.ts (objeto T)
  data/           Capa de acceso a datos: un archivo por agregado + sql.ts (utilidades)
  validacion/     Esquemas Zod de las entradas (un archivo por dominio + comun.ts)
  contratos/      Tipos de entrada/salida de las acciones
  ui/             Utilidades puras de formato/estado usables en cliente
  auth.ts roles.ts permisos.ts session.ts password.ts env.ts log.ts csp.ts types.ts
proxy.ts          Puerta de entrada (sesión firmada + CSP con nonce)
scripts/          Utilidades de consola (migrar, comparar-esquema, hash-password)
sql/              Esquema base + migraciones numeradas idempotentes
tests/            unidad/ acciones/ api/ componentes/ bd/ e2e/ + setup/ stubs/
docs/             Documentación operativa
```

Flujo de una operación: **página/componente → Server Action (`app/actions`) → `validar()` (Zod) →
comprobación de permisos → función de `lib/data/*` → `lib/data/sql.ts` → pool**. La acción autoriza y
valida; `lib/data` solo persiste (lo único que se re-comprueba allí es lo que puede cambiar entre la
acción y la escritura, dentro de la transacción). Las lecturas se hacen directo desde Server Components
llamando a `lib/data/*`.

Los tipos de dominio viven en `lib/types.ts`; los nombres de archivo, dominio y comentarios van en español.

## 3. Configuración

- **Archivos**: `.env.example` (único versionado, documentado), `.env.development`, `.env.production`
  (resultado de `vercel env pull`), `.env.local` (solo `VERCEL_OIDC_TOKEN`), `.env.test(.example)`.
  Todo `.env*` está en `.gitignore` salvo los dos `.example`.
- **No hay perfiles tipo Spring.** El "entorno" es el de Next (`.env.development` en `next dev`,
  `.env.production` en `next build/start`) y las variables del panel de Vercel en despliegue.
- **Lectura**: `lib/env.ts` (`import "server-only"`) expone `env()`, `envObligatoria()`, `envBooleana()`,
  `envNumero()`, `hayConexionSql()` y `exigirConexionSql()`. Se evalúa **de forma perezosa** (al primer uso),
  no al arrancar: el build no abre conexiones y una variable faltante se ve como error explícito en la primera consulta.
- **Variables** (solo nombres):

| Grupo | Variables |
|---|---|
| Sesión | `SESSION_SECRET` |
| BD (conexión) | `DB_SERVER`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`, `DB_ENCRYPT`, `DB_TRUST_SERVER_CERT` |
| BD (esquemas) | ninguna en este portal: son fijos (`tickets`, `tecnico`, `clientes`, `seguridad`) |
| BD (pool/tiempos) | `DB_POOL_MAX`, `DB_POOL_IDLE_MS`, `DB_CONNECT_TIMEOUT_MS`, `DB_REQUEST_TIMEOUT_MS` |
| BD (migraciones) | `DB_MIGRATIONS_USER`, `DB_MIGRATIONS_PASSWORD` |
| Diagnóstico | `HEALTHCHECK_TOKEN` |
| Negocio | `RESERVA_PLAZO_SEG`, `DATA_SOURCE` (ver §9) |
| Push / correo / cron | `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `RESEND_API_KEY`, `CORREO_REMITENTE`, `CORREO_DOMINIOS`, `CORREO_AVISOS_REMITENTE`, `AVISOS_CORREO_ACTIVO`, `APP_URL`, `CRON_SECRET` |
| Tests | `TEST_DB_SERVER`, `TEST_DB_PORT`, `TEST_DB_USER`, `TEST_DB_PASSWORD` |
| Vercel (inyectadas) | `VERCEL_*`, `NX_DAEMON`, `TURBO_*` (en `.env.production` por el `pull`; no se configuran a mano) |

## 4. Conexión a la BD

- **Motor**: SQL Server. **Driver**: `mssql`/tedious (`serverExternalPackages: ["mssql","tedious"]` en `next.config.ts`).
  No hay JPA, ORM ni procedimientos almacenados: SQL parametrizado + vistas (`v_*`) + una secuencia (`seq_folio_visita`) + triggers.
- **Pool** (`lib/db/pool.ts`): una `Promise<ConnectionPool>` perezosa en módulo; si falla o el servidor lo cierra, se
  descarta para reconectar. `lib/db/config.ts` arma la config: `max` (default 4, bajo por serverless), `min 0`,
  `idleTimeoutMillis 30 s`, `connectionTimeout`/`requestTimeout` 15 s. Rechaza `DB_ENCRYPT=false` en producción,
  avisa si `DB_TRUST_SERVER_CERT=true` en producción y no admite `DB_TRUSTED_CONNECTION`.
- **Esquemas** (`lib/db/esquema.ts`): ninguna consulta escribe el esquema; usan el proxy `T`
  (`` `FROM ${T.visita}` `` → `tecnico.visita`). En este portal los cuatro esquemas son fijos. Todo objeto debe
  estar en la lista cerrada `OBJETOS_POR_ESQUEMA` (un test avisa si no existe en el script).
- **Utilidades** (`lib/data/sql.ts`): `consulta`, `consultaCon` (parametrizada), `ejecutar`, `enTransaccion`
  (con `UPDLOCK` donde hace falta), `paramIds/subIds` (`IN` vía `OPENJSON`), `agrupar`, y formateadores de fecha
  **en SQL** (`CONVERT(... ,23/108/126)`) para no depender del huso del servidor. `bigint` llega como string → `num()`.
- **Versión del esquema**: `tecnico.schema_version`; la app exige `VERSION_ESQUEMA` y `/api/salud` la informa.
- **Migraciones**: archivos `sql/migracion-NNN-*.sql` idempotentes, aplicados con `npm run migrar -- --aplicar` con una
  cuenta de DDL **distinta** de la de la app (`DB_MIGRATIONS_*`).

## 5. Autenticación, autorización, sesión, CORS

- **Login**: correo + contraseña contra `seguridad.usuario` (`password_hash` bcrypt). Mensaje único ante cualquier
  fallo; se gasta un bcrypt señuelo si el correo no existe (anti-enumeración); freno por intentos (`intento_login`);
  `registrarAcceso`; `debe_cambiar_password`.
- **Sesión** (`lib/session.ts`): token `base64url(payload).base64url(HMAC-SHA256)` con **Web Crypto** (apto para
  `proxy.ts`). Payload `{uid, exp, sv, modo?}`. Cookie `dmc_session` httpOnly + `dmc_exp` (legible, solo la hora de
  vencimiento). Vigencia **45 min por inactividad**, renovada por `proxy.ts` cada ≥60 s. `sv` = `sesion_version` del
  usuario: cambiarla (clave, rol, desactivación) invalida todas las sesiones.
- **Doble verificación**: `proxy.ts` verifica la firma; `lib/auth.getSesion` (con `cache` de React) **relee el usuario**
  en cada petición (activo, versión, roles, permisos). El layout de cada área vuelve a comprobar.
- **Roles/permisos**: roles `ADMIN | COORDINADOR | TECNICO` (`seguridad.usuario_rol`); "modo" `panel | tecnico`;
  permisos `"<módulo>.<acción>"` definidos en código (`lib/permisos.ts`), asignados por rol en `seguridad.rol_permiso`.
  El ADMIN tiene todos sin depender de tablas. Cada Server Action comprueba `tiene(sesion.permisos, "...")`.
- **CSP** (`lib/csp.ts` + `proxy.ts`): nonce por petición, `strict-dynamic`; publicada como **Report-Only** con
  `/api/csp-reporte`. Más cabeceras de seguridad en `next.config.ts` (HSTS, nosniff, X-Frame-Options DENY, etc.).
- **CORS**: no hay configuración. Las mutaciones son Server Actions (mismo origen, protección CSRF de Next) y no hay
  API REST pública para CRUD; las rutas `api/*` exigen sesión (excepto `salud` y `cron`, con token propio).

## 6. Convenciones

- **Errores**: las acciones devuelven un estado tipado (`{ error: string | null }`, `{ ok, error }`); el detalle va a
  `lib/log.ts` y el usuario recibe un mensaje genérico sin hosts ni credenciales. `redirect()` siempre **fuera** del
  `try/catch`. `app/error.tsx`, `loading.tsx` y `not-found.tsx` por área.
- **Validación**: `validar(esquema, valor, contexto)` (`lib/validacion/comun.ts`) devuelve `{ok, datos}|{ok:false,error}`,
  se aplica **después** de comprobar permisos y **antes** de tocar nada. Largos máximos alineados con las columnas.
- **Logging**: `lib/log.ts`, una línea JSON por evento (`ts`, `nivel`, `contexto`, `usuarioId`, `error`). Nunca datos personales.
  Acciones sensibles además en `lib/data/auditoria`.
- **Paginación/formato de respuestas**: no hay API REST; las listas se paginan/filtran en el servidor y las acciones
  devuelven estados para `useActionState`. Fechas como texto `YYYY-MM-DD` / `HH:mm`.
- **Nombres**: español, `snake_case` en SQL, `camelCase` en TS, un archivo por agregado en `lib/data`.
- **Estilo**: comentarios que explican el *porqué*; lo que se pueda probar sin BD se escribe como función pura.

## 7. Frontend

- Rutas por **área** (`/admin`, `/tecnico`) con `layout.tsx` que comprueba sesión/modo y carga referencias; componentes
  compartidos en `components/ui`. Mutaciones vía Server Actions (`useActionState`), sin capa `fetch` propia.
- Estado: proveedores de contexto (`ReferenciasProvider`, `UsuarioLocalProvider`) y borradores en `localStorage`.
- Estilos: Tailwind 4 + variables CSS (`--color-*`), fuentes con `next/font`. (Tema propio de cada sistema: no se replica.)

## 8. Testing, scripts, CI

- Vitest con 4 proyectos: `unidad`, `acciones`, `componentes` (jsdom), `bd` (base desechable local). `tests/setup/seguridad.ts`
  borra `DB_*` del entorno y reemplaza `getPool` por uno que rechaza: **ningún test toca SQL Server**.
- Scripts npm: `typecheck` (`next typegen && tsc --noEmit`), `lint`, `test*`, `hash-password`, `migrar`, `comparar-esquema`, `secreto`.
- CI (`.github/workflows/ci.yml`): `npm ci` → typecheck → lint → test → `npm audit --omit=dev --audit-level=high` → build con
  variables de relleno. Sin Docker.

## 9. Ambigüedades y posibles errores de la referencia (no copiados a ciegas)

1. **`DATA_SOURCE` no existe en el código de `sys_tecnicos`.** Aparece en `.env.development`/`.env.production` pero ningún
   archivo la lee, y `lib/env.ts` dice que "la aplicación ya no tiene modo de demostración". Es una variable huérfana.
   En el portal sí se implementa (lo pidió la tarea): `DATA_SOURCE=mock|db`. **Actualización: se retiró; el portal ya no tiene modo de demostración.**
2. `lib/session.ts` documenta que lo usa `middleware.ts` en runtime Edge; en Next 16 el archivo es `proxy.ts` (Node). El
   uso de Web Crypto sigue siendo válido. Comentario desactualizado, no se replica.
3. `lib/db/config.ts` menciona `mssql@11`, pero el `package.json` pide `^12.7.5` (y `@types/mssql ^9`). No se replica el número.
4. La CSP está en **Report-Only** (no bloquea). El portal tickets ya tenía una CSP real (con `unsafe-inline`) en
   `next.config.ts`: **se conserva esa** y no se adopta el modo Report-Only. Pasar a nonce queda como mejora aparte.
5. `package.json` se llama `sys_contigencia` (typo) y la versión de React está fijada exacta (`19.2.8`). No se replica.
6. En el directorio de la referencia hay `.env.production` y `.env.production.contingencia.bak` con valores reales
   (todos ignorados por git) y `docs/corte-dmc-core.md` con host/puerto/usuarios reales. **No se leyeron los valores ni se
   copiaron.** Conviene rotar esas credenciales si esos archivos salen de la máquina.
7. La cuenta de la app en `sys_tecnicos` **escribe** (intentos de login, último acceso, auditoría). El portal opera en
   **solo lectura**: esas escrituras no se pueden replicar contra la BD real (ver `docs/DATOS_PENDIENTES.md`).
8. El control de acceso de `sys_tecnicos` modela roles de **personal DMC** (ADMIN/COORDINADOR/TECNICO). No hay un rol de
   **cliente** de tienda; el portal lo necesita (ver `docs/DATOS_PENDIENTES.md`).

## 10. Qué se replica y qué se adapta

| Pieza | Decisión | Detalle |
|---|---|---|
| Stack (Next 16, React 19, TS strict, Tailwind 4, `mssql`, Zod 4) | **Tal cual** | Ya coincide. |
| `lib/env.ts` (`env`, `envObligatoria`, `envBooleana`, `envNumero`) | **Tal cual** | Más `DATA_SOURCE` (adaptación). |
| `lib/db/config.ts` + `pool.ts` | **Tal cual** | Pool perezoso, tiempos, reglas de TLS. |
| `lib/db/esquema.ts` (proxy `T`, grupos, `OBJETOS`) | **Se adapta** | Mismos grupos y mecanismo; `OBJETOS` solo con objetos verificados que lee el portal. |
| `lib/data/sql.ts` | **Se adapta** | Misma API; se añade un guardia de **solo lectura** (rechaza todo lo que no sea `SELECT`/`WITH`). Sin transacciones ni `ejecutar`. |
| `lib/log.ts` | **Tal cual** | |
| `lib/session.ts` (token HMAC Web Crypto, `sv`) | **Se adapta** | Mismo token firmado. Sin `modo` (el portal no tiene modo técnico); se conserva «Recordarme» (`rec`): 8 h o 14 días, renovado por inactividad en `proxy.ts`. |
| `proxy.ts` (verifica firma, renueva sesión) | **Tal cual** (mecanismo) | Rutas públicas propias. |
| `lib/csp.ts` (CSP con nonce, Report-Only) | **No se replica** | Se conserva la CSP real de `next.config.ts` (bloquea). Pasar a nonce es una mejora aparte. |
| `lib/auth.ts` (autenticar, `getSesion` con `cache`) | **Se adapta** | Sin escrituras en BD (sin `registrarAcceso`/`intento_login`): freno de intentos en memoria. Añade `exigirSesion()`. |
| `lib/password.ts` (bcrypt, señuelo) | **Tal cual** | |
| `lib/roles.ts`, `lib/permisos.ts` | **Se adapta** | Mismo formato `"<módulo>.<acción>"`; catálogo de módulos del portal. Roles de cliente provisionales. |
| `lib/validacion/*` (`validar`, Zod) | **Tal cual** (mecanismo) | Esquemas propios del portal. |
| `app/actions/*` (autoriza → valida → persiste) | **Se adapta** | Se mueve `lib/actions.ts` a `app/actions/`. Escrituras rechazadas en modo `db` (solo lectura). |
| `app/api/salud` (token, sin datos sensibles) | **Se adapta** | Comprueba conexión y esquema; sin catálogos de visitas. |
| Cabeceras de seguridad en `next.config.ts` | **Tal cual** | Sin `microphone/camera` (el portal no los usa). |
| `.env.example`, `.gitignore` de `.env*` | **Tal cual** (estructura) | Valores siempre placeholders. |
| Vitest + `tests/setup/seguridad.ts` | **Tal cual** | |
| ESLint, CI (`ci.yml`) | **Tal cual** | Build con variables de relleno. |
| `scripts/migrar`, `comparar-esquema`, `sql/migracion-*` | **No se replica** | El portal no migra la BD (solo lectura). |
| `lib/contratos`, push, correo, PDF de acta, cron, video | **No se replica** | Dominio de técnicos. El PDF de tickets ya existe y se conserva. |
| Áreas `/admin` y `/tecnico` | **No se replica** | El portal conserva su UI y rutas (`/(app)/...`). |
| Acceso a datos | **Distinto** | `lib/db/ejecutor.ts` (único punto de acceso a SQL Server). Ya no existe `DATA_SOURCE` ni un modo de demostración. |
|db` | **Nuevo** | Puerto `Repositorio` (`lib/data/repositorio.ts`) con adaptadores `mock` y `db`, fachada asíncrona en `lib/repo.ts`. |
| `instrumentation.ts` | **Nuevo** | Valida todo el entorno al arrancar el servidor y falla listando cada variable que falta. |
