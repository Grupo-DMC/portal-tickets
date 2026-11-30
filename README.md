# Plataforma de Tickets DMC (`sys-tickets-dmc`)

Portal web para que los clientes de DMC (retail: Falabella, Líder, Paris, Sodimac, Preunic, etc.) reporten y den seguimiento a fallas de sus equipos de protección electrónica de artículos (pórticos antihurto SD‑8088, SD‑601, SD‑602, RF4210 TX/RX), con control de SLA, historial por ticket, reportes y generación de actas en PDF.

> **Estado actual:** prototipo funcional que replica el diseño "Plataforma Tickets DMC". La arquitectura sigue la de `sys_tecnicos` (ver [`docs/ARQUITECTURA_REFERENCIA.md`](docs/ARQUITECTURA_REFERENCIA.md)). Los datos salen de un adaptador elegido con `DATA_SOURCE`: `mock` (demostración en memoria) o `db` (SQL Server `DMC_Core`; el portal todavía **solo lee** y no consulta `tickets`, ver [`docs/DATOS_PENDIENTES.md`](docs/DATOS_PENDIENTES.md)). Ver [Roadmap](#roadmap--pendientes).

---

## Tabla de contenidos

- [Stack](#stack)
- [Requisitos](#requisitos)
- [Puesta en marcha](#puesta-en-marcha)
- [Variables de entorno](#variables-de-entorno)
- [Scripts](#scripts)
- [Funcionalidades](#funcionalidades)
- [Rutas](#rutas)
- [Estructura del proyecto](#estructura-del-proyecto)
- [Arquitectura](#arquitectura)
- [Seguridad](#seguridad)
- [Modelo de datos](#modelo-de-datos)
- [Despliegue](#despliegue)
- [Convenciones de Git](#convenciones-de-git)
- [Roadmap / pendientes](#roadmap--pendientes)

---

## Stack

| Capa | Tecnología |
|---|---|
| Framework | [Next.js](https://nextjs.org/) 16 (App Router, Server Actions, `proxy.ts`) |
| UI | React 19, Tailwind CSS 4 (`@tailwindcss/postcss`) |
| Lenguaje | TypeScript 5.9 (modo `strict`) |
| Validación | Zod 4 |
| PDF | `pdf-lib` |
| Base de datos (previsto) | SQL Server vía `mssql` / `tedious` |
| Guard de servidor | `server-only` |

> ⚠️ Este proyecto usa una versión de Next.js con **cambios incompatibles** respecto a versiones anteriores (por ejemplo `proxy.ts` en lugar de `middleware.ts`). Antes de modificar convenciones de Next, consulta la documentación incluida en `node_modules/next/dist/docs/` (ver `AGENTS.md`).

## Requisitos

- Node.js 20.9 o superior (recomendado LTS actual)
- npm (el repo incluye `package-lock.json`)
- *(Futuro)* Acceso a una instancia de SQL Server

## Puesta en marcha

```bash
# 1. Instalar dependencias
npm install

# 2. Crear el archivo de entorno local
cp .env.example .env.local        # en PowerShell: Copy-Item .env.example .env.local

# 3. Levantar el servidor de desarrollo
npm run dev
```

Abre <http://localhost:3000>. Sin sesión serás redirigido a `/login`.

### Credenciales de demostración

Con `DATA_SOURCE=mock` el login valida contra la cuenta de demostración definida en `lib/data/mock/cuenta.ts` (usuario *Sofia Ayala*). **Con `DATA_SOURCE=db` esa cuenta no existe**: se autentica contra `seguridad.usuario`. No uses `mock` en un despliegue real.

## Variables de entorno

La lista completa, con una descripción por variable, está en [`.env.example`](.env.example) (único archivo de entorno versionado; solo placeholders). En desarrollo copia a `.env.local`, que tiene prioridad sobre `.env.development`; ambos están en `.gitignore`. En producción se definen en Vercel, marcadas como secretas.

| Variable | Cuándo es obligatoria | Descripción |
|---|---|---|
| `DATA_SOURCE` | Producción | `mock` o `db`. Sin ella, en desarrollo se usa `mock`; en producción el servidor no arranca. |
| `SESSION_SECRET` | Producción y `db` | Firma de la cookie de sesión (HMAC‑SHA256), mínimo 32 caracteres. `npm run secreto`. |
| `DB_SERVER`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` | `db` | Conexión a SQL Server. La base es `DMC_Core` y el login `dmc_app_portal`. Esquemas fijos: `tickets`, `tecnico`, `clientes`, `seguridad`. |
| `DB_PORT`, `DB_ENCRYPT`, `DB_TRUST_SERVER_CERT` | opcionales | Puerto (1433), TLS (true) y certificado. |
| `DB_POOL_MAX`, `DB_POOL_IDLE_MS`, `DB_CONNECT_TIMEOUT_MS`, `DB_REQUEST_TIMEOUT_MS` | opcionales | Pool y tiempos. |
| `PORTAL_CLIENTE_ID` | `db` | `clientes.cliente.id` del cliente que atiende el portal. |
| `HEALTHCHECK_TOKEN` | opcional | Habilita `GET /api/salud` (con `Authorization: Bearer`). Sin ella la ruta responde 404. |

Al arrancar, `instrumentation.ts` valida todo el entorno y, si falta algo, el servidor se detiene con un mensaje que lista **cada** variable faltante.

Healthcheck: `curl -H "Authorization: Bearer $HEALTHCHECK_TOKEN" http://localhost:3000/api/salud` (con `db` ejecuta `SELECT 1`; nunca devuelve credenciales).

## Scripts

| Comando | Descripción |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm run build` | Compilación de producción |
| `npm run start` | Sirve la compilación de producción |
| `npm run typecheck` | Verificación de tipos (`next typegen && tsc --noEmit`) |
| `npm run lint` | ESLint |
| `npm test` | Tests (Vitest); ninguno abre una conexión a la base |
| `npm run secreto` | Genera un valor aleatorio para `SESSION_SECRET` |

## Funcionalidades

- **Autenticación** con cookie de sesión firmada, opción "recordarme" (14 días vs. 8 horas) y bloqueo temporal tras 3 intentos fallidos (15 min).
- **Dashboard** con indicadores, gráficos (creados vs. resueltos, tendencia semanal, ranking de tiendas, tipos de falla).
- **Tickets**: listado con filtros, exportación y detalle con comentarios, línea de tiempo, cambio de estado y valoración (1–5).
- **Nueva solicitud**: formulario con tienda, equipo, tipo/subtipo de falla, prioridad, diagnóstico inicial, contacto y adjuntos (hasta 6 archivos, 25 MB; JPG, PNG, MP4).
- **SLA** de 48 horas con indicadores de cumplimiento.
- **Tiendas y equipos**: inventario de pórticos por tienda con tickets abiertos.
- **Reportes** y **configuración** de cuenta/usuarios.
- **Acta en PDF** por ticket (`pdf-lib`), incluyendo el logo `public/dmc-logo.png`.
- **Filtro de sucursal** global persistido en cookie.

### Ciclo de vida de un ticket

`Nuevo → Asignado → En terreno → En espera cliente → Resuelto → Cerrado`

Prioridades: `Baja`, `Media`, `Alta`, `Crítica`.

## Rutas

| Ruta | Descripción |
|---|---|
| `/` | Redirige a `/dashboard` |
| `/login` | Inicio de sesión (única ruta pública) |
| `/dashboard` | Panel de indicadores |
| `/tickets` | Listado de tickets |
| `/tickets/nueva` | Crear nueva solicitud |
| `/tickets/[id]` | Detalle del ticket (formato de id `TKT-AAAA-NNNN`) |
| `/tickets/[id]/acta` | Descarga del acta en PDF (route handler) |
| `/tickets/export` | Exportación de tickets (route handler) |
| `/tiendas`, `/tiendas/[id]` | Listado y detalle de tienda |
| `/equipos` | Inventario de equipos |
| `/reportes` | Reportes |
| `/configuracion` | Configuración de cuenta y usuarios |

## Estructura del proyecto

```
sys_tickets/
├── app/
│   ├── (clasico)/             # Pantallas anteriores, con su layout raíz y globals.css
│   │   ├── (app)/             # Grupo autenticado: dashboard, tickets, tiendas, equipos, reportes, configuración
│   │   └── (admin)/           # Panel de administración
│   ├── (dmc)/                 # Sistema de Tickets: portal/, local/, mesa/, muestra/ y estilos/ propios
│   ├── login/                 # Pantalla pública de acceso (layout.tsx reutiliza el de (clasico))
├── app/actions/              # Server Actions (auth, sucursal, tickets): autorizan → validan → persisten
├── app/api/salud/            # Healthcheck con token
├── lib/
│   ├── data/                  # Capa de datos: repositorio.ts (puerto), mock/ (demo), db/ (SQL Server, solo lectura), sql.ts
│   ├── db/                    # config.ts, pool.ts, esquema.ts (objeto T)
│   ├── validacion/            # Esquemas Zod de entrada
│   ├── repo.ts                # Fachada asíncrona que usan páginas y acciones
│   ├── auth.ts  session.ts  password.ts  roles.ts  permisos.ts
│   ├── env.ts  log.ts  types.ts  catalogos.ts  ticket.ts
│   ├── filtros.ts  format.ts  # Utilidades
├── instrumentation.ts         # Valida el entorno al arrancar
├── docs/                      # ARQUITECTURA_REFERENCIA.md, DATOS_PENDIENTES.md
├── tests/                     # Vitest (unidad, acciones, api)
├── public/                    # Estáticos (dmc-logo.png)
├── proxy.ts                   # Barrera de autenticación (reemplaza a middleware)
├── next.config.ts             # Cabeceras de seguridad, CSP, paquetes externos
├── .env.example               # Plantilla de variables de entorno (solo placeholders)
└── AGENTS.md                  # Instrucciones para asistentes de IA
```

## Arquitectura

- **Repositorio como frontera de datos.** La app consume `lib/repo.ts` (fachada asíncrona) y nunca un adaptador directamente. `DATA_SOURCE=mock|db` elige el adaptador (`lib/data/index.ts`) sin tocar ninguna pantalla. El adaptador `db` solo ejecuta `SELECT` (guardia en `lib/data/sql.ts`) y rechaza toda escritura con `SoloLecturaError`.
- **Server Actions** (`app/actions/*`) para mutaciones: comprueban permiso (`lib/permisos.ts`), validan con Zod (`lib/validacion/*`) y revalidan rutas.
- **Defensa en capas de autenticación:** `proxy.ts` bloquea toda ruta sin sesión válida; el layout `(app)` y los route handlers vuelven a verificar.
- **Estado en memoria (solo `mock`):** el store de tickets vive en `globalThis` y se reinicia al reiniciar el servidor.

## Seguridad

- Cookie `httpOnly`, `sameSite=lax`, `secure` en producción, firmada con HMAC‑SHA256 y comparación en tiempo constante (`timingSafeEqual`).
- Cabeceras en `next.config.ts`: `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Strict-Transport-Security`. `X-Powered-By` desactivado.
- Entrada validada con Zod (ids de ticket con regex estricta, límites de longitud y de adjuntos).
- `server-only` impide que módulos sensibles (`session`, `repo`) lleguen al cliente.
- **Limitación conocida:** el contador de intentos de login es en memoria (no sirve con varias instancias) y las credenciales son de demostración.
- `.gitignore` excluye `.env*` (excepto `.env.example`), llaves/certificados, respaldos de BD y cargas de usuario. **Nunca subas secretos al repositorio.**

## Modelo de datos

Tipos en `lib/types.ts`; datos de demostración en `lib/data/mock/semilla.ts`; mapeo a la base en `lib/data/db/`. El esquema real de tickets está en [`sql/`](sql/README.md) y lo que falta, en [`docs/DATOS_PENDIENTES.md`](docs/DATOS_PENDIENTES.md):

- **Ticket**: id `TKT-AAAA-NNNN`, tienda, equipo (serie), estado, prioridad, tipo/subtipo de falla, descripción, técnico, fechas, horas transcurridas, comentarios, línea de tiempo, valoración.
- **Tienda**: id, nombre, comuna, contacto y lista de equipos.
- **Equipo**: serie, modelo (`SD-8088`, `SD-601`, `SD-602`, `RF4210 TX/RX`), ubicación.
- **Usuario / cuenta**: perfil (Administrador de cuenta, Jefe de local, Operaciones) y tiendas asignadas.

Tipos de falla: Conectividad, Falsa alarma, No detecta etiquetas, Daño físico, Energía, Sincronización TX/RX, Otros.

## Despliegue

1. Definir `SESSION_SECRET` (≥ 32 caracteres) en el entorno del proveedor.
2. `npm run build` y `npm run start` (o plataforma compatible con Next.js, p. ej. Vercel).
3. Servir siempre por HTTPS (la cookie es `secure` y se envía HSTS).
4. El PDF requiere `public/dmc-logo.png` en el bundle; ya está configurado en `outputFileTracingIncludes`.

## Convenciones de Git

- El archivo `.gitignore` está pensado para que `git add .` sea seguro: no incluye dependencias, builds, secretos, logs, respaldos de BD ni archivos de editor/SO.
- Se **versionan**: código fuente, `package-lock.json`, `.env.example`, `AGENTS.md`, `README.md`.
- `AGENTS.md` lo regenera `next dev`; confírmalo junto con tu trabajo para mantener limpio el árbol.
- Antes de hacer commit: `npm run typecheck`.

```bash
git init
git add .
git status          # revisa que no aparezcan .env, node_modules ni .next
git commit -m "chore: commit inicial"
```

## Roadmap / pendientes

- [x] Capa de datos con adaptadores `mock` / `db` (solo lectura).
- [ ] Consultar y escribir en el esquema `tickets` de `DMC_Core` (aplicado; ver `docs/DATOS_PENDIENTES.md`).
- [ ] Usuarios de clientes en BD (rol y vínculo a cliente/sucursal) y alcance por tienda.
- [ ] Habilitar escritura (tickets, comentarios, auditoría) cuando se decida.
- [ ] Rate limiting de login persistente (Redis/BD).
- [ ] Persistencia y almacenamiento de adjuntos.
- [ ] Notificaciones por correo en cambios de estado.
- [x] Pruebas unitarias (Vitest). [ ] Pruebas e2e.
