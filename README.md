# Sistema de Tickets DMC (`sys-tickets-dmc`)

Portal web para que los clientes de DMC reporten y sigan las fallas de sus equipos de protección electrónica de artículos, con control de plazo (48 h), conversación por reporte, reportes y exportaciones.

Tres vistas, según la cuenta que entra:

| Cuenta | Entra a | Qué ve |
|---|---|---|
| Oficina del cliente (`CLIENTE_ADMIN`, `CLIENTE_OPERACIONES`) | `/portal` | Panel, Tickets, Tiendas, Reportes y Mi cuenta de **su** empresa. |
| Encargado de tienda (`CLIENTE_TIENDA`) | `/local` | Inicio, Reportar falla, Mis reportes, detalle del reporte y Soporte de **su** tienda. |
| Personal DMC (`ADMIN`, `COORDINADOR`) | `/mesa` | Mesa de ayuda (**pantallas pendientes**, ver [`docs/DATOS_PENDIENTES.md`](docs/DATOS_PENDIENTES.md)). |

Una cuenta que abre una ruta que no es la suya vuelve a su portal.

> **Una sola fuente de datos: la base `DMC_Core` (SQL Server 2022).** No hay modo de demostración, datos de ejemplo ni cliente fijo. Todo se lee con esquemas fijos (`tickets`, `tecnico`, `clientes`, `seguridad`) y siempre filtrado en el servidor por el `cliente_id` de la sesión.

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · `mssql` (tedious) · Zod · bcryptjs · pdf-lib · Vitest. Antes de tocar código Next.js lee la guía de `node_modules/next/dist/docs/` (ver `AGENTS.md`).

## Puesta en marcha

```bash
npm install
cp .env.example .env.local        # en PowerShell: Copy-Item .env.example .env.local
# completa .env.local (ver la tabla siguiente) y luego:
npm run dev
```

`.env.local` y `.env.development` están en `.gitignore`: **ninguna credencial entra al repositorio**. `.env.example` solo trae los nombres de las variables, sin valores.

## Variables de entorno

Descripción de cada una en [`.env.example`](.env.example). Al arrancar, `instrumentation.ts` valida todo el entorno y lista de una vez **cada** variable que falta.

| Variable | Obligatoria | Para qué |
|---|---|---|
| `SESSION_SECRET` | Sí | Firma de la cookie de sesión (mínimo 32 caracteres). `npm run secreto`. |
| `DB_SERVER`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | Sí | Conexión a `DMC_Core` con el login `dmc_app_portal`. |
| `ADJUNTOS_DIR` | Sí | Carpeta (ruta absoluta, fuera del repositorio) donde se guardan las fotos y videos de los reportes. |
| `DB_PORT`, `DB_ENCRYPT`, `DB_TRUST_SERVER_CERT` | No | Puerto (1433), TLS (true) y certificado (false). |
| `DB_POOL_MAX`, `DB_POOL_IDLE_MS`, `DB_CONNECT_TIMEOUT_MS`, `DB_REQUEST_TIMEOUT_MS` | No | Pool único y tiempos de espera. |
| `SOPORTE_TELEFONO` | No | Teléfono del botón "Llamar" de Soporte (portal de tienda). Sin él, el botón no se muestra. |

Estado del servicio: `GET /api/salud` responde `{"ok":true}` si la base contesta y `{"ok":false}` (503) si no. No expone nombres de servidor, versiones ni variables.

## Scripts

| Comando | Descripción |
|---|---|
| `npm run dev` / `build` / `start` | Desarrollo, compilación y servidor de producción |
| `npm run typecheck` | `next typegen && tsc --noEmit` |
| `npm run lint` | ESLint |
| `npm test` | Pruebas (Vitest). **Ninguna toca una base real**: usan un doble en memoria (`tests/dobles/base-falsa.ts`) |
| `npm run secreto` | Genera un valor para `SESSION_SECRET` |
| `npm run cuenta -- --cliente … --sucursal … --correo … --nombre … --perfil …` | Escribe un script SQL en `/sql` con el INSERT de una cuenta de cliente (hash bcrypt de una clave temporal). **No se conecta a la base.** |

## Base de datos

Todo cambio de base va como script en [`sql/`](sql/README.md): con cabecera (qué hace, orden, dependencias), sin `DROP` y repetible. **Los ejecuta una persona**; el código nunca ejecuta DDL ni scripts. Lo que la base todavía no tiene está en [`docs/DATOS_PENDIENTES.md`](docs/DATOS_PENDIENTES.md).

- Todas las lecturas pasan por `lib/db/ejecutor.ts` (pool único, consultas parametrizadas, reintento solo en cortes de conexión). Si la base no responde, la pantalla lo dice con un mensaje claro y el detalle (sin datos personales ni claves) va al log del servidor.
- Las escrituras (comentar, confirmar, reabrir, crear un reporte, escribir a soporte) van en una transacción y registran su `ticket_evento`.

## Estructura

```
app/
  (dmc)/portal  (dmc)/local  (dmc)/mesa   Las tres vistas, con sus estilos del prototipo
  login/                                   Ingreso
  actions/                                 Server Actions (auth, portal-tickets, local)
  api/salud  api/empresa/logo  api/local/reportes
components/dmc/                            Piezas de interfaz (portal, local, tickets, tiendas, reportes)
lib/
  db/        pool, ejecutor (único punto de acceso a SQL Server), errores, guardias, esquema (objeto T)
  data/      sql.ts (lecturas) y cuentas (login y sesión)
  dmc/       reglas del servicio (puras) y servidor/ (lecturas y escrituras por pantalla)
  adjuntos/  tipos (firmas de archivo) y almacen (interfaz de almacenamiento)
scripts/     generar-cuenta.mjs
sql/         scripts de la base (001 a 011)
tests/       unidad, acciones, api y dobles
docs/        prototipo, DATOS_PENDIENTES, ARQUITECTURA_REFERENCIA
```

## Varios clientes

El `cliente_id` sale **siempre** de la sesión (nunca de la URL, un formulario o un archivo) y se aplica en la consulta SQL. Un folio, tienda o equipo de otra empresa no existe (404 o rechazo). Las pruebas con dos clientes ficticios (A y B) y la prueba estática `tests/unidad/sin-datos-fijos.test.ts` lo vigilan.

## Seguridad

- Cookie `httpOnly`, `sameSite=lax`, `secure` en producción, firmada con HMAC‑SHA256. `proxy.ts` exige sesión en toda ruta; cada página vuelve a comprobarla.
- Cabeceras de seguridad y CSP en `next.config.ts`.
- Adjuntos: el tipo se decide por los primeros bytes del archivo (no por la extensión), solo fotos y videos de `sql/005`, hasta 6 archivos de 50 MB. Los nombres se limpian y la clave de almacenamiento sale de la sesión.
- **Limitación conocida:** el contador de intentos de login es en memoria (por instancia).

## Despliegue

1. Definir las variables obligatorias en el servidor (marcadas como secretas) y crear la carpeta de `ADJUNTOS_DIR`.
2. `npm run build` y `npm run start`. Servir siempre por HTTPS.
3. La subida de reportes (`POST /api/local/reportes`) admite hasta ~300 MB por petición y necesita un servidor con disco propio. **En Vercel el cuerpo de una función se limita a 4,5 MB**: allí hay que cambiar `lib/adjuntos/almacen.ts` por un servicio en la nube con subida directa.
4. El PDF requiere `public/dmc-logo.png` (ya está en `outputFileTracingIncludes`).
