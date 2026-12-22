# RAPIDY

Plataforma de delivery multi-comercio para clientes, comercios, repartidores y
administración. Incluye SPA/PWA instalable, API tRPC/SSE en Node.js y empaquetado
Android con Capacitor.

## Stack

- **Runtime servidor:** Node.js 24 en Docker (`package.json` exige `>=22.12.0`), Hono + tRPC, SSE.
- **Frontend:** React 19 + Vite + TypeScript + Tailwind CSS.
- **Datos:** PostgreSQL + Drizzle ORM (migraciones SQL versionadas).
- **PWA/Android:** service worker propio, manifests cliente/socios y Capacitor.

## Comandos principales

```bash
npm run dev          # servidor de desarrollo
npm run build        # build Vite (dist/public) + bundle servidor (dist/boot.js)
npm test             # Vitest
npm run lint         # ESLint
npm run check        # TypeScript (tsc -b)
npm run db:check     # preflight de migraciones (scripts/db-migrate-check.mjs)
npm run db:migrate   # aplica migraciones pendientes (scripts/db-migrate.mjs)
```

- En producción **no** se usa `db:push`: las migraciones se aplican con
  `npm run db:migrate` (Vercel/otros antes de desplegar) o mediante el
  entrypoint de la imagen Docker/Render (ver `docs/production/DEPLOYMENT.md` y
  `docs/production/DATABASE.md`).
- Copia `.env.example` a `.env` solo para desarrollo local y completa tus
  propios valores. Nunca commitear `.env` ni secretos.

## Documentación

- **Estado actual y hallazgos:** [`docs/audit/VERDAD_EN_VIVO.md`](docs/audit/VERDAD_EN_VIVO.md)
- **Despliegue en producción:** [`docs/production/DEPLOYMENT.md`](docs/production/DEPLOYMENT.md)
- **Base de datos y migraciones:** [`docs/production/DATABASE.md`](docs/production/DATABASE.md)
- **Entorno y secretos:** [`docs/production/ENVIRONMENT.md`](docs/production/ENVIRONMENT.md)
- **Seguridad HTTP/sesión:** [`docs/production/SECURITY.md`](docs/production/SECURITY.md)
- **Backup y recuperación:** [`docs/production/BACKUP_DR.md`](docs/production/BACKUP_DR.md)
- **Legal/LOPDP:** [`docs/production/LEGAL.md`](docs/production/LEGAL.md)
- Resto de runbooks: [`docs/production/`](docs/production/)

Los documentos `ROUTES.md`, `REQUISITOS.md`, `MAPA_DEL_SISTEMA.md` y
`QUICKGO_SUMMARY.md` son históricos/desactualizados; la fuente vigente es
`docs/audit/VERDAD_EN_VIVO.md` y los runbooks de `docs/production/`.
