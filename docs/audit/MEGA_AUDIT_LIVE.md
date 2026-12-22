# Auditoría Mega Multi-Agente RAPIDY — Documento vivo

- **Fecha:** 2026-12-21
- **Rama:** `master` @ `2044381` (sincronizada con `origin/master` y `origin/main`)
- **Objetivo:** auditar, depurar y dejar RAPIDY funcionando al 100% con 5 subagentes en paralelo.
- **Tablero Trello:** `Rápido` (`6b20678465a1cfd57453c6f4`) → lista `backlog` (`6b20679df640756c47f0b762`) — https://trello.com/b/FJ78wco8

## Estado de ejecución

| # | Subagente | Dominio | Estado | Sesión |
|---|-----------|---------|--------|--------|
| 1 | Infraestructura, Dependencias y Datos | configs, deps, env, db, scripts | COMPLETADO | ses_d657569b1ffe9AYIJrJxRUWGOS |
| 2 | Backend Core, Lógica y Seguridad | server/** (excepto integraciones), contracts/** | EN CURSO | ses_d657569b0ffeFYZXwRDI9QGpHw |
| 3 | APIs Externas, Webhooks e Integraciones | server/lib integraciones, wallet-router, wa/web-push routers | COMPLETADO (+fixes QA enviados) | ses_d6575699dffdAozKXdP5n1HXsA |
| 4 | Frontend, Estado y Flujos UI/UX | src/** (excepto src/audit/**) | COMPLETADO | ses_d65756993ffeAsicR7y3QvSzD2 |
| 5 | QA, Testing y Verificación | src/audit/**, docs/audit/MEGA_QA_BASELINE*.md (solo lectura en producción) | COMPLETADO | ses_d65756990ffewXIWn6seMWXQmj |

## Perímetros exclusivos de edición (anti-colisión)

- **S1:** `package.json`, `package-lock.json`, `tsconfig*.json`, `vite.config.ts`, `vitest.config.ts`, `eslint.config.js`, `drizzle.config.ts`, `Dockerfile`, `.dockerignore`, `.gitignore`, `.env.example`, `vercel.json`, `capacitor.config.json`, `render.yaml.bak`, `index.html`, `api/**`, `public/**`, `db/**`, `scripts/**`, `count_orders.ts`, `.backend-features.json`, `android/**`.
- **S2:** `server/**` y `contracts/**`, EXCEPTO los archivos asignados a S3.
- **S3:** `server/lib/firebase.ts`, `admin-web-push.ts(+test)`, `wallet-whatsapp.ts(+test)`, `wallet-whatsapp-status.ts(+test)`, `wallet-reminders.ts`, `wallet-reminder-stage.ts(+test)`, `otp.ts(+test)`, `chat-media.ts(+test)`, `road-delivery.ts(+test)`, `driverRouting.ts(+test)`, `http.ts`, `server/wallet-router.ts(+test)`, `server/admin/wa-templates-router.ts`, `server/admin/web-push-router.ts`.
- **S4:** `src/**` EXCEPTO `src/audit/**`.
- **S5:** solo archivos nuevos en `src/audit/**` y `docs/audit/MEGA_QA_BASELINE_2026-12-21.md`. Sin editar producción, tests existentes ni configs.
- **Orquestador:** `docs/audit/MEGA_AUDIT_LIVE.md`, Trello, integración, commits y verificación final.
- **Regla común:** ningún subagente ejecuta `git add/commit/checkout/reset/stash` ni `npm install` (salvo S1 para dependencias) ni formatea el repo completo.

## Baseline (antes de cambios)

Capturado por el orquestador el 2026-12-21 ~16:34:

- `npx tsc -b --pretty false` → **FALLA (exit 2)**:
  - `contracts/phone.ts(1,85): error TS2307: Cannot find module 'libphonenumber-js/max'`
  - `server/lib/admin-web-push.ts(1,34): error TS2307: Cannot find module 'web-push'`
- `npx vitest run --reporter=dot` → **4 suites fallan, 17 pasan, 1 skipped** (53 tests pasan, 3 skipped):
  - `contracts/phone.test.ts` — falta `libphonenumber-js/max`
  - `server/order-road-pricing.test.ts` — falta `libphonenumber-js/max`
  - `server/lib/otp.test.ts` — falta `libphonenumber-js/max`
  - `server/lib/admin-web-push.test.ts` — falta `web-push`
- `npx eslint .` → **352 problemas (11 errores, 341 warnings)**. Errores incluyen:
  - `src/pages/driver/DriverWallet.tsx:238` refs durante render (`react-hooks/refs`)
  - `src/pages/partners/Apply.tsx:180` `useLocation` dentro de callback (`react-hooks/rules-of-hooks`)
  - resto pendiente de listar por S1/S4/S5.

## Hallazgos y correcciones

### Orquestador (fuera de perímetros / integración)

- **S5-04 (P1) corregido:** `.env` `VITE_NOMINATIM_BASE_URL` tenía typo `nominatim.opensatreetmap.org` → reemplazado por `nominatim.openstreetmap.org`.
- **S5-05 (P2) corregido:** eliminada línea `NODE_ENV=production` de `.env` local para evitar warning de build y ramas productivas en local.
- **Docs actualizados:** `docs/production/ENVIRONMENT.md` (NEUROCHAT_TIMEOUT_MS validado por `env.ts`, nueva sección de variables de auditoría, OTP dev sin imprimir código); `docs/production/DEPLOYMENT.md` (Node 24/≥22.12, readiness/metrics/cron, migraciones al arranque); `docs/production/DATABASE.md` (nota 20 migraciones/snapshots); `docs/production/PAYMENTS.md` (§5.1/5.2 y exposición de comprobantes).

_(se completa conforme llegan los reportes de los subagentes)_

### S1 — Infraestructura, Dependencias y Datos

**Estado:** COMPLETADO · 39 archivos modificados + 3 nuevos (`db/safety.ts`, `scripts/start.mjs`, `scripts/lib/safety.mjs`) · `tsc -b` 0 · Vitest 39 passed/1 skipped, 156 tests OK · `npm run build` 0 sin warning de chunks · `eslint . --quiet` 0 errores · `db-migrate-check` 0 errores.

| ID | Sev | Archivo | Bug / fix |
|---|---|---|---|
| S1-01 | P0 | `node_modules/`, `package-lock.json` | `node_modules` incompleto (faltaban `libphonenumber-js`, `web-push`, `@types/web-push`). `npm install` restauró árbol; tsc/tests/build verdes. |
| S1-02 | P1 | `Dockerfile`, `package.json` | Node 20 incompatible con firebase-admin@14/Capacitor 8/Vite plugin (exigen ≥22.12) y EOL. Docker a `node:24-bookworm-slim`; `engines.node >=22.12.0`. |
| S1-03 | P1 | `package.json`, `package-lock.json` | 6 vulnerabilidades críticas y 18 altas. Actualizados `@capacitor/android`, `firebase-admin`, `hono`, `@hono/node-server`, `react-router`, `zod`, `vite`, `vitest`, `postcss`, `esbuild`; `npm audit fix`; eliminados `@types/bcryptjs`, `tw-animate-css`. |
| S1-04 | P1 | `package.json`, `scripts/start.mjs` | `start` con sintaxis env POSIX fallaba en Windows. Nuevo `scripts/start.mjs` cross-platform. |
| S1-05 | P1/P0 | `db/seed.ts`, `empty-db.ts`, `clean-test-data.ts`, `db/safety.ts` | `db:seed` borraba 12 tablas sin guard, password fallback `admin123`, fallaba por FKs nuevas. `safety.ts` fail-closed (prod/loopback/flag), borrado FK-safe de todas las tablas + secuencias, password admin obligatorio ≥12. |
| S1-06 | P1 | `db/create-test-users.ts` | Imprimía credenciales, passwords fijas débiles y sobrescribía admin. Sin logs sensibles, exige envs, guard loopback/prod, reset admin solo con flag explícito. |
| S1-07 | P1 | `scripts/e2e-smoke.mjs` | Borraba TODA `otp_verifications`. Acotado al teléfono de prueba con guard local. |
| S1-08 | P1 | varios scripts smoke/e2e | POST sin cabecera `Origin` (CSRF 403 en prod) y sin timeout. Añadido `Origin` y `AbortSignal.timeout(20s)` en todos. |
| S1-09 | P1 | `scripts/admin-api-smoke.mjs` | Restauraba settings/comisión/driver solo en `try`, usaba `driver_id=1` fijo. Restauración en `finally` y driver dinámico. |
| S1-10 | P1 | `scripts/db-restore-check.mjs` | Solo exigía 15 tablas (faltaban 10); `--restore` exigía `DATABASE_URL`. 25 tablas requeridas + `RESTORE_CHECK_ADMIN_URL`. |
| S1-11 | P2 | `vercel.json`, `api/vercel.ts` | Rewrite `/api/vercel.ts` incorrecto, catch-all SPA no-op, sin headers ni cron. Corregido rewrite, fallback `/index.html`, headers CSP/HSTS/etc., schema Vercel y cron horario. |
| S1-12 | P2 | `api/vercel.ts`, `vercel.json` | En Vercel no corrían jobs de limpieza/cobranza. Cron llama `/api/cron/maintenance` (CRON_SECRET) y `api/vercel.ts` inicia recordatorios wallet por instancia; export single-pass pendiente S3. |
| S1-13 | P2 | `.env.example`, `.dockerignore`, `.gitignore`, `render.yaml.bak`, `capacitor.config.json` | Variables faltantes documentadas (GOOGLE_ROUTES_API_KEY, DB_*_TIMEOUT/POOL, HOST, PILOT_*, ENV_FILE, E2E_*, METRICS_TOKEN, TRUST_PROXY_HOPS, CRON_SECRET, etc.), GEOAPIFY comentario corregido, backups ignorados, `.env*` ignorado salvo example, render.yaml sanitizado, capacitor sin cleartext/bundledWebRuntime. |
| S1-14 | P2 | `scripts/admin-smoke.mjs`, `redirect-smoke.ts`, tsconfig, package.json | `admin-smoke` sin asserts/exit code; `redirect-smoke` sin fallo por pageerror, hardcodeaba customerId/BASE/Chromium, fuera de tsconfig. Corregido + scripts npm nuevos (`db:check`, `db:backup`, `db:restore-check`, smokes). |
| S1-15 | P2 | `eslint.config.js` | No ignoraba `android/app/build/**` (2 errores lint). Ignorados generados/directorios de artefactos. |
| S1-16 | P2 | `scripts/e2e-driver-smoke.mjs` | Insertaba chat con `driver_id=1` fijo. Ahora busca driver por teléfono normalizado. |
| S1-17 | P2 | `scripts/ensure-partner-schema.mjs` | Conectaba con defaults si faltaba `DATABASE_URL`; catch enmascaraba `PARTNER_SCHEMA_INCOMPATIBLE`. Corregido. |
| S1-18 | P2 | tsconfigs, `vitest.config.ts`, `vite.config.ts` | Configs sin typecheck, alias `db` faltante en vitest, `@assets` muerto, tests `.tsx` no incluidos, redirect-smoke fuera. Corregido. |
| S1-19 | P2 | `vite.config.ts` | Chunk `export` 708 KB. Split `export` (jspdf) y `sheets` (xlsx) → sin warning >500 KB. |
| S1-20 | P2 | `count_orders.ts` | Cargaba toda la tabla en memoria, no cerraba pool, exit 0 en error. `count(*)`, `closeDb()`, exit 1. |
| S1-21 | P2 | `db/check-db.ts` | Imprimía PII (emails, teléfonos, direcciones, valores settings). Salida saneada. |
| S1-22 | P2 | `db/migrations/meta`, `0005`, `0008` | `0005` sin snapshot (warning Drizzle); `0008` añade y usa enum value en misma migración (riesgo 55P04 PG<18). Solo reporte; no se editaron migraciones aplicadas. |
| S1-23 | P2 | `Dockerfile`, `scripts/ensure-release-schema.mjs` | Contenedor migra 12–19 al arrancar contra docs; flujo legacy `rapidy_release_migrations` puede chocar con drizzle migrate. Solo reporte (decisión de deploy). |
| S1-24 | P2 | `package.json` (`xlsx@0.18.5`) | 1 vulnerabilidad alta sin fix npm (prototype pollution/ReDoS). Solo reporte; evaluar migrar a exceljs/SheetJS ≥0.20.x. |
| S1-25 | P3 | devDependencies | 14 vulnerabilidades dev-only transitivas (capacitor cli, hono dev-server, drizzle-kit). Solo reporte. |
| S1-26 | P3 | `db/relations.ts`, `google-services.json`, `build.gradle` | Relaciones parciales sin consumidores; `google-services.json` con placeholder trackeado; `signingConfig` release siempre asignado. Solo reporte. |

**Cross-domain pendiente S1:**
- `docs/production/ENVIRONMENT.md` actualizar matriz con variables nuevas reales (`DB_IDLE_TIMEOUT_MS`, `DB_CONNECT_TIMEOUT_MS`, `DB_STATEMENT_TIMEOUT_MS`, `DB_POOL_MAX`, `HOST`, `PILOT_*`, `ENV_FILE`, `E2E_STRICT_UI_DELETE`, `E2E_CUSTOMER_ID`, `RAPIDY_ALLOW_DESTRUCTIVE_SEED`, `RAPIDY_RESET_TEST_ADMIN`, `METRICS_TOKEN`, `CRON_SECRET`, `TRUST_PROXY_HOPS`, `GEOAPIFY_API_KEY`, `GOOGLE_ROUTES_API_KEY`, wallet) — orquestador.
- `docs/production/DEPLOYMENT.md` (Node 20→24/≥22.12, cron Vercel, Docker ensure-*-schema) y `DATABASE.md` (12→20 migraciones, snapshot 0005) — orquestador.
- `scripts/set-admin-password.mjs`: parser manual `.env` (soportar dotenv) y no imprimir email.
- `server/lib/wallet-reminders.ts` (S3): export single-pass para cron fiable Vercel.
- `android/google-services.json` + signingConfig condicional — backlog.
- `xlsx` vulnerabilidad sin fix — backlog.

### S2 — Backend Core, Lógica de Negocio y Seguridad

**Estado:** COMPLETADO · 27 archivos modificados + 6 nuevos · `tsc -b` exit 0 · 31 test files passed, 1 skipped; 129 tests passed, 3 skipped · eslint perímetro 0 errores.

| ID | Sev | Archivo | Bug / fix |
|---|---|---|---|
| S2-01 | P1 | `customer-router.ts`, `driver-router.ts`, `login-router.ts` | Logout cliente/driver no revocaba `session_version`; driver logout no atómico frente a `acceptOrder`. Revocación atómica con bloqueo de fila y pedido activo. |
| S2-02 | P1 | `admin-auth.ts`, `merchant-auth.ts`, `driver-auth.ts`, `customer-auth.ts`, `context.ts`, `boot.ts`, `login-router.ts`, `admin-router.ts` | Tokens sin `sessionVersion` se saltaban comparación; refresh podía competir con logout (TOCTOU). `sessionVersion` obligatorio y reemisión estricta. |
| S2-03 | P1 | `login-router.ts` | Schema permitía email+phone; rate limit crecía sin cota; email admin con mayúsculas no logueaba. Corregido + poda de intentos + `lower(email)`. |
| S2-04 | P2 | `lib/cookies.ts`, `*-auth.ts` | `Secure` desactivable con `X-Forwarded-Host: localhost`; borrado sin `Secure/SameSite`; `Max-Age=0` omitido. Corregido con `serializeSessionCookie`. |
| S2-05 | P1 | `order-router.ts` sendPaymentReceipt | Lectura de estado fuera de tx sin lock: aprobación admin concurrente sobrescribible; no sincronizaba commerce status. Lock `FOR UPDATE` + revalidación + sync + eventos post-commit. |
| S2-06 | P1 | `admin/orders-router.ts` updateOrderStatus | No usaba `canTransition`, permitía saltos/rechazar pagos aprobados, sin motivo, asignaba driver sin condiciones. Ahora transiciones válidas, motivo obligatorio, requisitos y locks. |
| S2-07 | P1 | `admin/orders-router.ts` assignDriver | Orden de locks invertido (deadlock), no validaba allReady/online real, reasignación sobrescribía comisión congelada y duplicaba historial. Locks pedido→driver, idempotencia, `forceReassign`. |
| S2-08 | P1 | `driver-router.ts` | Locks driver→pedido deadlock con admin; `acceptOrder` aceptaba no-online; emisiones dentro de tx; carreras con logout. Orden único pedido→driver, emisiones post-commit, respuestas sin datos internos. |
| S2-09 | P1 | `order-router.ts` updateMerchantOrderStatus | Cancelación de comercio con driver asignado dejaba driver `busy`; repetir cancelación fallaba. Libera driver y no-op idempotente. |
| S2-10 | P1 | `order-router.ts` updateStatus; `contracts/orderStatus.ts` | Camino admin sin congelar comisión/capacidad/online/checklist; cliente podía cancelar `preparing` y reactivar pago rechazado. Validaciones equivalentes + `ROLE_ALLOWED.customer` solo `cancelled`. |
| S2-11 | P2 | `order-router.ts`, `driver-router.ts` | Fugas de comisión/settlement/idempotencyKey/commissionRate/commerceStatuses/customerPhone a cliente/driver. Proyecciones por rol. |
| S2-12 | P2 | `order-router.ts` getCommerceOrders | Devolvía totales globales y comisión global a comercio multi-comercio. Proyección acotada al comercio (`total`, `commerceCommission` snapshot). **Cambio de contrato para S4.** |
| S2-13 | P2 | `order-router.ts` buildQuote/create | Productos `adminPaused` cotizables; tasas inválidas → `NaN`; snapshot de comisión recalculado en tx. Corregido. |
| S2-14 | P2 | `admin/settings-router.ts`, `order-router.ts` | `delivery_fee`/`min_order_amount` aceptaban 0; fechas inválidas (`2026-02-31`). Validación `>0` y fecha calendario real. |
| S2-15 | P2 | `commerce-router.ts` | Permisos devolvían Error 500 en vez de FORBIDDEN; lat/lng sin rango; `getById` no filtraba `adminPaused` legacy. Corregido. |
| S2-16 | P2 | `admin/commerces-router.ts` | Desactivar/suspender no cerraba local, no pausaba productos ni revocaba sesión merchant; alto de merchant sin email en comercio; `unionId` por timestamp colisionable; búsqueda sin normalizar; activación con coords vacías. Corregido en tx. |
| S2-17 | P2 | `admin/orders-router.ts`, `admin/products-router.ts`, `product-router.ts`, `admin/drivers-router.ts` | `orderDetail` exponía `sessionVersion`; borrado producto 500 por FK en carrera; duplicados teléfono driver solo exactos; update inexistente undefined. Corregido (23503→CONFLICT, últimos 9 dígitos, NOT_FOUND). |
| S2-18 | P2 | `chat-router.ts` | `input.as` de otro rol caía al viewer por prioridad en vez de FORBIDDEN. `resolveViewerForRole` obligatorio. |
| S2-19 | P2 | `events.ts`, `lib/order-ready.ts` | `commerce_ready` parcial enviaba push antes de todos listos y duplicaba push; consultas DB para eventos no notificables. Corregido con `allReady`/dedupe. |
| S2-20 | P1/P2 | `customer-router.ts` requestOtp/verifyOtp/register/deleteAccount | Rate limit check→envío→insert no atómico; intento consumido si proveedor falla; dos verificaciones concurrentes marcaban `failed` fila válida; registro concurrente sin lock. Advisory locks + rollback atómico de intento + atomicidad. |
| S2-21 | P2 | `customer-router.ts` refresh/logout | `decodeURIComponent` manual podía lanzar 500 con cookie malformada; logout no revocaba. `cookie.parse` + revocación de versión + FCM. |
| S2-22 | P3 | `lib/env.ts` | Comentario desactualizado sobre OTP en consola. Corregido. |
| S2-23 | P3 | `login-router.ts`, `customer-router.ts`, `partner-router.ts`, `lib/client-ip.ts` | Rate limit usaba primer `X-Forwarded-For` spoofeable y sin validar longitud (rompía varchar(64)). `getClientIp` con último salto, `TRUST_PROXY_HOPS`, validación/truncado. Tests nuevos. |
| S2-24 | P3 | `boot.ts` | 16 `catch {}` vacíos en SSE/cleanup. Reemplazados por logger estructurado + métricas SSE, sin catches vacíos. |
| S2-25 | P2 | `boot.ts` | Sin requestId, readiness ni métricas. Añade `X-Request-Id`, `/api/health/ready`, `/api/metrics` (Bearer `METRICS_TOKEN` tiempo constante), métricas tRPC. |
| S2-26 | P2 | `boot.ts` | En Vercel se omitían limpieza de expedientes y recordatorios wallet. Añade `/api/cron/maintenance` protegido con `CRON_SECRET` (limpieza socios); recordatorios wallet requieren export one-shot S3. `vercel.json` cron pendiente S1. |
| S2-27 | P3 | `boot.ts`, `index.html`, `vercel.json` | CSP `script-src 'unsafe-inline'` necesaria por 2 scripts inline en `index.html`/`dist`. No se cambió para no romper app; plan de hashes/assets pendiente. |
| S2-28 | P2 | `contracts/privacy-contacts.ts`, páginas legales, docs | Buzones inconsistentes; no hay buzón institucional verificado en repo. Solo reporte; decisión de producto + alineación S4. |
| S2-29 | P2 | `admin/commerces-router.ts` updateCommerce | Activar suspendido/inactivo dejaba sesión vieja/local abierto; `suspended` sin side effect. Cierre y revocación de sesión en `inactive`/`suspended`. |
| S2-30 | P2 | `admin/orders-router.ts` | `assignDriver` emitía `driver_assigned` sin push cliente ni aviso a driver anterior. Emite `status_update`, `order_unassigned`, `order_assigned`, `order_status`. |

**Cambios de contrato/impacto para S4 (integración):**
1. `contracts/orderStatus.ts`: `ROLE_ALLOWED.customer` = `["cancelled"]`; `canTransition(..., "customer")` usa `customerCanCancel(from)`.
2. `order.getCommerceOrders`: ya no devuelve `subtotal`, `deliveryFee`, `commission`, `orderTotal`; usar `total` y `commerceCommission`.
3. `order.getById/getByCustomer/getByDriver`: sin `idempotencyKey`; no-admin sin `commission/commerceSettled/driverSettled`; `driverCommissionRate` solo driver/admin (null resto); `commerceStatuses` no-admin reducido a `{commerceId,status,updatedAt}`; driver con `customerPhone=null` en terminales; `acceptOrder`/`markCommercePickup` sin `paymentReceipt/idempotencyKey/commission/settlement`.
4. Tokens legacy sin `sessionVersion` numérico se rechazan (fuerza re-login/OTP una vez).
5. Nuevos endpoints/vars: `GET /api/health/ready`, `GET /api/metrics` (METRICS_TOKEN), `GET/POST /api/cron/maintenance` (CRON_SECRET ≥16), `TRUST_PROXY_HOPS`.

**Cross-domain pendiente (S1/orquestador/S3/S4):**
- `vercel.json`: añadir cron `/api/cron/maintenance` `0 * * * *`; documentar `CRON_SECRET`, `METRICS_TOKEN`, `TRUST_PROXY_HOPS` en `.env.example`/`ENVIRONMENT.md`.
- `server/lib/wallet-reminders.ts` (S3): exportar `runWalletRemindersOnce` para cron serverless Vercel.
- `index.html` + CSP `unsafe-inline`: mover scripts inline a assets/hashes y alinear `vercel.json` (S1/S4).
- `docs/production/PAYMENTS.md` §5.1 desactualizado vs `admin.orderDetail` actual (sí incluye comprobante; listado no). Orquestador.
- UI Admin Orders (`src/pages/admin/Orders.tsx`): no expone `assignDriver`/cambio de estado que backend ya soporta (S4/backlog).
- Smokes `production-auth-smoke.mjs`/`production-finance-smoke.mjs`: ejecutar contra servidor/BD tras integración final.

### S3 — APIs Externas, Webhooks e Integraciones

**Estado:** COMPLETADO · 20 archivos modificados · `tsc -b` exit 0 · 8 suites / 38 tests OK (1 skipped por BD loopback) · eslint perímetro sin errores/warnings.

| ID | Sev | Archivo | Bug / fix |
|---|---|---|---|
| S3-01 | P2 | `server/lib/wallet-reminders.ts` | Caché de validación no cacheaba `null` (hasta 50 llamadas al catálogo por ciclo). Corregido. |
| S3-02 | P2 | `server/lib/otp.ts` | `error.code`/`code` sin validar tipo → `TypeError` y posible inyección en logs. Saneado y validado. |
| S3-03 | P2 | `server/lib/otp.ts` | Respuestas malformadas del proveedor (`otp_id`/`valid`/`status`/`attempts_left`) aceptadas o consumían intento. Ahora `BAD_GATEWAY` fail-closed. |
| S3-04 | P2 | `server/lib/firebase.ts` | `getMessaging().send()` sin timeout bloqueaba worker de recordatorios. Timeout 10s. |
| S3-05 | P2 | `server/lib/admin-web-push.ts` | VAPID sin validar (base64url/65/32 bytes/`mailto:`). Validado, desactiva push si inválido. |
| S3-06 | P2 | `server/lib/admin-web-push.ts` | Error de BD limpiando suscripción abortaba `Promise.all`; endpoints inválidos no se borraban; fallo limpiando vencidas impedía notificar. Corregido. |
| S3-07 | P2 | `server/lib/driverRouting.ts` | Clave de caché omitía `origin` (ruta vieja hasta 30s). Incluido origen + caché máx 1000. |
| S3-08 | P2 | `server/wallet-router.ts` | Idempotencia de `reportDebtPayment` no comparaba comprobante. Ahora `CONFLICT` si difiere. |
| S3-09 | P2 | `server/wallet-router.ts` | Admin distinto recibía éxito idempotente al repetir confirm/reject de retiro ajeno. Valida `claimedBy` antes. |
| S3-10 | P2 | `server/lib/otp.ts` | Timeout duplicado leía `process.env` (`Number("")=0` → 2000ms) y `fetch` seguía redirecciones (fuga `x-api-key`). Corregido con `env.neurochatTimeoutMs` y `redirect:"error"`. |
| S3-11 | P3 | `server/lib/wallet-whatsapp-status.ts` | Body sin captura → 500; sin tope post-lectura; `timingSafeEqual` sin guarda de longitud; `provider_status_at` nulo no actualizaba. Corregido. |
| S3-12 | P3 | `server/lib/wallet-whatsapp.ts` | Opt-ins con espacios, componentes/textos sin tope, opciones sin validar runtime, `x-api-key` con espacios. Corregido. |
| S3-13 | P3 | `server/admin/wa-templates-router.ts` | `list()` exponía `connection` con `apiKey`; catch vacío-comentado. Devuelve `{ sender, templates }`. |
| S3-14 | P3 | `server/lib/firebase.ts` | JSON `null`/array, app default, claves reservadas, token con espacios, código sin sanear. Corregido. |
| S3-15 | P3 | `server/lib/chat-media.ts` | Base64 decodificado antes de validar tamaño/carácter. Validación previa estricta. |
| S3-16 | P3 | `server/lib/http.ts` | Fuga de timeout/body colgado, `signal` externo sobrescrito, 204/no-JSON fallaban, body falsy omitido, headers `Headers` perdidos, `any`. Reescrito. |
| S3-17 | P3 | `server/lib/road-delivery.ts` | Sin validación runtime de ubicaciones; body no liberado en error; parse inseguro. Corregido. |
| S3-18 | P3 | `server/lib/driverRouting.ts` | API key con espacios, redirects, parse JSON sin captura, features/puntos sin tope, distancias no finitas. Corregido. |
| S3-19 | P3 | `server/wallet-router.ts` | `unseal` aceptaba segmentos extra/IV-tag sin longitudes. Valida 3 segmentos, IV 12B, tag 16B. |
| S3-20 | P3 | `server/lib/otp.ts` | `bcrypt.compare` podía lanzar con hash corrupto. Fail-closed `false`. |
| S3-21/22 | P3 | Tests varios | Nuevas regresiones idempotencia comprobante, firma/413, opt-ins, OTP malformado, VAPID, chat-media, rutas, caché por origen. |

**Pendientes fuera de perímetro (S3 → S2):**
- `server/customer-router.ts:260-270,302` (P2): el intento local se incrementa antes de `verifyOtpWithProvider`; si el proveedor falla por red/timeout/malformed, el intento queda consumido. Rollback atómico con `WHERE attempts = currentAttempt` debe aplicarlo S2.
- `server/lib/env.ts:228-233` + `docs/production/ENVIRONMENT.md:42` (P3): comentario/doc desactualizados (ya no imprime OTP en consola; `NEUROCHAT_TIMEOUT_MS` sí se valida/acota).

### S4 — Frontend, Estado y Flujos de Usuario

**Estado:** COMPLETADO · 66 archivos modificados + 3 nuevos (`ErrorBoundary.tsx`, `DriverSessionMissing.tsx`, `lib/fetchTimeout.ts`) · `tsc -b` 0 · Vitest `src` 15 archivos / 53 tests OK · ESLint `src` 0 errores (warnings 274, `no-explicit-any` 241).

| ID | Sev | Archivo | Bug / fix |
|---|---|---|---|
| S4-01 | P0 | `useCustomerSession.tsx`, `SessionGuard.tsx`, `customerAuthCache.ts` | JSON inválido, logout/refresh sin superjson, loops de redirección y caché obsoleta. Parseo seguro, sync entre pestañas, `rapidy:logout` role-scoped, timeout/abort, logout/refresh con body SuperJSON, cancelación de verificación en vuelo, guard en memoria. |
| S4-02 | P1 | `useDeliveryData.ts` | Parser 401 tRPC incorrecto, hooks sin error/refetch, sesión driver corrupta aceptada. Parser y extracción segura; estados de error/reintento. |
| S4-03 | P1 | `Cart.tsx`, `CartAddressModal.tsx` | Doble submit checkout, quote obsoleta atascada, transferencia sin datos bancarios, foco robado, timer sin cleanup. Guards/refs estables, refetch quote, bloqueo sin cuenta bancaria, cleanup. |
| S4-04 | P1 | `OrderTracking.tsx`, `OrderTrackingMap.tsx`, `useOrderEvents.ts` | Coordenadas con `Number(null)=0`, doble subida recibo, animación con saltos, listener `visibilitychange` sin cleanup. Corregido con frame update y cleanup SSE. |
| S4-05 | P1 | `DriverOrder.tsx`, `DriverHome.tsx`, `DriverEarnings.tsx`, `DriverSessionMissing.tsx` | Sesión repartidor irrecuperable, GPS reabierto, `orderId` débil, bonus contado como entrega, semana con TZ incorrecta. `DriverSessionMissing`, refs estables, validación IDs, calendario Guayaquil, conteo solo delivery_fee. |
| S4-06 | P1 | `DriverWallet.tsx`, `DriverChat.tsx`, `DriverProfile.tsx`, `DriverHistory.tsx` | Refs leídas en render (`pendingDebtRetry`), doble envío, chat sin validación de pedido, sin estado sesión ausente. Refactor estado reintento, guards reentrada, validación orderId. |
| S4-07 | P1 | `admin/Dashboard.tsx`, `admin/Products.tsx`, `admin/Orders.tsx` | Dashboard races/doble carga/KPI repartidores incompleto; Products loop de carga; Orders sin reintento, orderId permisivo, settlement con `commerceId=0`. Versionado anti-race, carga separada, `busyProductId`, reintento, validación estricta. |
| S4-08 | P1 | `admin/Orders.tsx`, `admin/Wallet.tsx`, `admin/PartnerApplications.tsx`, `admin/Settings.tsx` | Faltaban acciones admin de pedidos y guards doble envío; umbral wallet sin tope; revisión aplicaciones sin bloqueo; export/save sin guard. Añadidas acciones avanzar/cancelar/asignar-reasignar con `canTransition` y `admin.assignDriver`, guards `isPending`, tope `$100.000`, invalidaciones. |
| S4-09 | P1 | `commerce/Orders.tsx`, `Products.tsx`, `Profile.tsx`, `Stats.tsx`, `ProductModal.tsx` | Errores silenciosos, acciones duplicadas, comercio sin asignar con vistas rotas, modal con estado residual, a11y insuficiente. Toasts, guards pending, estado “Comercio sin asignar”, `key`, labels/ids, switches accesibles, limpieza timers/geocoding. |
| S4-10 | P1 | `customer/Home.tsx`, `HomePromoBanner.tsx` | Banner con fallback falso, índices frágiles, sin pausa hover/focus/reduced-motion, Home sin error comercios. Banner reescrito con skeleton, error/retry, `commerceIsOpen === "open"`. |
| S4-11 | P1 | `Login.tsx`, `CustomerLogin.tsx`, `Register.tsx`, `partners/Apply.tsx`, `admin/Drivers.tsx` | Teléfonos validados solo por longitud, envíos duplicados, `useLocation` local confundido con hook. Normalización `@contracts/phone`, guards pending, rename `locateMe`, validación `parsePhone`. |
| S4-12 | P2 | `PWAInstallBanner.tsx`, `admin/DeliveryCampaigns.tsx`, `ServiceZones.tsx`, `DeliveryPinMap.tsx`, `DeliveryMap.tsx` | Errores ESLint: hooks condicionales, `Date.now()` en render, refs en render, callback mal llamado hook. Todos corregidos; `DeliveryMap` con `mountedRef` sin stale closure. |
| S4-13 | P2 | `ErrorBoundary.tsx` (nuevo), `main.tsx`, `App.tsx`, `ui/sonner.tsx` | Sin ErrorBoundary global, Sonner con `next-themes`, manifest/PWA montados tarde. Añadido ErrorBoundary, tema con `useTheme`, DynamicManifest/PWAInstallBanner globales. |
| S4-14 | P2 | `locationUtils.ts`, `geocoding.ts`, `useGeocode.ts`, `DriverOrder.tsx` | Geocoding duplicado sin rate-limit/email y caché devolviendo misma referencia mutable. Delegación a `geocoding.ts`, copias `{...coords}` (S5-15). |
| S4-15 | P2 | `legal/ConsumerProtection.tsx`, `legal/RegretButton.tsx` | Tickets falsos `REC-EC`/`DEV-EC`, textos “formalmente/Libro Digital”, PII en localStorage, timer 500ms. Ahora constancias locales rotuladas como borrador, sin ticket oficial falso, PII enmascarada, timers con cleanup. Persistencia backend real pendiente. |
| S4-16 | P2 | `App.tsx`, `DownloadApp.tsx`, `DownloadPartners.tsx`, `DynamicManifest.tsx` | Rutas `/descargar*` inexistentes, páginas huérfanas con listeners duplicados y `alert`. Rutas públicas lazy añadidas, `usePWAInstall`, manifest considera `/socios` y `/descargar-socios`. |
| S4-17 | P2 | `useTheme.ts`, `SessionGuard.tsx`, `AuthLayout.tsx` | `localStorage` sin try/catch en hook global/guard/layout. Acceso seguro con fallback en memoria. |
| S4-18 | P2 | `lib/fetchTimeout.ts` (nuevo), `useDeliveryData`, `providers/trpc`, `useCustomerSession`, `useAuth`, `customerAuthCache` | Fetches sin timeout/cancelación. Helper central AbortController+timeout+cleanup; body deadline en tRPC/auth; respuesta bufferizada en httpLink. |
| S4-19 | P2 | `useAdminSSE.ts`, `usePWAInstall.ts`, `orderAlert.ts`, `Settings.tsx`, `DeleteAccount.tsx`, `RegretButton.tsx` | Timers/listeners huérfanos, reconexiones fantasma, setState tras unmount. Timers guardados/limpiados, listeners con detach/HMR, cleanup de efectos. |
| S4-20 | P2 | `LegalHub.tsx`, `DeleteAccount.tsx`, `PrivacyPolicy.tsx`, `Apply.tsx` | Correos legales hardcodeados divergentes. Todas importan `@contracts/privacy-contacts`; “3 días hábiles” → “15 días hábiles”. |
| S4-21 | P2 | `OrderChatMedia.tsx` | Doble envío/descarga por estado React antes de re-render. Refs de reentrada y guards. |
| S4-22 | P3 | `admin/Drivers.tsx`, `admin/Commerces.tsx`, `customer/CommerceDetail.tsx`, `Chat.tsx`, `Profile.tsx`, `DeleteAccount.tsx`, `RegretButton.tsx` | Guards de envío, validaciones precio/peso, toast en vez de alert, clipboard rechazado, limpieza archivos/inputs, a11y. |
| S4-23 | P3 | varios archivos tocados | Reducción de `any` en archivos tocados; sin `any` nuevo en diff; limpieza imports/variables. |

**Cross-domain pendiente S4:**
- `contracts/privacy-contacts.ts:2` usaba un correo personal sin buzón institucional verificado en repo; resuelto en Fase 3c con identidad societaria y teléfono oficial +593 98 786 5420.
- `index.html:21-34` script manifest no contempla `/descargar-socios` ni `/socios` (DynamicManifest lo corrige tras montar React); `public/manifest-partners.json` theme_color naranja e iconos `any maskable`.
- Persistencia real de reclamos/arrepentimiento (tabla/router/cola admin/SLA) no existe en backend/DB; el frontend ahora no finge radicación.
- ~45 archivos huérfanos en `src/` no borrados; `ui/chart.tsx` conserva `dangerouslySetInnerHTML` latente.
- Deuda residual: `catch` vacíos en algunos SSE/hooks, 241 warnings `no-explicit-any` en `src`, warnings `set-state-in-effect`; copy legal pendiente de revisión jurídica (`docs/production/LEGAL.md`).

### S5 — QA, Testing y Verificación

**Estado:** COMPLETADO · Reporte completo: `docs/audit/MEGA_QA_BASELINE_2026-12-21.md` · 14 archivos de tests nuevos en `src/audit/*.test.ts` (50 tests, todos pasan).

**Snapshot final (17:07–17:09, árbol con cambios S1–S4):**
- `npx tsc -b --pretty false` → exit 0
- `npx vitest run` → 35 suites OK, 1 skipped (36); 146 tests OK, 3 skipped
- `npx eslint .` → 2 errores (solo `android/app/build/**` generado) y 319 warnings (`no-explicit-any` 279)
- `npm run build` → exit 0 (`dist/boot.js 3.4mb`; warning `NODE_ENV` en `.env` y chunk 708 kB)
- `npx vitest run src/audit` → 14 archivos, 50 tests OK

| ID | Sev | Dominio | Archivo:línea | Hallazgo / estado |
|---|---|---|---|---|
| S5-01 | P0 | S1 | `db/seed.ts:49-63,240-250` | `db:seed` hace DELETE de 12 tablas sin guard de entorno y admin con password fallback `admin123`. Enviado a S1. |
| S5-02 | P1 | S1 | `db/create-test-users.ts` | Imprime credenciales en claro, passwords fijas débiles y sobrescribe admin existente. Enviado a S1. |
| S5-03 | P0 | S4/S2 | `ConsumerProtection.tsx:114-135`, `RegretButton.tsx:104-142` | Reclamos/arrepentimiento solo en `localStorage` con datos personales, tickets falsos y texto de “radicado formalmente”. Enviado a S4. |
| S5-04 | P1 | S1/orq | `.env:20`, `server/boot.ts:54`, `geocoding.ts` | Typo `opensatreetmap.org` en `VITE_NOMINATIM_BASE_URL` vs CSP `openstreetmap.org`. Orquestador corrige `.env`. |
| S5-05 | P2 | S1/orq | `.env:2`, `env.ts`, `cookies.ts` | `NODE_ENV=production` en `.env` local genera warning de build y activa ramas prod. Orquestador corrige `.env`. |
| S5-06 | P2 | S1 | `eslint.config.js:9` | No ignora `android/**/build/**` (genera los 2 errores restantes de lint). Enviado a S1. |
| S5-07 | P2 | S1/orq | `.env.example`, `ENVIRONMENT.md`, `connection.ts`, scripts | Faltan variables en plantilla/docs (`GOOGLE_ROUTES_API_KEY`, `DB_POOL_*`, `HOST`, `PILOT_*`, `ENV_FILE`, `E2E_STRICT_UI_DELETE`, etc.). Enviado a S1/documentación. |
| S5-08 | P2 | S1 | `render.yaml.bak:13-14` | Config obsoleta con `APP_SECRET` de ejemplo hardcodeado. Enviado a S1. |
| S5-09 | P2 | S1 | `scripts/admin-smoke.mjs`, `redirect-smoke.ts`, smokes | Smokes sin aserciones/exit code, `redirect-smoke` hardcodea `customerId=1`, varios fetch sin timeout y fuera de tsconfig. Enviado a S1. |
| S5-10 | P2 | S2/S1 | `server/boot.ts:573`, `api/vercel.ts`, `vercel.json` | En Vercel se omite limpieza de expedientes y `startWalletReminders` sin cron. Enviado a S2. |
| S5-11 | P2/P3 | S4 | `App.tsx`, `PWAInstallBanner.tsx`, `DynamicManifest.tsx`, Download*, 45 huérfanos | Rutas `/descargar*` inexistentes, enlaces PWA, páginas/componentes muertos. Enviado a S4. |
| S5-12 | P2/P3 | S4 | `Apply.tsx:77,180` | `useLocation` local sombrea hook (error lint). Corregido por S4. |
| S5-13 | P2/P3 | S4 | `useTheme.ts:23,32`, `SessionGuard.tsx:30` | `localStorage` sin try/catch en hook global/init. Enviado a S4. |
| S5-14 | P2/P3 | S4 | `useDeliveryData.ts`, `providers/trpc.tsx`, `useCustomerSession.tsx`, `useAuth.ts`, `customerAuthCache.ts`, `useGeocode.ts` | Fetches sin timeout/AbortSignal; `useGeocode` duplica Nominatim sin rate-limit/email. Enviado a S4. |
| S5-15 | P3 | S4 | `src/lib/geocoding.ts:210-212` | Cache miss devuelve la misma referencia guardada (mutación corrompe caché). Enviado a S4. |
| S5-16 | P3 | S4 | `useAdminSSE.ts:67`, `useOrderEvents.ts:51`, `usePWAInstall.ts:45-54`, `orderAlert.ts`, `Settings.tsx`, `DeleteAccount.tsx`, `RegretButton.tsx` | Timers/listeners sin cleanup. Enviado a S4. |
| S5-17 | P3 | S2 | `server/boot.ts` (16 `catch {}`), `eslint.config.js` | Catches vacíos y ESLint `allowEmptyCatch`. Enviado a S2/S1. |
| S5-18 | P3 | S2/S4 | 44 archivos | 279 `no-explicit-any`; 2 eslint-disable `any` en `order-status-sync.ts`. Deuda técnica en backlog. |
| S5-19 | P3 | S4 | 22 `set-state-in-effect`, `DeliveryMap.tsx:44` exhaustive-deps | Warnings de hooks restantes. Enviado a S4 (al menos exhaustive-deps). |
| S5-20 | P3 | S4/S2 | `ui/chart.tsx:83-101`, `boot.ts:47-62` | `dangerouslySetInnerHTML` (componente huérfano) y CSP `script-src 'unsafe-inline'`. Enviado a S2 evaluar. |
| S5-21 | P2 | S2/S4 | `contracts/privacy-contacts.ts`, `LegalHub.tsx:274,286`, `PrivacyPolicy.tsx:414`, `DeleteAccount.tsx:474` | Buzones legales inconsistentes (`soporte@`, `privacidad@rapidy.app`, `privacidad@rapidy.ec` y un correo personal). Resuelto en Fase 3c: unificado a teléfono oficial +593 98 786 5420; sin datos personales. |
| S5-22 | P3 | S1/S2 | `server/lib/logger.ts`, `metrics.ts`, `boot.ts:555`, `OBSERVABILITY.md`, `db/check-db.ts` | Logger/metrics sin conectar; sin requestId/métricas/health-ready; PII en scripts BD/seed. Backlog. |
| S5-23 | P3 | S5/S1 | tests skipped | 3 tests requieren PostgreSQL loopback con flags `RAPIDY_*_LOCAL_TEST`; intencional. |
| S5-24 | P3 | S2 | `server/login-router.ts:43-47` | Rate limit usa primer `x-forwarded-for` (spoofeable según proxy). Enviado a S2 evaluar. |

**Falsos positivos descartados:** logout/refresh tRPC sin body funciona; cookies duplicadas/spoof `X-Forwarded-Host` ya corregidos; `locationUtils` sin timeout corregido por S4.

## Contratos y coherencia entre dominios

- **Frontend ↔ Backend alineados:** `contracts/orderStatus.ts` (cliente solo `cancelled` vía `customerCanCancel`), `order.getCommerceOrders` (`total`/`commerceCommission`, sin totales globales), proyecciones de `getById/getByCustomer/getByDriver` sin `idempotencyKey`/comisión a no-admin, y `Admin Orders` ahora expone avanzar estado, cancelar y asignar/reasignar repartidor usando `canTransition` + `admin.assignDriver`.
- **Variables de entorno:** `.env.example` completado (S1) y `docs/production/ENVIRONMENT.md` actualizado con `METRICS_TOKEN`, `CRON_SECRET`, `TRUST_PROXY_HOPS`, `HOST`, `DB_*`, `GOOGLE_ROUTES_API_KEY`, `GEOAPIFY_API_KEY`, `RAPIDY_ALLOW_DESTRUCTIVE_SEED`, `RAPIDY_RESET_TEST_ADMIN`, E2E/PILOT/backup/wallet. `.env` local corregido (typo Nominatim + sin `NODE_ENV=production`).
- **Vercel (resuelto 2026-12-22):** `vercel.json` alineado (rewrite `/api/vercel`, fallback SPA, headers, cron `/api/cron/maintenance`); `runWalletRemindersOnce()` exportado y el cron ejecuta limpieza de expedientes + recordatorios wallet en un pase único paginado (además del intervalo best-effort en `api/vercel.ts`, deduplicado en BD).
- **Contacto legal (resuelto Fase 3c):** frente unificado a `contracts/privacy-contacts.ts`; se reemplazó el correo personal por el teléfono institucional **+593 98 786 5420** y la identidad **NEUROIA S.A.S.** (RUC 1793235505001, domicilio en Quito).
- **Reclamos/arrepentimiento:** frontend muestra constancia local rotulada como borrador (sin ticket oficial falso ni PII en localStorage); persistencia backend/cola/SLA pendiente de definición legal/producto.
- **Docs de producción actualizados:** `ENVIRONMENT.md`, `DEPLOYMENT.md`, `DATABASE.md`, `PAYMENTS.md`, `SECURITY.md`, `WALLET.md`, `LEGAL.md` + reporte QA `docs/audit/MEGA_QA_BASELINE_2026-12-21.md` y este documento vivo.
- **CSP (resuelto 2026-12-22):** scripts inline de `index.html` movidos a `public/manifest-boot.js` y `public/register-sw.js`; `script-src` quedó en `'self'` en Hono y `vercel.json`; manifest-boot cubre `/socios`, `/descargar-socios`, admin, driver, commerce y login. `ui/chart.tsx` eliminado con los huérfanos.
- **Pendientes que requieren decisión humana (no bloquean build/tests):** verificación de identidad y ejecución/matriz de anonimización de bajas, retención/purga y DPD/revisión legal LODC/LOPDP; `google-services.json` real; smokes E2E contra staging/BD aislada y credenciales de integraciones externas (`CRON_SECRET`, `METRICS_TOKEN`, etc.). Identidad societaria/contacto resueltos en Fase 3c.

## Fase 2 — Cierre de backlog para producción (2026-12-22)

- **Dependencias:** `xlsx` migrado a SheetJS oficial `0.20.3` (tarball CDN) → `npm audit --omit=dev` = **0 vulnerabilidades**; 35 dependencias Radix/scaffold sin uso eliminadas (`dependencies` 72 → 37).
- **Código muerto:** 59 archivos huérfanos de `src/` eliminados (incluido `components/ui/chart.tsx` con `dangerouslySetInnerHTML`); verificado con grafo de imports desde `src/main.tsx`.
- **CSP/manifest/PWA:** scripts inline fuera de `index.html`; `manifest-boot.js` + `register-sw.js`; `manifest-partners.json` con `theme_color #121212` e iconos `purpose: any`; `sw.js` cache v7 y catches explícitos.
- **Wallet reminders/Vercel:** `runWalletRemindersOnce()` con paginación y resumen `{ enabled, debtorsChecked, pushSent, whatsappSent }`; integrado en `/api/cron/maintenance`; tests nuevos `server/lib/wallet-reminders.test.ts`.
- **Robustez:** eliminados todos los `catch` vacíos o solo-comentario en `src/` y `server/` (ahora usan `reportNonFatal` en dev o retorno explícito); `eslint.config.js` sin `allowEmptyCatch`; helper `src/lib/errors.ts` + `src/lib/haptics.ts`; alerta sonora con mayor ganancia.
- **Legal:** 8 páginas legales alineadas al sistema real (solo efectivo/transferencia, sin tarjetas/Rapidy Cash, LOPDP Arts. 13/14/15/16/17/19, baja como solicitud con plazo 15 días, reclamos como borrador local, sin promesas de “borrado irreversible”); `docs/production/LEGAL.md` actualizado con pendientes de decisión.
- **Infra/scripts:** `scripts/set-admin-password.mjs` usa `dotenv` y no imprime email; `android/app/build.gradle` solo aplica `signingConfig` si existen keystore y `signing.properties`.
- **Documentación:** `SECURITY.md` actualizado (CSP sin unsafe-inline, headers Vercel, cookies, xlsx); `WALLET.md` documenta cron single-pass Vercel; `ENVIRONMENT.md`/`DEPLOYMENT.md`/`DATABASE.md`/`PAYMENTS.md` actualizados.
- **Tests nuevos Fase 2:** `server/boot.test.ts` (health + headers CSP + metrics auth + API 404 + cron auth, sin tocar BD), `server/lib/wallet-reminders.test.ts`, `src/audit/manifest-boot.test.ts`, `src/audit/app-contracts.test.ts` (140 procedimientos tRPC y todas las rutas/enlaces internos verificados), `src/audit/xlsx-export.test.ts`.
- **Verificación Fase 2 (2026-12-22):**
  - `npx tsc -b --pretty false` → **exit 0**
  - `npx vitest run --reporter=dot` → **exit 0** · 44 test files passed, 1 skipped (45) · **184 tests passed, 3 skipped (187)**
  - `npx eslint . --quiet` → **exit 0**, 0 errores (276 warnings no bloqueantes: 252 `no-explicit-any`, 17 `set-state-in-effect`, 6 `react-refresh`, 1 `unused-vars`)
  - `npm run build` → **exit 0** (Vite + esbuild `dist/boot.js` 3.4MB; `dist/public/index.html` sin scripts inline; `manifest-boot.js` y `register-sw.js` copiados a `dist/public`)
  - `npm audit --omit=dev` → **0 vulnerabilidades** (0 low/moderate/high/critical)
  - `node --check` en los 35 `.mjs` de `scripts/` → 0 fallos
  - `node scripts/db-migrate-check.mjs --skip-generate --json` → exit 0 (modo estático; no toca BD)
  - `git diff --check` → exit 0
- **Cobertura no ejecutada (bloqueada por entorno/decisiones):** smokes E2E/Playwright contra servidor+BD (la única `DATABASE_URL` disponible apunta a Neon remoto, no se usó para no escribir datos reales); 3 tests de integración requieren PostgreSQL loopback; Google Routes/OTP/WhatsApp/Firebase reales requieren credenciales; build Android no se ejecutó (requiere SDK/Gradle + `google-services.json` real y keystore).
- **Pendientes que requieren decisión humana:** verificación/ejecución de bajas y matriz de retención; DPD/revisión legal final (identidad NEUROIA S.A.S. y contacto +593 98 786 5420 ya publicados en Fase 3c); `google-services.json` real; credenciales `CRON_SECRET`/`METRICS_TOKEN` e integraciones externas; smokes en staging.

## Verificación final (2026-12-21 17:36)

| Comando | Resultado |
|---|---|
| `npx tsc -b --pretty false` | **exit 0** — sin errores de tipos |
| `npx vitest run --reporter=dot` | **exit 0** — 39 test files passed, 1 skipped (40); 156 tests passed, 3 skipped (159) |
| `npx eslint . --quiet` | **exit 0** — 0 errores (warnings residuales documentados: 274 en `src`: 241 `no-explicit-any`, 20 `set-state-in-effect`, 12 `react-refresh`, 1 `unused-vars`) |
| `npm run build` | **exit 0** — `vite build` 19.76s + `esbuild dist/boot.js` 3.4MB; chunks mayores 422KB/283KB (sin warning >500KB) |
| `git diff --check` | sin errores de whitespace (solo avisos CRLF de Git en Windows) |
| `node scripts/db-migrate-check.mjs --json` (S1) | exit 0 — 20 migraciones, 0 errores, 3 warnings (snapshot 0005, enum 0008 PG<18, 19/20 snapshots) |

**Antes → después:** `tsc` 2 errores → 0; Vitest 4 suites fallidas/17 OK → 39 suites OK/1 skipped; ESLint 11 errores → 0; build fallaba por `libphonenumber-js/max` → build OK.

**No ejecutado / cobertura restante:** smokes/E2E que requieren servidor + BD + Chrome (`production-*smoke`, `e2e-*`, Playwright); 3 tests de DB loopback quedan skipped por flags `RAPIDY_*_LOCAL_TEST`; no se ejecutaron migraciones ni seeds contra BD real. Se recomienda correr esos smokes en staging con `CRON_SECRET`/`METRICS_TOKEN` configurados.

## Tarjetas Trello creadas

- Tablero **Rápido** (`6b20678465a1cfd57453c6f4`) → lista **backlog** (`6b20679df640756c47f0b762`): **137 tarjetas nuevas** (149 totales con las 12 previas del tablero).
  - 3 baseline + 21 S3 + 24 S5 + 34 S2 + 28 S1 + 27 S4.
  - Tarjeta padre: #13 “Auditoría mega multi-agente RAPIDY — 2026-12-21”.
- Cada hallazgo (incluidos los pendientes cross-domain) tiene tarjeta con ID, severidad, archivo:línea, causa y estado/fix.

## Fase 3 — Verificación real aislada y correcciones descubiertas (2026-12-22)

**Entorno aislado (sin tocar Neon):** clúster PostgreSQL 16.16 temporal en `127.0.0.1:55432` creado con `initdb` + bases descartables `rapidy_e2e`, `rapidy_finance_qa`, `rapidy_campaign_test`, `rapidy_support_test`, `rapidy_wallet_test_1`, `rapidy_pilot_test`; Vite dev server en `:3000` (env local) y `:3001` (finanzas), servidor de producción `dist/boot.js` en `:4219`, Chrome real vía Playwright. `DOTENV_CONFIG_PATH` apuntó a archivos de entorno temporales fuera del repo.

### Bugs reales encontrados y corregidos en Fase 3
1. **[P0] `npm run db:migrate` fallaba en una base vacía sobre PostgreSQL 16 (55P04):** `drizzle-kit migrate` envuelve todo el lote en una única transacción y la migración `0008` agrega valores de enum y los usa en la misma transacción. Se creó `scripts/db-migrate.mjs` (mismo historial `drizzle.__drizzle_migrations`, advisory lock, validación de prefijo, `ADD VALUE IF NOT EXISTS` autocommit antes del DDL transaccional) y `db:migrate` apunta a él. Verificado: base vacía → 20/20 migraciones; segunda ejecución → 0; `db-migrate-check --db --expect-current` → exit 0; `ensure-release-schema`/`ensure-partner-schema` → listos con 0 pendientes.
2. **[P1] `scripts/db-backup.mjs` fallaba en Windows:** `pg_dump` recibía `--file=...` después del nombre de la base y lo interpretaba como argumento posicional extra (`demasiados argumentos`). Se movió `--file=...` antes de `db.cleanUrl`. Verificado: backup custom 0.09 MiB + SHA256 + metadatos; `db-restore-check --restore` restauró en base temporal (25 tablas obligatorias, conteos correctos) y la eliminó.
3. **[P1] `/driver/profile` sin ThemeToggle:** `DriverProfile` pasaba `headerRight` y reemplazaba el toggle por defecto de `DriverLayout`. Se agregó `ThemeToggle` junto a editar perfil. `e2e-theme-smoke` 50/50 PASS.
4. **[P1 accesibilidad] 5 controles con target <40×40 px en rutas de repartidor:** “Actualizar” (DriverHome), “Llamar al cliente” (DriverOrder), filtros Hoy/Semana/Mes (DriverEarnings), switch “Desconectarse” (DriverProfile) y “Adjuntar foto o audio” (OrderChatMedia). Corregidos a `min-h-11`/estructura envolvente sin cambiar el diseño; `a11y-smoke` 192/192 PASS en móvil y escritorio.
5. **Scripts E2E desactualizados contra la UI actual (falsos negativos):** se corrigieron esperas/etiquetas en `e2e-smoke` (race tras redirect a `/home`), `e2e-commerce-smoke` (labels actuales del dashboard), `e2e-driver-smoke` (`teléfono` con acento), `e2e-theme-smoke` (contenedor y marcadores SVG del mapa actual), `production-commerce-smoke` (labels actuales del dashboard) y `production-customer-smoke` (mensaje de teléfono vacío, total `$X.XX`, confirmación “¡Pedido recibido!”). No se debilitaron aserciones funcionales.

### Resultados de smokes con servidor + BD + Chrome real (todos en verde)
| Script | Resultado |
|---|---|
| `production-health-smoke.mjs` | 13/13 PASS |
| `production-auth-smoke.mjs` | 49/49 PASS |
| `production-admin-smoke.mjs` | 70/70 PASS |
| `production-commerce-smoke.mjs` | 60/60 PASS |
| `production-customer-smoke.mjs` | 35/35 PASS |
| `production-driver-smoke.mjs` | 50/50 PASS |
| `production-finance-smoke.mjs` (BD `rapidy_finance_qa`) | 45/45 PASS |
| `admin-api-smoke.mjs` | 29/29 PASS |
| `driver-api-smoke.mjs` | 16/16 PASS |
| `e2e-smoke.mjs` | 11/11 PASS |
| `e2e-commerce-smoke.mjs` | 20/20 PASS |
| `e2e-driver-smoke.mjs` | 8/8 PASS |
| `e2e-admin-smoke.mjs` | 12/12 PASS |
| `e2e-theme-smoke.mjs` | 50/50 PASS |
| `a11y-smoke.mjs` | 192/192 PASS |
| `e2e-admin-wallet`, `e2e-driver-wallet`, `e2e-campaigns`, `e2e-service-zones`, `e2e-chat-media`, `e2e-chat-recording`, `e2e-support`, `e2e-frontend-recovery`, `e2e-admin-wa-templates` | PASS |
| `admin-smoke.mjs`, `redirect-smoke.ts`, `load-test.mjs` (quick) | PASS |
| Tests antes skipped (`delivery-campaigns`, `support-router`, `wallet-router` con PostgreSQL loopback) | 2/2, 2/2, 1/1 PASS |
| `qa-release-pilot.mjs` contra build de producción `dist/boot.js` en loopback | PASS |

**Verificado adicional:** el build de producción sirve `dist/public/index.html` con scripts externos (`manifest-boot.js`, `register-sw.js`) y CSP `script-src 'self'`; el piloto creó el admin ficticio y respondió `/api/health`, `/`, `/login`, `/admin/settings` y `wallet.adminList` autenticado.

**Android (verificado):** `npx cap sync android` copió el build web actual (index sin scripts inline + `manifest-boot.js`/`register-sw.js`); `gradlew :app:bundleRelease :app:assembleRelease --offline` con JDK 21 y el keystore/signing.properties existentes compiló y firmó OK: `app-release.aab` (8.4 MB) y `app-release.apk` (8.7 MB), `versionCode=3`, `versionName=1.0.2`.

**Fixtures usados por los smokes:** `e2e-smoke`/`e2e-theme`/`a11y` asumen el pedido activo `#3` (cliente 1, `received`) y el pedido asignado `#5` (driver 1, `on_the_way`, coordenadas) además del seed base; se insertaron solo en la BD aislada para la prueba.

### Pendientes que siguen bloqueados por decisión humana o credenciales externas
- **Verificación/ejecución de bajas:** definir verificación de identidad (OTP/sesión) y matriz de anonimización/purga sobre pedidos/chat/OTP/backups; la cola admin y el backend legal ya existen.
- **DPD y revisión jurídica final** LODC/LOPDP; canales de soporte monitoreados (configurar `support_phone` en admin con +593 98 786 5420).
- **Android Play:** `android/app/google-services.json` sigue siendo placeholder (`AIzaSy_RAPIDY_PLACEHOLDER_KEY`); reemplazar por el real de Firebase para que FCM funcione en el AAB. (El AAB/APK compilan y firman con el keystore local existente; subirlo a Play Console requiere credenciales de la cuenta.)
- **Integraciones reales:** OTP NeuroChat, WhatsApp cobranza NeuroAPI, Google Routes, Firebase, Web Push VAPID y `CRON_SECRET`/`METRICS_TOKEN` de producción no se probaron contra credenciales reales (solo flujos/unit/mocks y build local).
- **Deuda no bloqueante:** 276 warnings ESLint (252 `no-explicit-any`, 17 `set-state-in-effect`, 6 `react-refresh`, 1 `unused-vars`), 3 warnings conocidos de snapshots de migración (`0005` sin snapshot, `0008` enum, 20/21 snapshots).

## Fase 3b — Backend legal real y cola admin (2026-12-22)

- **Migración `0020_legal_requests.sql`** (+ snapshot/journal): crea `legal_requests` (kind `claim|regret`, estado `pending|in_review|resolved|rejected`, folio único, cédula cifrada + últimos 4, referencias y metadatos de seguimiento) y agrega `admin_note`/`processed_by` a `account_deletion_requests`.
- **Cifrado de identidad:** `server/lib/legal-crypto.ts` cifra cédula/RUC con AES-256-GCM y clave derivada HKDF de `APP_SECRET`; las listas solo exponen últimos 4 dígitos y `legal.detail` descifra solo para admin.
- **Rutas tRPC:** `legal.createClaim`, `legal.createRegret` (públicas, rate limit 3/hora por teléfono y 10/hora por IP con advisory lock), `legal.queue`, `legal.detail`, `legal.update`, `legal.deletionQueue`, `legal.resolveDeletion` (admin).
- **UI:** `ConsumerProtection` y `RegretButton` envían al backend, muestran folio `REC-EC-...` / `ARR-EC-...` y textos legales ajustados (ya no dicen “borrador local sin envío”); `LegalHub`/`RefundPolicy`/`LEGAL.md` actualizados. Nueva página `/admin/legal` (`LegalRequests.tsx`) con pestañas de reclamos/arrepentimiento y eliminación de cuenta, verificación de identidad, toma en revisión, respuesta/cierre y rechazo con nota; entrada “Legal” añadida al `AdminLayout`.
- **Pruebas:** `server/lib/legal-crypto.test.ts` (2 tests) y `server/legal-router.test.ts` (2 tests con flag `RAPIDY_LEGAL_LOCAL_TEST=1` contra `rapidy_legal_test`, incluyendo rate limit, cifrado, cola, cierre único y cola de bajas: **2/2 PASS**). Flujo UI real con Chrome y BD aislada (`/defensa-del-consumidor`, `/boton-de-arrepentimiento`, `/admin/legal`): reclamo `REC-EC-2026-...` resuelto, arrepentimiento `ARR-EC-2026-...` rechazado, baja `BAJA-EC-2026-...` rechazada, cédula descifrada solo al pulsar “Ver identificación”, 0 pageerrors, cédula cifrada en BD.
- **Migración verificada:** `rapidy_legal_test` vacía → 21/21 migraciones; `rapidy_e2e` y `rapidy_finance_qa` actualizadas a 0020 (1 pendiente cada una). Suite completa tras cambios: `tsc` 0, ESLint 0 errores, Vitest 46 passed/1 skipped (187 passed/4 skipped), integración legal 2/2 PASS.
- **Verificación final Fase 3b:** tsc exit 0; Vitest 46 passed/1 skipped (187 passed/4 skipped) y `legal-router.test.ts` con `RAPIDY_LEGAL_LOCAL_TEST=1` 2/2 PASS; ESLint 0 errores (276 warnings); `npm run build` exit 0 con nueva UI/admin; `npm audit --omit=dev` 0; `node --check` 35 scripts OK; regresión e2e-admin 12/12, production-admin 70/70, e2e-theme 50/50, a11y 192/192, e2e-smoke 11/11; `qa-release-pilot` PASS contra nuevo `dist/boot.js`; `cap sync android` + Gradle `bundleRelease`/`assembleRelease` firmados OK (assets web `index-R3InPu8v.js` / `index-BtPVDqrW.css`).
- **Pendientes legales restantes (decisión humana):** verificación de identidad y ejecución/matriz de anonimización de bajas sobre pedidos/chat/OTP/backups, retención/purga, DPD y revisión jurídica final. Identidad societaria (NEUROIA S.A.S., RUC 1793235505001) y contacto +593 98 786 5420 resueltos en Fase 3c.

## Fase 3c — Identidad societaria y contacto institucional (2026-12-22)

- **Datos societarios publicados:** **NEUROIA S.A.S.**, RUC **1793235505001**, domicilio **Pasaje Proaño e2-99 y Rosa Zarate, Quito, Pichincha, Ecuador**; tomados de los datos generales de la compañía (Superintendencia de Compañías). No se publican nombres personales del representante ni correos/teléfonos particulares.
- **Contacto oficial único:** teléfono **+593 98 786 5420** (`tel:+593987865420`) en `contracts/privacy-contacts.ts`; se eliminaron todos los correos personales y enlaces `mailto:` del código legal.
- **Páginas legales actualizadas:** `TermsAndConditions.tsx` + `termsData.ts`, `PrivacyPolicy.tsx` (bloque Responsable del Tratamiento), `LegalHub.tsx`, `RefundPolicy.tsx`, `DeleteAccount.tsx`, `ConsumerProtection.tsx`, `RegretButton.tsx` y `Apply.tsx`.
- **Docs actualizados:** `docs/production/LEGAL.md` y este documento; se redactó el correo personal del baseline histórico.
- **Verificación Fase 3c:** `npx tsc -b --pretty false` exit 0; Vitest 46 suites passed/1 skipped (187 tests passed/4 skipped); ESLint 0 errores; `npm run build` exit 0; las 7 rutas legales verificadas con Chromium real sobre el build (NEUROIA S.A.S., RUC 1793235505001 y +593 98 786 5420 visibles; 0 correos/PII); `npm audit --omit=dev` 0 vulnerabilidades; `npx cap sync android` + Gradle `bundleRelease`/`assembleRelease` firmados OK (`app-release.aab` 8.42 MB y `app-release.apk` 8.73 MB, `versionCode=3`, `versionName=1.0.2`).
