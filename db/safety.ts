const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

export function requireDatabaseUrl(script: string): string {
  const raw = process.env.DATABASE_URL?.trim();
  if (!raw) {
    throw new Error(`${script}: DATABASE_URL es obligatorio.`);
  }
  return raw;
}

/**
 * Fail-closed guard for local DB maintenance scripts:
 * - rejects NODE_ENV=production;
 * - requires a valid PostgreSQL URL on loopback;
 * - optionally requires an explicit confirmation flag for destructive scripts.
 */
export function assertDestructiveDbAllowed(
  script: string,
  { requireConfirmation = true }: { requireConfirmation?: boolean } = {},
): string {
  if (process.env.NODE_ENV === "production") {
    throw new Error(`${script}: prohibido ejecutar con NODE_ENV=production.`);
  }
  const raw = requireDatabaseUrl(script);
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(`${script}: DATABASE_URL no es una URL válida.`);
  }
  if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error(`${script}: DATABASE_URL debe usar postgres:// o postgresql://.`);
  }
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (!LOCAL_HOSTS.has(host)) {
    throw new Error(
      `${script}: DATABASE_URL apunta a un host no local (${host}); abortado por seguridad.`,
    );
  }
  if (requireConfirmation && process.env.RAPIDY_ALLOW_DESTRUCTIVE_SEED !== "1") {
    throw new Error(
      `${script}: script destructivo. Confirma con RAPIDY_ALLOW_DESTRUCTIVE_SEED=1 (solo desarrollo local).`,
    );
  }
  return raw;
}
