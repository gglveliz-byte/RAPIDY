const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function localHost(value, label) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${label} no es una URL válida.`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:" && url.protocol !== "postgres:" && url.protocol !== "postgresql:") {
    throw new Error(`${label} debe ser http(s):// o postgres(ql)://.`);
  }
  const host = url.hostname.toLowerCase();
  return LOCAL_HOSTS.has(host);
}

/**
 * Local maintenance/smoke scripts mutate fixtures and delete rows. Refuse to
 * run against a non-loopback API or database unless the operator explicitly
 * sets E2E_ALLOW_REMOTE_DB=1 (authorized staging only).
 */
export function assertLocalTargets({ baseUrl, env = process.env, allowVar = "E2E_ALLOW_REMOTE_DB" } = {}) {
  if (env[allowVar] === "1") return;
  if (baseUrl && !localHost(baseUrl, "E2E_BASE_URL")) {
    throw new Error(
      `E2E_BASE_URL apunta a un host remoto. Define ${allowVar}=1 solo para un entorno autorizado.`,
    );
  }
  if (env.DATABASE_URL && !localHost(env.DATABASE_URL, "DATABASE_URL")) {
    throw new Error(
      `DATABASE_URL apunta a un host remoto. Define ${allowVar}=1 solo para una base autorizada.`,
    );
  }
}
