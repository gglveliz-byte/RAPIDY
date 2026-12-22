# RAPIDY — Baseline QA, auditoría estática y verificación (Subagente 5)

> **HISTÓRICO / desactualizado (snapshot 2026-12-21).** Las cifras y hallazgos corresponden a ese snapshot de QA, no al estado actual. Fuente vigente: [`VERDAD_EN_VIVO.md`](VERDAD_EN_VIVO.md).

- **Fecha:** 2026-12-21 (hora local `-05:00`)
- **Repo:** `C:\Users\HP\OneDrive\Desktop\Rapidy`
- **Rama / commit base:** `master` @ `2044381`
- **Naturaleza del documento:** snapshot de QA. Los subagentes S1–S4 estuvieron editando producción en paralelo durante toda la sesión; el árbol de trabajo cambió entre las 16:38 y las 17:09. Cada bloque indica su hora.
- **Perímetro de escritura respetado:** solo se crearon `src/audit/**` y este documento. No se editó producción, tests existentes, configs ni dependencias.

## 1. Baseline inicial (snapshot 2026-12-21 16:38:42 -05:00)

Estado observado al arrancar la sesión de QA, antes de que S1/S2/S3/S4 aplicaran sus cambios:

### 1.1 `npx tsc -b --pretty false` — EXIT 2

```text
contracts/phone.ts(1,85): error TS2307: Cannot find module 'libphonenumber-js/max' or its corresponding type declarations.
server/lib/admin-web-push.ts(1,34): error TS2307: Cannot find module 'web-push' or its corresponding type declarations.
```

(Las dos líneas aparecieron duplicadas en la salida por la composición de proyectos `tsconfig.app` + `tsconfig.server`; 2 errores únicos.) Causa: dependencias declaradas en `package.json` pero ausentes/incompletas en `node_modules` en ese instante. Durante la auditoría S1 dejó disponibles ambos módulos y `tsc` pasó (ver §2).

### 1.2 `npx vitest run --reporter=dot` — EXIT 1

- **Suites:** 4 fallidas, 17 pasadas, 1 skipped (22 archivos).
- **Tests:** 53 pasados, 3 skipped (56).
- **Suites fallidas y causa:**
  - `contracts/phone.test.ts` — `Cannot find package 'libphonenumber-js/max'`
  - `server/order-road-pricing.test.ts` — idem (importa `contracts/phone`)
  - `server/lib/otp.test.ts` — idem
  - `server/lib/admin-web-push.test.ts` — `Cannot find package 'web-push'`
- Segunda ejecución minutos después (cuando S1 resolvió dependencias): 21 suites pasadas | 1 skipped (22), 79 tests pasados | 3 skipped (82).

### 1.3 `npx eslint . -f compact` — formato no disponible; se usó `npx eslint . -f json`

- `-f compact` **no existe en ESLint 9 core**: `The compact formatter is no longer part of core ESLint. Install it manually with npm install -D eslint-formatter-compact`.
- Salida equivalente (`-f json`): **471 archivos analizados, 11 errores, 341 warnings**.
- **Reglas con error:** `react-hooks/rules-of-hooks` (5), `react-hooks/purity` (2), `react-hooks/refs` (2), `@typescript-eslint/no-unused-vars` (2, solo `native-bridge.js` generado de Android).
- **Todos los errores (archivo:línea:columna: [regla] mensaje):**

```text
android\app\build\intermediates\assets\debug\mergeDebugAssets\native-bridge.js:1013:13: [@typescript-eslint/no-unused-vars] Definition for rule '@typescript-eslint/no-unused-vars' was not found.
android\app\build\intermediates\assets\release\mergeReleaseAssets\native-bridge.js:1013:13: [@typescript-eslint/no-unused-vars] Definition for rule '@typescript-eslint/no-unused-vars' was not found.
src\components\PWAInstallBanner.tsx:22:7: [react-hooks/rules-of-hooks] React Hook "usePWAInstall" is called conditionally. React Hooks must be called in the exact same order in every component render.
src\components\PWAInstallBanner.tsx:23:41: [react-hooks/rules-of-hooks] React Hook "useState" is called conditionally. React Hooks must be called in the exact same order in every component render.
src\components\PWAInstallBanner.tsx:24:20: [react-hooks/rules-of-hooks] React Hook "useLocation" is called conditionally. React Hooks must be called in the exact same order in every component render.
src\components\PWAInstallBanner.tsx:43:3: [react-hooks/rules-of-hooks] React Hook "useEffect" is called conditionally. React Hooks must be called in the exact same order in every component render. Did you accidentally call a React Hook after an early return?
src\pages\admin\DeliveryCampaigns.tsx:22:15: [react-hooks/purity] Cannot call impure function during render (`Date.now()`).
src\pages\admin\ServiceZones.tsx:108:83: [react-hooks/purity] Cannot call impure function during render (`Date.now()`).
src\pages\customer\components\DeliveryPinMap.tsx:9:3: [react-hooks/refs] Cannot access refs during render (`callback.current = onSelect`).
src\pages\driver\DriverWallet.tsx:238:34: [react-hooks/refs] Cannot access refs during render (`retry.current.debt`).
src\pages\partners\Apply.tsx:180:94: [react-hooks/rules-of-hooks] React Hook "useLocation" cannot be called inside a callback (función local llamada `useLocation`).
```

- **Resumen de warnings baseline:** `@typescript-eslint/no-explicit-any` 292 (51 archivos), `react-hooks/set-state-in-effect` 24, `react-refresh/only-export-components` 12, `react-hooks/exhaustive-deps` 6, `@typescript-eslint/no-unused-vars` 1 (`RapidyCanvas.tsx:143` `frame`), 4 warnings sin regla (directivas `eslint-disable` sin uso en `native-bridge.js` de Android debug/release). Listado completo de `no-explicit-any` y hooks en §7 (Anexos A y B).

### 1.4 `npm run build` — EXIT 1

```text
NODE_ENV=production is not supported in the .env file. Only NODE_ENV=development is supported to create a development build of your project. If you need to set process.env.NODE_ENV, you can set it in the Vite config instead.
vite v6.4.3 building for production...
transforming...
✓ 2264 modules transformed.
✗ Build failed in 59.70s
error during build:
[vite]: Rollup failed to resolve import "libphonenumber-js/max" from "C:/Users/HP/OneDrive/Desktop/Rapidy/contracts/phone.ts".
This is most likely unintended because it can break your application at runtime.
If you do want to externalize this module explicitly add it to
`build.rollupOptions.external`
```

## 2. Snapshot final de verificación (2026-12-21 17:06:53 – 17:09:47 -05:00)

El árbol de trabajo ya tenía ~70 archivos modificados por S1–S4 y `package.json` actualizado (entre otros `vitest ^5.1.2`). Resultados de esta foto:

| Comando | Hora | Exit | Resultado |
|---|---|---|---|
| `npx tsc -b --pretty false` | 17:06:53–17:09:05 | **0** | Sin errores (incluye los 14 tests nuevos de `src/audit`) |
| `npx vitest run --reporter=dot` | 17:06:53–17:07:27 | **0** | **35 suites pasadas, 1 skipped (36); 146 tests pasados, 3 skipped (149)**; runner v5.1.2 |
| `npx eslint . -f json -o ...` | 17:06:53–17:09:47 | **1** | **488 archivos, 2 errores, 319 warnings** |
| `npm run build` | 17:06:53–17:08:24 | **0** | Compila: `✓ built in 1m 24s`; `dist/boot.js 3.4mb`; warning de chunks >500 kB (`export-*.js` 708.52 kB) y warning de `NODE_ENV=production` en `.env` |
| `npx vitest run src/audit --reporter=dot` | 17:05:29 | **0** | **14 archivos, 50 tests pasados** |
| `npx eslint src/audit -f json` | 17:05 | **0** | 14 archivos, 0 errores, 0 warnings |

- **Errores ESLint finales (únicos 2, ambos en artefactos generados de Android, no en código fuente):**

```text
android\app\build\intermediates\assets\debug\mergeDebugAssets\native-bridge.js:1013:13: [@typescript-eslint/no-unused-vars] Definition for rule '@typescript-eslint/no-unused-vars' was not found.
android\app\build\intermediates\assets\release\mergeReleaseAssets\native-bridge.js:1013:13: [@typescript-eslint/no-unused-vars] Definition for rule '@typescript-eslint/no-unused-vars' was not found.
```

- **Warnings finales (319):** `@typescript-eslint/no-explicit-any` 279 (44 archivos), `react-hooks/set-state-in-effect` 22, `react-refresh/only-export-components` 12, `react-hooks/exhaustive-deps` 1 (`DeliveryMap.tsx:44`), `@typescript-eslint/no-unused-vars` 1 (`RapidyCanvas.tsx:143` `frame`), 4 warnings sin regla en `native-bridge.js` de Android. Listado completo de hooks y `no-explicit-any` en §7 (Anexos C y D).
- **Errores transitorios observados a las 17:01:46 (corregidos por otros agentes antes de las 17:06:53):**
  - `server/admin/orders-router.ts(19,34): error TS6133: 'sql' is declared but its value is never read.`
  - `src/pages/driver/DriverOrder.tsx(143,21): error TS2339: Property 'driverCommissionRate' does not exist on type ...`
  - Errores de tipado en 2 tests nuevos propios (`src-geocoding.test.ts`, `trpc-empty-body.test.ts`), corregidos por S5 antes de la foto final.
- **Cambios de producción resueltos durante la sesión (verificados en snapshot final):** `PWAInstallBanner` (hooks condicionales), `DeliveryPinMap`/`DriverWallet` refs, `DeliveryCampaigns`/`ServiceZones` purity, `Apply` nombre de función, `useSessionSync` localStorage/roleForPath, `SessionGuard`/`useCustomerSession` (body superjson en logout/refresh), `locationUtils` delegando a `geocoding.ts`, `cookies.ts` con `serializeSessionCookie` compartido y protección de `X-Forwarded-Host`, y gran parte de los `any`/hooks de frontend.

## 3. Matriz de hallazgos (IDs S5-01…)

> Severidad: P0 bloqueante/seguridad crítica/pérdida de datos; P1 alta; P2 media; P3 baja/deuda. La columna **Estado** distingue lo que sigue vigente en el snapshot final de lo que otro subagente corrigió durante la auditoría.

| ID | Sev | Dominio sugerido | Archivo:línea (snapshot) | Evidencia / causa | Fix recomendado | Estado |
|---|---|---|---|---|---|---|
| S5-01 | **P0** | S1 | `db/seed.ts:49-63`, `db/seed.ts:240-250` | `npm run db:seed` ejecuta `DELETE FROM` sobre 12 tablas (orders, users, customers, commerces, etc.) sin guard de entorno/loopback; crea admin `admin@admin.com` con `ADMIN_PASSWORD || "admin123"`. Si se ejecuta contra una BD no local, destruye datos y deja credencial débil conocida. | Guard fail-closed (`NODE_ENV=production` o host remoto → abortar; exigir `RAPIDY_ALLOW_DESTRUCTIVE_SEED=1` y host loopback); exigir `ADMIN_PASSWORD` fuerte, sin fallback `admin123`. | Vigente (archivo sin cambios en snapshot) |
| S5-02 | **P1** | S1 | `db/create-test-users.ts:15-16,28-31,36,50-54,66,83-92` | `npm run db:users` imprime en consola email/contraseña en claro de admin, comercio y repartidor; usa `comercio123`/`moto123` fijos y `ADMIN_PASSWORD || "admin123"`; **actualiza** el hash de un admin existente, pudiendo degradar su contraseña. | Eliminar logs de credenciales; exigir variables de entorno sin defaults; no sobreescribir admins existentes sin confirmación explícita; bloquear ejecución con host no loopback. | Vigente |
| S5-03 | **P0** | S4/S2 | `src/pages/legal/ConsumerProtection.tsx:114-135`, `src/pages/legal/RegretButton.tsx:104-142` | Reclamos (nombre, cédula, teléfono, email, detalle) y arrepentimiento se guardan **solo en `localStorage`**, sin backend; se generan tickets `REC-EC-…`/`DEV-EC-…` y la UI afirma radicación formal. Confirmado en `docs/production/LEGAL.md:106-115`. PII sensible persistente sin expiración. Además `RegretButton` usa `setTimeout(500)` sin cleanup. | Persistir en servidor (tabla/estado/SLA/cola admin) con aviso de privacidad y retención; o rotular explícitamente como constancia local y no usar términos “formalmente”; limpiar timers. | Vigente (S4 solo hizo ajustes menores) |
| S5-04 | **P1** | S1 | `.env:20`, `server/boot.ts:54`, `src/lib/geocoding.ts:58-59` | `.env` local define `VITE_NOMINATIM_BASE_URL=https://nominatim.opensatreetmap.org` (typo `opensatreetmap`); Vite lo inyecta en el bundle y `server/boot.ts` CSP `connect-src` solo permite `https://nominatim.openstreetmap.org`, por lo que el navegador bloquea las peticiones. Desde que S4 hizo que `locationUtils` delegue en `geocoding.ts`, todo el geocoding local usa esa URL. | Corregir `.env` a `https://nominatim.openstreetmap.org`; añadir validación de URL/dominio permitido para `VITE_NOMINATIM_BASE_URL`; verificar variable en entorno de despliegue. | Vigente en `.env` local |
| S5-05 | P2 | S1 | `.env:2`, `server/lib/env.ts:3`, `server/lib/cookies.ts:56` | `.env` fija `NODE_ENV=production`; `npm run build` emite `NODE_ENV=production is not supported in the .env file`; en local activa ramas de producción (`env.isProduction`, validaciones estrictas, CSRF sin Origin, fallback OTP desactivado, `boot.ts` podría abrir servidor real). | Quitar `NODE_ENV` de `.env` (la plataforma lo inyecta; para dev usar script/CLI) y documentarlo; revisar que `npm run dev`/smokes locales no hereden `production`. | Vigente |
| S5-06 | P2 | S1 | `eslint.config.js:9`, `android/app/build/intermediates/assets/debug/mergeDebugAssets/native-bridge.js:1013`, `.../release/mergeReleaseAssets/native-bridge.js:1013` | `globalIgnores(['dist'])` no ignora artefactos de build de Android ni otros generados; `npx eslint .` falla (exit 1) con 2 errores `Definition for rule '@typescript-eslint/no-unused-vars' was not found` y 4 warnings de directivas en `native-bridge.js` generados. | Ampliar ignores: `android/**/build/**`, `android/app/src/main/assets/public/**`, `backups/**`, reportes; idealmente ignorar todo `android/` salvo fuentes propias; no lintar JS generado. | Vigente (única causa del exit 1 final) |
| S5-07 | P2 | S1/S3 | `.env.example`, `server/admin/settings-router.ts:57`, `server/lib/road-delivery.ts:26`, `server/queries/connection.ts:22-30`, `server/boot.ts:599`, `scripts/qa-release-pilot.mjs:5-12`, `scripts/set-admin-password.mjs:5`, `scripts/production-commerce-smoke.mjs` | Variables usadas por código/scripts ausentes de `.env.example` y/o `docs/production/ENVIRONMENT.md`: `GOOGLE_ROUTES_API_KEY`, `DB_POOL_MAX`, `DB_IDLE_TIMEOUT_MS`, `DB_CONNECT_TIMEOUT_MS`, `DB_STATEMENT_TIMEOUT_MS`, `HOST`, `PILOT_BASE_URL`, `PILOT_ADMIN_EMAIL`, `PILOT_ADMIN_PASSWORD`, `ENV_FILE`, `E2E_STRICT_UI_DELETE`. Además `docs/ENVIRONMENT.md` afirma que `NEUROCHAT_TIMEOUT_MS` “no lo valida env.ts”, pero `env.ts:155` sí lo parsea/valida, y omite `GEOAPIFY_API_KEY`/variables de wallet en la matriz. Comentario de `GEOAPIFY_API_KEY` en `.env.example:98` dice “Clave privada del servicio web de Render” (descripción engañosa). | Completar `.env.example` y matriz de `ENVIRONMENT.md`; alinear descripciones y validaciones; documentar `GOOGLE_ROUTES_API_KEY` como secreto de servidor. | Vigente |
| S5-08 | P2 | S1 | `render.yaml.bak:1-28` (líneas 13-14 `APP_SECRET` valor de longitud 52), `docs/production/ENVIRONMENT.md` | Archivo versionado obsoleto con branding `quickgo`, `APP_ID=quickgo-app`, `ADMIN_EMAIL=admin@quickgo.com` y un `APP_SECRET` de ejemplo hardcodeado (`quickgo_dev_secret_...` según doc). Aunque `sync:false` aparece junto al secreto, el valor literal está en el repo. | Eliminar/redactar `render.yaml.bak` o convertirlo en plantilla con placeholders vacíos; rotar si ese valor se usó alguna vez. | Vigente |
| S5-09 | P2 | S1 | `scripts/admin-smoke.mjs:1-36`, `scripts/redirect-smoke.ts:1-70`, `scripts/*.mjs`, `package.json:6-20` | `admin-smoke.mjs` **no tiene ninguna aserción ni exit code**: imprime status y siempre termina 0 aunque falle login o el acceso anónimo; además no envía `Origin` (con `.env` `NODE_ENV=production` el CSRF local respondería 403 y el script solo lo loguea). `redirect-smoke.ts` tampoco tiene aserciones, imprime `PAGE ERRORS` sin fallar, hardcodea `customerId=1` y `BASE=http://localhost:3000`, depende de cookie Chromium `LOCALAPPDATA\ms-playwright\chromium-1248\...` y **no está incluido en ningún `tsconfig`** (solo transpila con esbuild). Los 33 smokes/e2e no están expuestos como scripts npm; 10+ hacen `fetch` sin `AbortSignal`/timeout (`production-auth/commerce/customer/driver/finance`, `admin-api-smoke`, `driver-api-smoke`, `e2e-commerce-smoke`, etc.). | Convertir smokes a `node:assert`/exitCode !=0; parametrizar base URL/IDs; añadir `scripts` npm; añadir `AbortSignal.timeout`; incluir scripts TS en `tsconfig` o migrarlos a `.mjs`; documentar prerequisitos. | Vigente (todos los `.mjs` pasan `node --check`) |
| S5-10 | P2 | S2/S1 | `server/boot.ts:573-585`, `api/vercel.ts:1-4`, `vercel.json:1-14` | El mantenimiento `purgeClosedPartnerApplications`, el `setInterval` horario y `startWalletReminders` están dentro de `if (env.isProduction && !process.env.VERCEL)`. En despliegue Vercel (`api/vercel.ts` importa `server/boot.ts`), los recordatorios de billetera y la limpieza de expedientes **nunca se ejecutan**; `vercel.json` no define cron. | Mover jobs a rutas cron/worker invocables también en Vercel (cron protegido) o documentar que Vercel no soporta esas tareas y exigir Render/Docker; idempotencia y lock. | Vigente en snapshot final (línea 573) |
| S5-11 | P2/P3 | S4 | `src/App.tsx` (52 rutas, sin `/descargar` ni `/descargar-socios`), `src/components/PWAInstallBanner.tsx:24-25,36`, `src/components/DynamicManifest.tsx:20`, `src/pages/customer/DownloadApp.tsx`, `src/pages/driver/DownloadPartners.tsx`, `src/pages/Home.tsx`, `src/components/AuthLayout.tsx`, `src/providers/QueryProvider.tsx`, `src/lib/leaflet-fix.ts`, `src/components/ui/chart.tsx` | 45 archivos de `src` no son importados por nadie: 38 componentes `ui/*` (incluido `chart.tsx`), `AuthLayout` (único consumidor de `useAuth`), `DynamicManifest`, `leaflet-fix`, `DownloadApp`, `DownloadPartners`, `Home`, `QueryProvider`; `PWAInstallBanner` y `roleForPath` referencian rutas `/descargar*` que no existen en `App.tsx` (páginas huérfanas). `server/lib/http.ts` (`HttpClient`) no se importa en ningún sitio; `logger.ts`/`metrics.ts` no están conectados (ver S5-22). | Decidir si las páginas de descarga se enrutan o se eliminan (y quitar condiciones muertas); borrar UI no usada o documentarla como librería; retirar `HttpClient` o usarlo. | Parcial: PWAInstallBanner arregló hooks; rutas/huérfanos siguen |
| S5-12 | P2/P3 | S4 | `src/pages/partners/Apply.tsx:77`, `src/pages/partners/Apply.tsx:180` | Función local `async function useLocation()` dentro del componente: ESLint la confunde con el hook de React Router (`react-hooks/rules-of-hooks` al invocarla en `onClick`), error de lint en baseline; además sombrea el nombre del hook. | Renombrar a `locateWithGeolocation`/`locateUser` (sin prefijo `use`). | Corregido por S4 durante la auditoría (no aparece en eslint final) |
| S5-13 | P2/P3 | S4 | `src/hooks/useTheme.ts:23,32`, `src/components/SessionGuard.tsx:30` | `localStorage.getItem/setItem` sin `try/catch` en `useTheme` (hook global) y en el inicializador `useState` de `SessionGuard`; con almacenamiento bloqueado (Safari privacidad/iframe/WebView) lanza excepción y puede tumbar la app. (`useSessionSync.ts` ya fue blindado por S4.) | Envolver accesos en try/catch con fallback en memoria (mismo patrón que `useCart`/`useSessionSync`). | Vigente (useTheme y línea 30 de SessionGuard) |
| S5-14 | P2/P3 | S4 | `src/hooks/useDeliveryData.ts:67,104,124`, `src/providers/trpc.tsx:23,72-73`, `src/hooks/useCustomerSession.tsx:180,191`, `src/hooks/useAuth.ts:22`, `src/lib/customerAuthCache.ts:36`, `src/hooks/useGeocode.ts:23`, `scripts/*` | Fetches sin timeout/`AbortSignal`: `trpcCall`/`trpcMutate`, `httpLink` (todas las queries tRPC de React Query), logout/refresh de cliente, login legacy, `checkCustomerAuth`, `useGeocode` (solo recibe signal de React Query, sin deadline; además duplica `geocoding.ts` sin rate-limit 1 req/s ni email de contacto Nominatim), y scripts de smoke. `geocoding.ts` sí implementa timeout/abort/rate-limit/caché correctamente. | Centralizar fetch con `AbortSignal.timeout`/`AbortController` y cancelación al desmontar; unificar `useGeocode` con `lib/geocoding.ts`; añadir timeout a smokes. | Vigente (parcial: `locationUtils` ya delegó a `geocoding.ts`) |
| S5-15 | P3 | S4 | `src/lib/geocoding.ts:210-212` | En cache miss, `writeCache(cacheKey, coords)` guarda el objeto y `return coords` devuelve la **misma referencia**; si un llamador muta el resultado, corrompe la caché (descubierto por test `src/audit/src-geocoding.test.ts`: mutar el primer resultado cambió el siguiente valor cacheado). En cache hit sí devuelve `{...cached}`. | Devolver `{ ...coords }` o guardar/retornar copias inmutables. | Vigente |
| S5-16 | P3 | S4 | `src/hooks/useAdminSSE.ts:67-71`, `src/hooks/useOrderEvents.ts:37-42,51`, `src/hooks/usePWAInstall.ts:45-54`, `src/lib/orderAlert.ts:17-18`, `src/pages/admin/Settings.tsx:114`, `src/pages/legal/DeleteAccount.tsx:111`, `src/pages/legal/RegretButton.tsx:106,141` | Timers/listeners sin cleanup: `setTimeout` de reconexión SSE de admin no se cancela en el cleanup del efecto; listener `visibilitychange` de `useOrderEvents` añadido en pestaña oculta no se elimina al cerrar; listeners anónimos a nivel de módulo en `usePWAInstall`/`orderAlert` (singleton aceptable pero no removible); `setTimeout` de copiar/guardar en Settings/DeleteAccount/RegretButton no se limpia al desmontar (setState tardío). `Commerce/Profile` y `CartAddressModal` ahora usan refs de timer (revisar si limpian en unmount). | Guardar ids de timeout y limpiar en cleanup; usar `AbortController`/flag para callbacks; devolver cleanup en listeners de módulo o documentar su carácter global. | Parcial |
| S5-17 | P3 | S2/S4/S1 | `server/boot.ts:210,433,456,483,525,546`, `src/hooks/useAdminSSE.ts:41,52`, `src/hooks/useDriverNotification.ts:18,36`, `src/hooks/useAdminNotification.ts:42`, `eslint.config.js:33` | 16 `catch {}` vacíos (6 en `boot.ts` para escrituras SSE, 2 en SSE admin, notificaciones, etc.) que swallowan errores; ESLint tiene `no-empty: ['error', { allowEmptyCatch: true }]`, por lo que no los detecta. En SSE/parseo silencian fallos de transporte/JSON. | Registrar con logger/métrica (sin PII) o acotar; quitar `allowEmptyCatch` o justificar excepciones puntuales. | Vigente en su mayoría |
| S5-18 | P3 | S2/S4 | 44 archivos; top: `src/hooks/useDeliveryData.ts` (83), `src/pages/admin/Commerces.tsx` (20), `src/pages/admin/Dashboard.tsx` (15), `src/pages/commerce/Dashboard.tsx` (13), `src/pages/commerce/Products.tsx` (10), `src/pages/admin/Products.tsx` (10), `server/boot.ts` (5), `src/hooks/useOrderEvents.ts` (5), `src/pages/...` | **279 warnings `no-explicit-any`** (baseline 292/51 archivos). Además `server/lib/order-status-sync.ts:20,33` usa dos `eslint-disable-next-line @typescript-eslint/no-explicit-any` para `tx`. Oculta errores de contrato/backend. | Tipar contratos (`AppRouter`/Drizzle `Transaction`), usar `unknown` + narrowing; eliminar `any` de helpers HTTP y páginas admin/commerce. | Vigente (deuda) |
| S5-19 | P3 | S4 | 23 warnings hooks: ver Anexo C | 22 `react-hooks/set-state-in-effect` + 1 `exhaustive-deps` (`DeliveryMap.tsx:44` cleanup lee `requestVersion.current`); baseline tenía además 5 errores `rules-of-hooks`, 2 `purity`, 2 `refs`, 24 `set-state-in-effect` y 6 `exhaustive-deps` (todos los errores de fuente corregidos por S4 durante la sesión). `react-refresh/only-export-components` 12 (algunos en archivos huérfanos `ui/*`). | Migrar estado derivado a render/memo o eventos; snapshot de ref para cleanup; separar exports no-componente. | Parcial (sin errores, quedan warnings) |
| S5-20 | P3 | S4/S2 | `src/components/ui/chart.tsx:83-101`, `server/boot.ts:47-62` (CSP `script-src 'self' 'unsafe-inline'`) | Único `dangerouslySetInnerHTML` del repo: `ChartStyle` interpola `id`, claves de `config` y colores dentro de `<style>` sin escapar; componente actualmente huérfano, pero si se usa con datos no confiables permite inyección CSS/ruptura de `<style>`. La CSP permite `'unsafe-inline'` en scripts (necesario por script inline de `index.html`), debilitando defensa XSS. | Evitar `dangerouslySetInnerHTML` (CSS vars vía estilo React) o sanitizar/validar `id`/config; considerar nonce/hash CSP para scripts inline. | Componente huérfano; riesgo latente |
| S5-21 | P2 | S2/S4 | `contracts/privacy-contacts.ts:2-8`, `src/pages/legal/LegalHub.tsx:274,286`, `src/pages/PrivacyPolicy.tsx:414,417`, `src/pages/legal/DeleteAccount.tsx:474-475` | Contacto de privacidad/baja era un correo personal (dato redactado) en `privacy-contacts`; canales legales inconsistentes: `soporte@rapidy.app`, `privacidad@rapidy.app`, `privacidad@rapidy.ec`. Confirmado en `docs/production/LEGAL.md:165-167,476,491`. Riesgo legal/confianza y solicitudes ARCO perdidas. | Unificar buzón institucional verificado, actualizar contratos/páginas/documentos y monitorear recepción/SLA. | Resuelto Fase 3c: identidad NEUROIA S.A.S. y teléfono +593 98 786 5420 |
| S5-22 | P3 | S1/S2 | `server/lib/logger.ts`, `server/lib/metrics.ts`, `server/boot.ts:555`, `docs/production/OBSERVABILITY.md:18-32`, `db/check-db.ts:34-71`, `server/login-router.ts:107,129,160` | `logger.ts` (~400 líneas) y `metrics.ts` (~460 líneas) **no se importan en producción**; no hay `requestId`, `/api/health/ready` ni `/api/metrics` (documentado como pendiente). `boot.ts:555` loguea cada request tRPC (`[tRPC] matched: METHOD PATH`) en consola; `db/check-db.ts` imprime teléfonos/direcciones de clientes y repartidores; `login-router` imprime emails/teléfonos de seed demo. | Conectar logger/metrics/requestId/readiness con auth de métricas; retirar logs PII y logging por request o pasarlo a debug estructurado. | Documentado pendiente, sin integrar |
| S5-23 | P3 | S5/S1 | `server/lib/delivery-campaigns.test.ts:13`, `server/support-router.test.ts:19`, `server/wallet-router.test.ts:16` | 3 tests skipped por flags de entorno: `RAPIDY_CAMPAIGN_LOCAL_TEST !== "1"`, `RAPIDY_SUPPORT_LOCAL_TEST !== "1"`, `RAPIDY_WALLET_LOCAL_TEST !== "1"`. Requieren PostgreSQL loopback con bases específicas (`rapidy_campaign_test`, `rapidy_support_test`, `rapidy_wallet_test_1`) y migraciones; no hay `.only`. Sin esos flags la cobertura de integración de campañas/soporte/billetera no corre en CI. | Documentar comando reproducible (docker/postgres loopback) y job CI opcional; mantener guards de host/nombre. | Vigente (intencional) |
| S5-24 | P3 | S2 | `server/login-router.ts:43-47` | `clientIp()` confía en el primer valor de `x-forwarded-for` sin validar proxy de confianza; un cliente directo o proxy que preserve ese header puede rotar la IP para evadirlo el rate-limit de login por `ip:identifier`. `loginAttempts` ya tiene cota `LOGIN_MAX_ENTRIES=2000` y purga (mejorado por S2). | Usar IP de socket/último salto confiable (`x-real-ip`/proxy configurado) o key por identificador+IP real; documentar topología de proxies. | Vigente (riesgo condicionado al despliegue) |

### 3.1 Hallazgos descartados tras verificación (evitar falsos positivos)

- **POST de `useCustomerSession.logout/refresh` sin cuerpo:** se sospechó error porque `tRPC` hace `req.json()` en POST; se comprobó ejecutando `fetchRequestHandler` real: cuando la mutación **no declara `.input()`**, tRPC no invoca el parser de body y responde 200; `customer.logout` y `customer.refresh` no tienen `.input()`, por lo que el patrón funciona. S4 añadió además `body: JSON.stringify(superjson.serialize({}))`. Se dejó test `src/audit/trpc-empty-body.test.ts` que fija el contrato (si alguien agrega `.input()` a esas mutaciones, el frontend directo fallaría con 400 BAD_REQUEST).
- **Duplicación de `serializeCookie`:** existía en 4–5 módulos de auth en baseline con bug potencial `if (opts.maxAge)` (omitía `Max-Age=0`); S2 lo consolidó en `server/lib/cookies.ts` `serializeSessionCookie` con `!== undefined`, y se añadió test de regresión.
- **Spoof `X-Forwarded-Host: localhost` desactivando `Secure`:** existía en baseline; S2 lo corrigió exigiendo que **todos** los hosts sean loopback (`server/lib/cookies.ts:22-39`) y se añadió test.
- **`src/lib/locationUtils.ts` sin timeout/rate-limit y con dominio hardcodeado:** corregido por S4 durante la sesión delegando en `src/lib/geocoding.ts`; queda el hallazgo de duplicación en `src/hooks/useGeocode.ts` (S5-14).

## 4. Auditoría estática transversal (snapshot 16:38–16:56, contrastada a las 17:06)

### 4.1 Patrones prohibidos / riesgosos

- **`eval`, `new Function`, `innerHTML`, `document.write`, `insertAdjacentHTML`:** 0 en `src/server/contracts/api/db/scripts`.
- **`@ts-ignore` / `@ts-expect-error` / `@ts-nocheck`:** 0.
- **`eslint-disable`:** 2 en `server/lib/order-status-sync.ts:20,33` (`any` en `tx`).
- **`dangerouslySetInnerHTML`:** 1 en `src/components/ui/chart.tsx:83` (componente huérfano) — S5-20.
- **`TODO`/`FIXME`:** sin hallazgos reales (falsos positivos en textos “válido”/“todos”).
- **Secretos hardcodeados:** escaneo de patrones (`AIza`, `sk-`, `ghp_`, `AKIA`, `BEGIN PRIVATE KEY`, URLs postgres con password, asignaciones secret/password) en todo el repo (excluyendo `.env`, binarios, node_modules) sin secretos reales de producción; sí aparecen fixtures de tests/smokes, placeholders de docs y `render.yaml.bak` con `APP_SECRET` de ejemplo (S5-08). `.env` no está trackeado (`git ls-files .env` vacío). No se imprimieron valores secretos de `.env`.
- **Logs con datos sensibles:** `db/create-test-users.ts` (contraseñas en claro, S5-02), `db/check-db.ts` (teléfonos/direcciones de clientes y repartidores), `server/login-router.ts` (emails/teléfonos seed demo), `server/boot.ts:555` (cada request tRPC), `db/seed.ts` no imprime contraseña pero sí datos demo; ver S5-22.
- **`JSON.parse`:** 42 usos; los de red externa en `src` y `scripts` están dentro de `try/catch` o de manejadores que capturan el rechazo, salvo `server/wallet-router.ts:54` (`JSON.parse(unseal(value))` sobre dato descifrado de BD; si se corrompe lanza error no tipado — P3) y `src/hooks/useAuth.ts:27` (`await res.json()` sin try; `useAuth` solo lo usa el huérfano `AuthLayout` — P3). `src/pages/customer/CommerceDetail.tsx:46` y `useAdminSSE.ts:37,48` están en try/catch (vacíos en SSE, S5-17).
- **Fetches sin timeout/AbortSignal:** listados en S5-14; los del servidor (`driverRouting.ts:13`, `road-delivery.ts:36`, `otp.ts:196`, `http.ts:89`) sí usan timeout/AbortSignal (se observó que `http.ts` fue reforzado por S3 durante la sesión y quedó huérfano). `lib/geocoding.ts:121-139` maneja timeout/abort/limpieza correctamente.
- **`setInterval`/`setTimeout`/listeners:** revisados todos los usos de `src/`, `server/` y `scripts/`; la mayoría tienen cleanup correcto (`App.tsx:84-96`, `useCart`, `useSessionSync`, `usePWAInstall` efectos con timer, `useCustomerSession`, `RapidyCanvas`, `HomeHeader`, modales, `ChatRecorder`, `boot.ts` shutdown). Sin cleanup: S5-16.
- **Promesas:** `void` aparece 53 veces; la mayoría son `void query.refetch()` en handlers/`onSuccess` (promesas de React Query que no rechazan). Sin `.catch`: `useDriverNotification.ts:27` (`Notification.requestPermission().then(...)`) y `navigator.clipboard.writeText(...).then(...)` en `RegretButton.tsx:139`, `DeleteAccount.tsx:109`, `CartAddressModal.tsx:154` (si el portapapeles rechaza queda unhandled rejection — P3). `usePushNotifications.ts` sí maneja errores y limpia listeners.

### 4.2 Coherencia frontend ↔ backend

- **tRPC:** se contrastaron todos los `trpc.*` tipados (tsc final 0 errores) y las llamadas por string (`trpcCall`/`trpcMutate`/`REGISTER_ENDPOINT`) contra los routers de `server/router.ts` y `server/admin/*`: todos los paths existen (p. ej. `admin.updateSettingsBulk`, `admin.getReports`, `admin.toggleProductAvailability/Featured`, `wallet.getProof`, `login.logout/refresh`, `customer.logout/refresh`, `campaign.*`, `support.*`, `partner.*`, `admin.waTemplates.*`). `admin.listCategories` está definido **duplicado** en `server/admin/commerces-router.ts:447` y `server/admin/products-router.ts:97` (misma implementación, el spread de products sobrescribe; redundancia P3). `useDeliveryData` y `providers/trpc` duplican dos clientes tRPC (string helpers + React Query tRPC) — deuda P3.
- **Rutas HTTP/SSE:** `/api/trpc/*`, `/api/health`, `/api/events/{orders,commerce,driver,products,commerces,admin-dashboard}` y `/api/webhooks/neuroapi/whatsapp` existen en `server/boot.ts`; `/api/health/ready` y `/api/metrics` no existen (documentados pendientes, S5-22).
- **Rutas React:** 52 `<Route>` en `src/App.tsx`; todos los enlaces `to/href/navigate` estáticos de `src` tienen ruta (salvo rutas dinámicas con template que se omitieron); no hay enlaces muertos detectados. Rutas referenciadas pero no definidas: `/descargar` y `/descargar-socios` en `PWAInstallBanner`/`roleForPath`/`DynamicManifest` (S5-11).
- **Assets de `index.html`:** `favicon.png`, `favicon.ico`, `apple-touch-icon.png`, `manifest.json`, `manifest-partners.json`, `sw.js` existen en `public/`.
- **Variables de entorno:** `import.meta.env.VITE_*` usadas: `VITE_NOMINATIM_BASE_URL`, `VITE_NOMINATIM_EMAIL`, `DEV` (todas presentes en `.env.example`); `process.env.*` del servidor vs `.env.example`: diferencias en S5-07. `import.meta.env` solo aparece en `geocoding.ts`, `QueryProvider.tsx` (huérfano) y `trpc.tsx`.
- **Contratos:** `contracts/*` importados por frontend/backend sin discrepancias de tipos en tsc final; `deliveryLocation`/`partner-location`/`orderStatus`/`push*`/`driverRoute`/`serviceZones` cubiertos por tests; el fallo transitorio de `DriverOrder.driverCommissionRate` se resolvió antes de la foto final (ver §2).
- **Tests `.only`:** 0. **Tests `.skip`:** los 3 `skipIf` de S5-23.

### 4.3 Scripts `scripts/**` (34 archivos: 33 `.mjs` + `redirect-smoke.ts`)

- `node --check` sobre los 33 `.mjs`: **todos OK**. `redirect-smoke.ts` transpila con esbuild pero queda fuera de `tsconfig`; no tiene aserciones (S5-09).
- **Con aserciones reales (`assert`/`throw`/`exitCode`)**: 30 scripts. `db-migrate-check.mjs` usa checks propios (`ok`, errores/warnings, exitCode); ejecutado en solo lectura con `node scripts/db-migrate-check.mjs --skip-generate --json` → **exit 0, `ok:true`, 0 errores, 3 warnings** (migración `0008_simple_vance_astro.sql` añade valor de enum y lo usa en la misma transacción; falta snapshot `0005_snapshot.json`, tolerado por migración manual; 19/20 snapshots).
- **Sin aserciones reales**: `admin-smoke.mjs` (solo logs, exit 0 siempre), `redirect-smoke.ts` (solo logs, no falla por `pageerror`, ID cliente hardcodeado) — S5-09.
- **Dependencias/entorno por tipo:**
  - `PW-MOCK` (interceptan red con `page.route` y asertan UI/requests, requieren Chromium y servidor local): `e2e-admin-wa-templates`, `e2e-admin-wallet`, `e2e-campaigns`, `e2e-chat-media`, `e2e-chat-recording`, `e2e-driver-wallet`, `e2e-frontend-recovery`, `e2e-service-zones`, `e2e-support`.
  - `PW-LIVE` (Playwright + servidor/DB/credenciales reales): `a11y-smoke`, `e2e-admin-smoke`, `e2e-commerce-smoke`, `e2e-driver-smoke`, `e2e-smoke`, `e2e-theme-smoke`, `production-admin-smoke`, `production-commerce-smoke`, `production-customer-smoke`.
  - Solo HTTP/DB (sin Playwright): `admin-api-smoke`, `driver-api-smoke`, `production-auth-smoke`, `production-driver-smoke`, `production-finance-smoke`, `production-health-smoke`, `qa-release-pilot`, `load-test`.
  - Sin red: `db-backup`, `db-migrate-check`, `db-restore-check`, `ensure-partner-schema`, `ensure-release-schema`, `set-admin-password`.
  - `qa-release-pilot.mjs`: aserciones reales contra loopback con credenciales ficticias `rapidy.invalid` (`PILOT_BASE_URL`, `PILOT_ADMIN_EMAIL`, `PILOT_ADMIN_PASSWORD`); variables no documentadas en `.env.example`/docs (S5-07).
  - `admin-smoke.mjs` y `e2e-*` no están cableados en `package.json`; `production-*-smoke` requieren `DATABASE_URL`, `ADMIN_EMAIL/PASSWORD`, `E2E_BASE_URL`, `CHROME_PATH`/`LOCALAPPDATA` o flags de escritura (`E2E_ALLOW_REMOTE_DB`, `E2E_*_ALLOW_WRITES`). No se ejecutaron smokes que tocan red/DB/Chrome por instrucción de solo lectura y no exponer secretos.
- **Imports locales:** ninguno roto (verificación estática de todos los `from './...'` en scripts).

## 5. Tests nuevos creados (`src/audit/**`) y resultado

Comando de verificación final: `npx vitest run src/audit --reporter=dot` → **14 archivos, 50 tests, 50 passed (exit 0)**. `npx tsc -b --pretty false` → 0 errores (incluye estos tests). `npx eslint src/audit` → 0 errores, 0 warnings. Todos son deterministas, sin DB ni red real (fetch/entorno mockeados con `vi`) y sin `any`, `@ts-ignore`, `@ts-expect-error` ni catches vacíos.

| Archivo nuevo | Tests | Cobertura / regresión que valida |
|---|---|---|
| `src/audit/contracts-delivery-location.test.ts` | 3 | `deliveryLocationSchema`: límites, rangos, strict, tipos inválidos (usado por `configuredPickup`/rutas). |
| `src/audit/contracts-misc.test.ts` | 2 | `Errors` (tag/status) y coherencia de `privacy-contacts` (mailto y asunto codificado). |
| `src/audit/server-dates.test.ts` | 3 | `guayaquilDateKey`: frontera 05:00 UTC, strings ISO, año bisiesto/fin de año. |
| `src/audit/server-cookies.test.ts` | 7 | `getSessionCookieOptions`: HttpOnly/Lax/Path, Secure fail-closed en prod, loopback, spoof `X-Forwarded-Host`, `serializeSessionCookie` con `Max-Age=0` (regresión de bug histórico). |
| `src/audit/server-partner-documents.test.ts` | 5 | AES-256-GCM de `partner-documents`: roundtrip, IV aleatorio, AAD por id/tamper, validaciones de prefijo/JPEG/tamaño/base64 y criptograma truncado. |
| `src/audit/server-order-status-sync.test.ts` | 3 | `order-status-sync`: estados de cocina actualizan fila, estados de reparto ignorados, lista vacía no toca DB. |
| `src/audit/server-order-access-projections.test.ts` | 3 | `order-access`: `getViewerName` por rol/fallbacks y `safeCustomer`/`safeDriver` no exponen tokens/hashes/versiones. |
| `src/audit/src-image-utils.test.ts` | 2 | `safeImage`: fallbacks por tipo, bloqueo picsum, preservación de URLs. |
| `src/audit/src-image-upload.test.ts` | 2 | `fileToCompressedDataUrl`: rechazo de no-imagen y >8 MB antes de tocar DOM. |
| `src/audit/src-location-utils.test.ts` | 3 | `getAddressFromCoords`: delegación a Nominatim (path/params), display_name, fallbacks ante respuesta sin nombre/red/JSON inválido. |
| `src/audit/src-geocoding.test.ts` | 7 | `geocoding.ts`: entradas cortas/abortadas, caché normalizada y copias, errores HTTP/respuesta inválida, reverse + degradación, timeout con `AbortSignal` real y abort; dejó evidencia del bug de referencia compartida en S5-15. |
| `src/audit/src-session-sync.test.ts` | 3 | `roleForPath` (panel vs vitrina `/commerce/:id`, rutas públicas actuales), `safeParse`, claves de almacenamiento por rol. |
| `src/audit/src-trpc-http-helpers.test.ts` | 4 | Protocolo de `trpcCall`/`trpcMutate`: GET/POST, superjson input/output con `Date`, credenciales, errores tRPC y fallback `HTTP <status>`. |
| `src/audit/trpc-empty-body.test.ts` | 3 | Contrato tRPC para mutaciones sin `.input()` (acepta POST sin body) vs con `.input()` (400 BAD_REQUEST); documenta por qué el fetch directo de `customer.logout/refresh` funciona y cuándo se rompería. |

## 6. Chequeos realizados y limitaciones

### Ejecutados

- `git rev-parse --short HEAD`, `git status --porcelain`, `git diff --stat` (solo lectura) en varios snapshots; commit base `2044381`.
- `npx tsc -b --pretty false` (baseline fallido; snapshot intermedio con 2 errores ajenos + 2 propios corregidos; final exit 0 a las 17:09:05).
- `npx vitest run --reporter=dot` (baseline 4 fallas por deps; luego 21/1; final 35/1 y 146/3 skipped; `src/audit` 14 archivos/50 tests).
- `npx vitest run --reporter=verbose` (listado de suites y 3 tests skipped; sin `.only`).
- `npx eslint . -f json` (baseline 11 errores/341 warnings; snapshot 5 errores/326; final 2 errores/319; `src/audit` limpio) y parseo de reglas/archivos/líneas.
- `npx eslint . -f compact` (falla porque el formatter no está en ESLint 9 core).
- `npm run build` (baseline falla por `libphonenumber-js/max`; final compila con warnings de `.env` NODE_ENV y tamaño de chunk `export`).
- `node --check` de los 33 `.mjs` de `scripts/`; `npx esbuild` de `redirect-smoke.ts` (transpilación OK; sin aserciones y fuera de tsconfig).
- `node scripts/db-migrate-check.mjs --skip-generate --json` (solo lectura; exit 0, 3 warnings).
- Escaneos estáticos propios: patrones peligrosos, imports/archivos huérfanos, rutas `App.tsx` vs enlaces, env usados vs `.env.example`, tRPC strings vs routers, scripts (imports/asserts/fetch/DB/Playwright), secretos enmascarados, `JSON.parse`, `fetch`, listeners/timers, `catch` vacíos, tests skip/only.
- Verificación de assets de `public/` contra `index.html`.
- Tests nuevos escritos y ejecutados (`src/audit`).

### No ejecutados / limitados por entorno o instrucciones

- Tests de integración con PostgreSQL (`wallet-router.test.ts`, `support-router.test.ts`, `delivery-campaigns.test.ts`): 3 skipped; requieren flags `RAPIDY_*_LOCAL_TEST=1`, bases loopback específicas y migraciones; no se crearon ni tocaron BD.
- Scripts `e2e-*`, `production-*smoke`, `a11y-smoke`, `redirect-smoke`, `admin-smoke`, `load-test`: requieren servidor local/producción, Chromium (`CHROME_PATH`), credenciales/DB y algunos escrituras; no se ejecutaron para respetar solo lectura y no exponer `.env`. Se revisó sintaxis, imports, env y aserciones estáticamente.
- No se ejecutó `node scripts/db-restore-check.mjs` (requiere backups/`pg_restore`), `db-backup.mjs` (requiere `pg_dump` y BD), `ensure-partner-schema.mjs`/`ensure-release-schema.mjs` (escriben/validan esquema en BD), `set-admin-password.mjs` (escribe BD), ni `db:seed`/`db:users` (destructivos, ver S5-01/02).
- No se ejecutó `db:generate` ni se modificó `drizzle`/migraciones; `db-migrate-check` sin `--skip-generate` no se llegó a correr con generación.
- No se probó en navegador real ni WebView Capacitor (sin Playwright live/DB); las interacciones UI se evaluaron por lectura estática y los tests de lógica.
- El árbol cambió durante la sesión; cualquier línea de producción citada debe revalidarse contra el diff final del orquestador. Los resultados finales son los de las 17:06:53–17:09:47.

## 7. Anexos generados desde ESLint JSON

### Anexo A — `@typescript-eslint/no-explicit-any` baseline (292 warnings, 51 archivos, 16:38)

Total: **292** warnings en **51** archivos.

- `server/admin/drivers-router.ts` (1): 100:40
- `server/admin/orders-router.ts` (1): 44:7
- `server/admin/settings-router.ts` (3): 100:7, 384:30, 427:30
- `server/boot.ts` (5): 189:22, 189:52, 195:49, 216:28, 229:40
- `server/commerce-router.ts` (1): 190:40
- `server/events.ts` (3): 9:24, 72:45, 94:62
- `server/lib/admin-web-push.test.ts` (2): 16:46, 22:59
- `server/lib/http.ts` (2): 58:21, 74:31
- `server/lib/otp.ts` (1): 189:60
- `server/login-router.ts` (1): 229:25
- `server/order-router.ts` (1): 613:21
- `server/product-router.ts` (2): 264:42, 305:21
- `src/components/AdminLayout.tsx` (1): 36:13
- `src/components/commerce/CommerceOrderCard.tsx` (2): 30:10, 177:37
- `src/components/CommerceLayout.tsx` (2): 67:54, 93:57
- `src/hooks/useAdminSSE.ts` (1): 7:47
- `src/hooks/useAuth.ts` (1): 18:18
- `src/hooks/useDeliveryData.ts` (87): 18:28, 48:33, 68:13, 89:13, 114:29, 122:29, 144:29, 188:29, 196:29, 207:29, 217:29, 225:29, 239:25, 243:25, 255:25, 259:25, 271:25, 275:25, 285:29, 310:29, 326:29, 341:25, 341:44, 342:25, 360:29, 375:25, 375:44, 376:25, 386:77, 387:26, 387:42, 396:80, 397:26, 412:16, 431:25, 431:44, 437:41, 437:55, 438:21, 443:25, 443:44, 451:29, 459:29, 467:29, 475:29, 483:29, 491:29, 496:37, 496:51, 497:21, 500:37, 500:51, 501:21, 504:39, 504:53, 505:21, 508:39, 508:53, 509:21, 516:29, 525:29, 533:25, 533:44, 540:25, 540:44, 555:29, 569:25, 569:44, 584:34, 600:29, 608:29, 617:25, 617:44, 627:25, 627:44, 636:33, 651:29, 660:78, 661:20, 661:32, 670:87, 671:20, 671:32, 679:81, 686:29, 695:29, 704:29
- `src/hooks/useOrderEvents.ts` (5): 155:24, 165:66, 166:24, 198:77, 199:22
- `src/pages/admin/Commerces.tsx` (20): 54:52, 59:42, 64:48, 65:60, 77:14, 79:22, 83:14, 85:22, 96:33, 118:19, 136:40, 139:19, 161:19, 168:24, 200:22, 209:40, 213:19, 246:19, 678:41, 706:41
- `src/pages/admin/Dashboard.tsx` (15): 40:34, 46:54, 47:52, 48:66, 49:56, 50:70, 78:16, 84:16, 85:16, 86:16, 87:16, 88:16, 236:46, 264:46, 292:46
- `src/pages/admin/Drivers.tsx` (5): 22:42, 48:24, 59:19, 80:24, 89:19
- `src/pages/admin/Orders.tsx` (8): 51:10, 60:22, 211:21, 224:21, 230:38, 319:38, 370:34, 517:54
- `src/pages/admin/Products.tsx` (10): 23:29, 28:50, 36:14, 38:18, 48:46, 63:21, 68:42, 81:21, 86:41, 95:21
- `src/pages/admin/Settings.tsx` (3): 58:38, 115:19, 187:19
- `src/pages/commerce/Dashboard.tsx` (13): 37:31, 125:46, 127:9, 130:55, 138:13, 142:59, 145:15, 145:23, 152:48, 153:42, 162:38, 362:94, 459:43
- `src/pages/commerce/Orders.tsx` (4): 36:31, 106:30, 139:24, 298:41
- `src/pages/commerce/Products.tsx` (10): 56:42, 58:60, 79:26, 88:40, 103:24, 109:46, 121:19, 144:19, 225:51, 301:31
- `src/pages/commerce/Profile.tsx` (3): 47:37, 101:28, 101:72
- `src/pages/commerce/Stats.tsx` (4): 98:65, 100:22, 249:47, 327:48
- `src/pages/customer/Cart.tsx` (6): 73:42, 82:17, 101:49, 197:21, 218:19, 349:29
- `src/pages/customer/Chat.tsx` (5): 43:40, 44:43, 141:19, 157:28, 225:39
- `src/pages/customer/CommerceDetail.tsx` (6): 75:14, 89:51, 92:64, 92:75, 99:36, 280:41
- `src/pages/customer/components/OrderTrackingDetails.tsx` (2): 22:10, 52:36
- `src/pages/customer/components/OrderTrackingMap.tsx` (2): 104:10, 304:48
- `src/pages/customer/components/OrderTrackingTimeline.tsx` (3): 28:10, 53:52, 194:39
- `src/pages/customer/CustomerLogin.tsx` (4): 55:39, 65:19, 82:39, 103:19
- `src/pages/customer/DownloadApp.tsx` (1): 5:56
- `src/pages/customer/Home.tsx` (7): 101:30, 183:62, 222:31, 238:46, 288:72, 288:96, 350:37
- `src/pages/customer/OrderTracking.tsx` (2): 88:21, 113:19
- `src/pages/customer/Profile.tsx` (2): 137:19, 293:42
- `src/pages/customer/Register.tsx` (6): 114:39, 127:19, 145:39, 155:19, 172:39, 189:19
- `src/pages/customer/Search.tsx` (7): 79:58, 89:65, 200:46, 219:51, 232:53, 259:52, 330:55
- `src/pages/driver/DownloadPartners.tsx` (1): 5:56
- `src/pages/driver/DriverChat.tsx` (6): 19:40, 20:43, 57:41, 78:19, 86:24, 148:39
- `src/pages/driver/DriverEarnings.tsx` (3): 39:37, 57:25, 66:18
- `src/pages/driver/DriverHistory.tsx` (1): 53:32
- `src/pages/driver/DriverHome.tsx` (3): 137:21, 138:34, 312:46
- `src/pages/driver/DriverOrder.tsx` (5): 121:83, 122:51, 126:40, 345:61, 421:41
- `src/pages/legal/DeleteAccount.tsx` (1): 99:19
- `src/pages/Login.tsx` (2): 61:20, 78:39

### Anexo B — Warnings/errores de hooks baseline (16:38)

Total: **39** mensajes de hooks.

- `src/components/AdminLayout.tsx:57:5` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/components/AuthLayout.tsx:122:7` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/components/OrderChatMedia.tsx:14:45` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/components/PWAInstallBanner.tsx:22:7` [ERROR] `react-hooks/rules-of-hooks` — React Hook "usePWAInstall" is called conditionally. React Hooks must be called in the exact same order in every component render.
- `src/components/PWAInstallBanner.tsx:23:41` [ERROR] `react-hooks/rules-of-hooks` — React Hook "useState" is called conditionally. React Hooks must be called in the exact same order in every component render.
- `src/components/PWAInstallBanner.tsx:24:20` [ERROR] `react-hooks/rules-of-hooks` — React Hook "useLocation" is called conditionally. React Hooks must be called in the exact same order in every component render.
- `src/components/PWAInstallBanner.tsx:43:3` [ERROR] `react-hooks/rules-of-hooks` — React Hook "useEffect" is called conditionally. React Hooks must be called in the exact same order in every component render. Did you accidentally call a React Hook after an early return?
- `src/components/PhoneInput.tsx:84:19` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/components/SessionGuard.tsx:76:9` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/components/SessionGuard.tsx:136:49` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/components/commerce/ProductModal.tsx:83:5` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/components/ui/carousel.tsx:96:5` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/hooks/use-mobile.ts:14:5` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/hooks/useDeliveryData.ts:151:7` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/hooks/useDeliveryData.ts:162:5` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/hooks/useTheme.ts:52:5` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/pages/admin/Commerces.tsx:90:21` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/pages/admin/Dashboard.tsx:98:21` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/pages/admin/Dashboard.tsx:108:5` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/pages/admin/DeliveryCampaigns.tsx:22:15` [ERROR] `react-hooks/purity` — Error: Cannot call impure function during render
- `src/pages/admin/Orders.tsx:155:7` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/pages/admin/Products.tsx:44:7` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/pages/admin/Products.tsx:46:6` [WARN] `react-hooks/exhaustive-deps` — React Hook useEffect has a missing dependency: 'allProducts.length'. Either include it or remove the dependency array.
- `src/pages/admin/ServiceZones.tsx:48:6` [WARN] `react-hooks/exhaustive-deps` — React Hook useEffect has a missing dependency: 'zone'. Either include it or remove the dependency array.
- `src/pages/admin/ServiceZones.tsx:108:83` [ERROR] `react-hooks/purity` — Error: Cannot call impure function during render
- `src/pages/admin/Settings.tsx:59:5` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/pages/customer/DownloadApp.tsx:11:7` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/pages/customer/OrderTracking.tsx:49:93` [WARN] `react-hooks/exhaustive-deps` — React Hook useMemo has a missing dependency: 'pin'. Either include it or remove the dependency array.
- `src/pages/customer/OrderTracking.tsx:49:94` [WARN] `react-hooks/exhaustive-deps` — React Hook useMemo has a complex expression in the dependency array. Extract it to a separate variable so it can be statically checked.
- `src/pages/customer/OrderTracking.tsx:49:104` [WARN] `react-hooks/exhaustive-deps` — React Hook useMemo has a complex expression in the dependency array. Extract it to a separate variable so it can be statically checked.
- `src/pages/customer/OrderTracking.tsx:126:7` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/pages/customer/components/DeliveryPinMap.tsx:9:3` [ERROR] `react-hooks/refs` — Error: Cannot access refs during render
- `src/pages/driver/DeliveryMap.tsx:44:22` [WARN] `react-hooks/exhaustive-deps` — The ref value 'requestVersion.current' will likely have changed by the time this effect cleanup function runs. If this ref points to a node rendered by React, copy 'requestVersion.current' to a variable inside the effect, and use that variable in the cleanup function.
- `src/pages/driver/DeliveryMap.tsx:59:7` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/pages/driver/DownloadPartners.tsx:11:7` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/pages/driver/DriverOrder.tsx:56:5` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/pages/driver/DriverOrder.tsx:99:5` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/pages/driver/DriverWallet.tsx:238:34` [ERROR] `react-hooks/refs` — Error: Cannot access refs during render
- `src/pages/partners/Apply.tsx:180:94` [ERROR] `react-hooks/rules-of-hooks` — React Hook "useLocation" cannot be called inside a callback. React Hooks must be called in a React function component or a custom React Hook function.

### Anexo C — Warnings/errores de hooks snapshot final (17:09)

Total: **23** mensajes de hooks.

- `src/components/AdminLayout.tsx:57:5` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/components/AuthLayout.tsx:122:7` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/components/OrderChatMedia.tsx:14:45` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/components/PhoneInput.tsx:84:19` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/components/SessionGuard.tsx:83:9` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/components/SessionGuard.tsx:143:49` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/components/commerce/ProductModal.tsx:83:5` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/components/ui/carousel.tsx:96:5` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/hooks/use-mobile.ts:14:5` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/hooks/useDeliveryData.ts:204:7` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/hooks/useDeliveryData.ts:215:5` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/hooks/useTheme.ts:52:5` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/pages/admin/Commerces.tsx:90:21` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/pages/admin/Dashboard.tsx:128:26` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/pages/admin/Orders.tsx:168:7` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/pages/admin/Settings.tsx:59:5` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/pages/customer/DownloadApp.tsx:11:7` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/pages/customer/OrderTracking.tsx:132:7` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/pages/driver/DeliveryMap.tsx:44:22` [WARN] `react-hooks/exhaustive-deps` — The ref value 'requestVersion.current' will likely have changed by the time this effect cleanup function runs. If this ref points to a node rendered by React, copy 'requestVersion.current' to a variable inside the effect, and use that variable in the cleanup function.
- `src/pages/driver/DeliveryMap.tsx:59:7` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/pages/driver/DownloadPartners.tsx:11:7` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/pages/driver/DriverOrder.tsx:59:5` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders
- `src/pages/driver/DriverOrder.tsx:107:5` [WARN] `react-hooks/set-state-in-effect` — Error: Calling setState synchronously within an effect can trigger cascading renders

### Anexo D — `@typescript-eslint/no-explicit-any` snapshot final (279 warnings, 44 archivos, 17:09)

Total: **279** warnings en **44** archivos.

- `server/admin/drivers-router.ts` (1): 104:40
- `server/admin/settings-router.ts` (3): 117:7, 401:30, 444:30
- `server/boot.ts` (5): 189:22, 189:52, 195:49, 216:28, 229:40
- `server/events.ts` (3): 9:24, 72:45, 94:62
- `server/product-router.ts` (1): 264:42
- `src/components/AdminLayout.tsx` (1): 36:13
- `src/components/commerce/CommerceOrderCard.tsx` (2): 30:10, 177:37
- `src/components/CommerceLayout.tsx` (2): 67:54, 93:57
- `src/hooks/useAdminSSE.ts` (1): 7:47
- `src/hooks/useAuth.ts` (1): 18:18
- `src/hooks/useDeliveryData.ts` (83): 162:29, 175:29, 197:29, 241:29, 254:29, 270:29, 280:29, 293:29, 307:25, 311:25, 323:25, 327:25, 339:25, 343:25, 353:29, 378:29, 394:29, 409:25, 409:44, 410:25, 428:29, 443:25, 443:44, 444:25, 454:77, 455:26, 455:42, 464:80, 465:26, 480:16, 499:25, 499:44, 505:41, 505:55, 506:21, 511:25, 511:44, 519:29, 527:29, 535:29, 543:29, 551:29, 559:29, 564:37, 564:51, 565:21, 568:37, 568:51, 569:21, 572:39, 572:53, 573:21, 576:39, 576:53, 577:21, 584:29, 593:29, 601:25, 601:44, 608:25, 608:44, 623:29, 637:25, 637:44, 652:34, 668:29, 676:29, 685:25, 685:44, 695:25, 695:44, 704:33, 730:29, 739:78, 740:20, 740:32, 749:87, 750:20, 750:32, 758:81, 765:29, 774:29, 783:29
- `src/hooks/useOrderEvents.ts` (5): 166:24, 176:66, 177:24, 209:77, 210:22
- `src/pages/admin/Commerces.tsx` (20): 54:52, 59:42, 64:48, 65:60, 77:14, 79:22, 83:14, 85:22, 96:33, 118:19, 136:40, 139:19, 162:19, 169:24, 202:22, 211:40, 215:19, 249:19, 682:41, 711:41
- `src/pages/admin/Dashboard.tsx` (15): 40:34, 46:54, 47:52, 48:66, 49:56, 50:70, 84:16, 85:16, 86:16, 87:16, 88:16, 89:16, 262:46, 290:46, 318:46
- `src/pages/admin/Drivers.tsx` (4): 23:42, 49:24, 60:19, 110:19
- `src/pages/admin/Orders.tsx` (8): 51:10, 60:22, 224:21, 237:21, 243:38, 332:38, 383:34, 537:54
- `src/pages/admin/Products.tsx` (10): 23:29, 28:50, 38:14, 40:18, 53:46, 70:21, 77:42, 92:21, 99:41, 110:21
- `src/pages/admin/Settings.tsx` (3): 58:38, 116:19, 189:19
- `src/pages/commerce/Dashboard.tsx` (13): 37:31, 125:46, 127:9, 130:55, 138:13, 142:59, 145:15, 145:23, 152:48, 153:42, 162:38, 362:94, 459:43
- `src/pages/commerce/Orders.tsx` (4): 37:31, 127:30, 160:24, 335:41
- `src/pages/commerce/Products.tsx` (10): 57:42, 59:60, 81:26, 90:40, 105:24, 111:46, 123:19, 150:19, 247:51, 323:31
- `src/pages/commerce/Profile.tsx` (3): 48:37, 103:28, 103:72
- `src/pages/commerce/Stats.tsx` (4): 122:65, 124:22, 273:47, 351:48
- `src/pages/customer/Cart.tsx` (6): 73:42, 82:17, 102:49, 201:21, 222:19, 355:29
- `src/pages/customer/Chat.tsx` (5): 43:40, 44:43, 161:19, 181:28, 249:39
- `src/pages/customer/CommerceDetail.tsx` (6): 75:14, 89:51, 92:64, 92:75, 99:36, 281:41
- `src/pages/customer/components/OrderTrackingDetails.tsx` (2): 22:10, 52:36
- `src/pages/customer/components/OrderTrackingMap.tsx` (2): 104:10, 305:48
- `src/pages/customer/components/OrderTrackingTimeline.tsx` (3): 28:10, 53:52, 194:39
- `src/pages/customer/CustomerLogin.tsx` (4): 56:39, 67:19, 85:39, 106:19
- `src/pages/customer/DownloadApp.tsx` (1): 5:56
- `src/pages/customer/Home.tsx` (7): 108:30, 198:62, 245:31, 261:46, 311:72, 311:96, 373:37
- `src/pages/customer/OrderTracking.tsx` (2): 94:21, 119:19
- `src/pages/customer/Profile.tsx` (2): 138:19, 294:42
- `src/pages/customer/Register.tsx` (6): 114:39, 127:19, 146:39, 157:19, 175:39, 192:19
- `src/pages/customer/Search.tsx` (7): 79:58, 89:65, 200:46, 219:51, 232:53, 259:52, 330:55
- `src/pages/driver/DownloadPartners.tsx` (1): 5:56
- `src/pages/driver/DriverChat.tsx` (6): 21:40, 22:43, 60:41, 96:19, 104:24, 166:39
- `src/pages/driver/DriverEarnings.tsx` (5): 40:37, 58:25, 67:18, 71:13, 74:13
- `src/pages/driver/DriverHistory.tsx` (1): 58:32
- `src/pages/driver/DriverHome.tsx` (4): 144:21, 145:34, 147:13, 325:46
- `src/pages/driver/DriverOrder.tsx` (5): 129:83, 130:51, 134:40, 371:61, 447:41
- `src/pages/legal/DeleteAccount.tsx` (1): 100:19
- `src/pages/Login.tsx` (1): 81:39
