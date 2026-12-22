# Documento de la Verdad en Vivo — RAPIDY

> Última actualización: **2026-12-22** (cierre Fase 4 — revisión independiente multi-subagente)
> Rama: `master` · Base auditada: `00ee8b2` + cambios Fase 4 (commit local al cierre, pendiente de push)
> Fuente operativa vigente. Los documentos históricos (`docs/audit/MEGA_QA_BASELINE_2026-12-21.md`, `docs/audit/*.md` por ruta y secciones marcadas como históricas) son contexto, no backlog.

## 1. Objetivo y ejecución

Revisión independiente del sistema parte por parte, con perímetros disjuntos y documento vivo:

| Frente | Subagente | Sesión | Alcance | Estado |
|---|---|---|---|---|
| Frontend, UI/UX, accesibilidad y consistencia de flujos | A — Auditor frontend y UX | `ses_d61abda5effenjnYxdgIbpkOnL` | Solo `src/**` (+ tests `src/audit/**`) | COMPLETADO |
| Backend, seguridad, datos, integraciones y scripts | B — Auditor backend y seguridad | `ses_d61abda5bffeayrE237RRvpt67` | `server/**`, `db/**`, `contracts/**`, `scripts/**` | COMPLETADO |
| Producto, operación, docs, Android/PWA y coherencia funcional | C — Auditor producto/ops/docs | `ses_d61abda4effeRctwWqvnZlrEhR` | Solo lectura | COMPLETADO |
| Normalización de documentación/runbooks/skills | D — Normalizador de docs | `ses_d61a002d9ffeCOW6wRj7D406rD` | Solo docs/README/skills | COMPLETADO |

El orquestador integró los hallazgos, corrigió los cruces detectados durante la verificación real, actualizó este documento, regeneró artefactos y limpió el tablero Trello sin eliminar tarjetas.

## 2. Verificación final Fase 4 (2026-12-22)

| Comprobación | Resultado |
|---|---|
| `npx tsc -b --pretty false` | **exit 0** |
| `npx vitest run --reporter=dot` | **50 suites passed / 1 skipped (51)** · **208 tests passed / 4 skipped (212)** |
| `npx eslint . --quiet` | **exit 0**, 0 errores · 276 warnings (252 `no-explicit-any`, 18 `set-state-in-effect`, 6 `react-refresh`) |
| `npm run build` | **exit 0** (Vite + esbuild `dist/boot.js` 3.5 MB) |
| `npm audit --omit=dev` | **0 vulnerabilidades** de producción |
| `npm audit` completo | 13 vulnerabilidades dev-only transitivas (8 moderate, 5 high; `@capacitor/cli`, `native-run`, `plist`, `xcode`, `drizzle-kit`, `esbuild`, `glob`, `minimatch`, `@hono/vite-dev-server`, etc.) → tarjeta #119 |
| Migraciones en base aislada fresca `rapidy_f4` (PostgreSQL 16.16 loopback) | **21/21 aplicadas** · `db-migrate-check --db --expect-current` exit 0 |
| `rapidy_e2e` / `rapidy_finance_qa` | 21/21 migraciones cada una (solo lectura) |
| Tests integración con flags y PostgreSQL loopback | legal `3/3`, support `2/2`, campaigns `2/2`, wallet `1/1` = **8/8 PASS**; `data-keys` + `legal-crypto` **4/4 PASS** |
| Smokes navegador/API (Vite dev + BD aislada) | production-health `13/13`, auth `49/49`, admin `70/70`, commerce `60/60`, customer `35/35` (2 corridas), driver `50/50`, finance `45/45`, admin-api `29/29`, driver-api `16/16`, e2e-smoke `11/11`, e2e-commerce `20/20`, e2e-driver `8/8`, e2e-admin `12/12`, e2e-theme `50/50`, a11y `192/192` |
| E2E especializados | admin-wallet, driver-wallet, campaigns, service-zones, chat-media, chat-recording, support, frontend-recovery, admin-wa-templates, admin-smoke, redirect-smoke: **PASS** |
| Piloto release sobre build de producción `dist/boot.js` (`qa-release-pilot.mjs`, loopback) | **PASS** (health, estáticos, login admin ficticio, anónimo bloqueado, billetera apagada) |
| Rutas legales sobre build de producción con Chromium real | **7/7 PASS** (NEUROIA S.A.S., RUC 1793235505001, +593 98 786 5420; sin correos/PII; 0 pageerrors) |
| Modal de eliminación autenticada en Perfil (Chromium real) | **PASS** (confirmación explícita, sin ejecutar borrado en prueba) |
| Android release (`npx cap sync android` + Gradle offline, JDK 21) | **BUILD SUCCESSFUL** · `app-release.aab` 8.425.188 bytes (8.03 MiB), `app-release.apk` 8.730.583 bytes (8.33 MiB), versionCode 3 / versionName 1.0.2, `allowBackup=false` |
| `node --check` scripts `.mjs` | 0 fallos de sintaxis |
| `git diff --check` | sin errores de whitespace |
| `.env` local con `NODE_ENV=production` (solo validación de arranque) | OK: `APP_ID`, `APP_SECRET`, `DATABASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `NEUROCHAT_API_KEY` presentes; `OTP_DEV_FALLBACK=false`; aviso `OWNER_UNION_ID` (recomendada, no bloqueante) |

## 3. Correcciones Fase 4 (resumen por frente)

### Backend / seguridad / datos (B + orquestador)
- Login normaliza email (`lower(users.email)`) y rechaza identidad ambigua; logs sin PII.
- Liquidaciones (`toggleCommerceSettled`/`toggleDriverSettled`) preservan `orders.updated_at`.
- Comprobantes: validación canónica base64 + magic bytes por MIME; fixtures de finance smoke actualizados; nuevos tests `order-receipt.test.ts` y `orders-settlement.test.ts`.
- `getAvailableForDriver` con límite 50; idempotencia ajena devuelve `CONFLICT`; KPI `pendingOrders` incluye `picked_up`.
- `TRUST_PROXY_HOPS=0` devuelve `null` antes de leer `x-real-ip`; `Cache-Control: no-store` en `/api` (excepto SSE).
- Legal: validación de email opcional, rate limit global 3/h por teléfono con advisory lock + lock IP, año de folio en `America/Guayaquil`; `requestDeletion` transaccional con locks/límites; teléfono anonimizado acotado a `varchar(20)`.
- `db-restore-check.mjs` exige `legal_requests` (26 tablas); `db/check-db.ts` con `sql.identifier` y conteo real desde `driver_earnings`; `db/seed.ts` alineado a NEUROIA S.A.S./teléfono oficial sin banco/email ficticios.
- Smokes de escritura protegidos contra BD remota sin flag (`E2E_ALLOW_REMOTE_DB` / modo seguro).
- Cifrado: nuevas claves dedicadas opcionales `RAPIDY_LEGAL_DATA_KEY` y `RAPIDY_PARTNER_DATA_KEY` (64 hex, validadas en `env.ts`) con fallback de descifrado HKDF(`APP_SECRET`) para datos existentes; documentado el riesgo real de rotar `APP_SECRET` y que no hay job de recifrado automático. Test `server/lib/data-keys.test.ts`.

### Frontend / UX / accesibilidad (A + orquestador)
- **Baja de cuenta autenticada:** Perfil expone `customer.deleteAccount` con modal, checkbox de confirmación, alcance explícito, error inline, anti doble envío y logout; enlace secundario al formulario público. `/eliminar-cuenta` enlaza a Perfil.
- Checkout bloqueado si `quote` falla con reintento; upload de imágenes restringido a JPEG/PNG/WEBP; `imageBackground()` escapa URLs en CSS; búsqueda con `refetch` sin recarga y tarjetas semánticas sin botones anidados (aria-label conservado: `producto de comercio`).
- Push admin: limpieza de suscripción local en los tres cierres de sesión (Dashboard, Settings, AdminLayout).
- Idempotencia compartida (`src/lib/idempotency.ts`) en carrito/retiros; guards de doble envío/borrado en Admin, Commerce y Driver.
- Dashboard comercio con estados activos correctos (`received/accepted/preparing`), fechas con respaldo y `unitType` legacy normalizado.
- Driver: watch GPS con refs estables, error/retry de perfil, estado vacío correcto y fechas `America/Guayaquil`; chat sin duplicados ni archivos basura; borradores de chat limpiados en logout.
- Tema oscuro/a11y: variantes `dark:` en páginas legales y superficies, targets ≥40/44px, `MotionConfig reducedMotion="user"`, aria/IDs, NotFound traducido, copy engañoso corregido.
- **Cruce corregido en verificación real:** logout cliente tenía carrera (`SessionGuard` re-ejecutaba `checkCustomerAuth` al cambiar `isAuthenticated` y restauraba sesión antes de completar `customer.logout`, provocando rebotes `/home` y 401). Se eliminó `isAuthenticated` de las deps del efecto de verificación, se usa `flushSync` al limpiar sesión y se mantiene limpieza de query cache; smoke customer `35/35` estable en 2 corridas. También se corrigió remonte de `Chat` al hidratar sesión (`key={chatOrderId}` + hidratación de borrador).

### Documentación / operación (D + orquestador)
- `README.md` reemplazado por README real de RAPIDY; `ROUTES.md`, `REQUISITOS.md`, `MAPA_DEL_SISTEMA.md`, `QUICKGO_SUMMARY.md` marcados como históricos.
- `docs/production/LEGAL.md`, `GO_LIVE.md`, `DATABASE.md`, `DEPLOYMENT.md`, `SECURITY.md`, `BACKUP_DR.md`, `PAYMENTS.md`, `ENVIRONMENT.md`, `PWA.md`, `ACCESSIBILITY.md`, `OBSERVABILITY.md`, `CUSTOMER.md`, `ADMIN.md` actualizados; contradicción Docker/auto-migración documentada según comportamiento real; skill `rapidy-customer-flow` corregida a `npm run db:migrate` (`db:push` no se usa en producción).
- Repo: retiradas del índice las 79 capturas de prueba con PII (`screenshots/`, `test-flow-screenshots/`; siguen ignoradas localmente), eliminados `public/icon-192.svg` y `public/icon-512.svg` placeholder, `screenshots/` añadido a `.gitignore`/`.dockerignore`, `RAPIDY_LEGAL_LOCAL_TEST=1` documentado en `.env.example`/ENVIRONMENT, `AndroidManifest.xml` con `allowBackup="false"`.

## 4. Pendientes reales abiertos (no bloquean build; sí go-live/features)

| ID | Prioridad | Tipo | Pendiente | Evidencia / tarjeta |
|---|---|---|---|---|
| OPEN-01 | P1 | Credencial | `FIREBASE_SERVICE_ACCOUNT_JSON` y `android/app/google-services.json` real (sigue placeholder `AIzaSy_RAPIDY_PLACEHOLDER_KEY`); reconstruir AAB/APK y probar push real | Trello #151, #120 |
| OPEN-02 | P1 | Credencial | `WEB_PUSH_VAPID_SUBJECT/PUBLIC_KEY/PRIVATE_KEY`, `GEOAPIFY_API_KEY`, `GOOGLE_ROUTES_API_KEY`, `CRON_SECRET`, `METRICS_TOKEN`; validar OTP real NeuroChat/WhatsApp y Play Console | Trello #151 |
| OPEN-03 | P0 | Legal/decisión | Matriz de anonimización/retención/purga de bajas (backend solo anonimiza fila `customers`; PII en claro en `legal_requests`/`account_deletion_requests` salvo cédula/RUC); DPD y revisión legal final | Trello #150, `docs/production/LEGAL.md` |
| OPEN-04 | P1 | Ops/decisión | Backup automático + copia externa + restore drill productivo; APM/alertas externas (Sentry/OTel) y `METRICS_TOKEN` | Trello #152 |
| OPEN-05 | P1 | Ops | Confirmar migración 0020 en Neon producción (solo lectura) y decidir si se retira la auto-migración del entrypoint Docker; en Vercel aplicar `npm run db:migrate` antes de desplegar | Trello #117, #154 |
| OPEN-06 | P2 | Config | Verificar/actualizar `app_settings` de producción: `support_phone` = +593 98 786 5420, `support_email` monitoreado, `bank_transfer_info` real, tarifas/mínimos | Trello #153 |
| OPEN-07 | P2 | Decisión infra | Destino canónico Render/Docker (instancia única SSE/rate-limit en memoria) vs Vercel serverless; alinear `capacitor.config.json` (hoy `https://rapidy.onrender.com`) y probar en staging real | Trello #154 |
| OPEN-08 | P3 | Deuda | 276 warnings ESLint (252 any, 18 set-state-in-effect, 6 react-refresh); 13 vulns dev-only; `relations.ts` parcial; revisión legal de copy final | Trello #54, #55, #119, #120, #149 |
| OPEN-09 | P3 | Producto | Tarjetas de features pendientes de validación física/decision: #1 notificaciones/sonido en dispositivo real; #5 correo administrado (fuera de alcance, lo gestiona el negocio) | Trello #1, #5 |

### Credenciales/entorno: estado exacto
- **`.env` local pasa validación de producción**: `APP_ID`, `APP_SECRET`, `DATABASE_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `NEUROCHAT_API_KEY` presentes y `OTP_DEV_FALLBACK=false`; `OWNER_UNION_ID` ausente (solo warning).
- Las variables de OPEN-01/02 no están en `.env` local; el código degrada de forma segura sin ellas. Deben cargarse en el gestor de secretos del entorno real (Render/Vercel), no solo en `.env`.
- `DATABASE_URL` local apunta a Neon remoto: las pruebas destructivas/smokes se ejecutaron solo contra PostgreSQL loopback aislado.

## 5. Trello — estado final

Lista de hechos renombrada a **`Hecho (2026-12-22)`** (`6b2a14d54f78594ea82bcfd7`). No se eliminó ninguna tarjeta.

| Lista | ID | Tarjetas | Contenido |
|---|---|---:|---|
| Hecho (2026-12-22) | `6b2a14d54f78594ea82bcfd7` | **141** | 11 tarjetas previas + 130 movidas Fase 4 (hallazgos audit #16–#149 resueltos y features #2–#4/#6–#13 verificadas) |
| backlog | `6b20679df640756c47f0b762` | **7** | #1, #5, #54, #55, #119, #120, #149 (pendientes reales/deuda descritos en OPEN-02/08/09) |
| listo para implementar, plan de implementacion o correccion | `6b29b4cfe2d5763f0b5918e9` | **6** | #117 (migración/deploy) + nuevas #150–#154 (baja/retención, credenciales, backup/observabilidad, app_settings, destino de despliegue) |
| implementado | `6b29b4ea9dc1ba739ea86fd6` | 0 | — |
| en revision | `6b29b4f3e199c676248268fb` | 0 | — |
| producción | `6b29b4fd1d282c9c4a4177ea` | 0 | — |

## 6. Criterio de cierre

- **Código y build:** listo y verificado (tsc, 208 tests, ESLint 0 errores, build, audit prod 0, migraciones 21/21, smokes/E2E/piloto y Android release).
- **Go-live real:** condicionado a cerrar OPEN-01..07 (credenciales reales, migración/Neon y backdrop/observabilidad, configuración productiva y decisión legal de bajas/retención). Las tarjetas #150–#154 y el backlog restante concentran estos pendientes.
- **Push:** cambios Fase 4 quedan en commit local; no pushear sin confirmación del usuario (render despliega automáticamente).
