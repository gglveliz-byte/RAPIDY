const IP_CHARS = /^[0-9a-fA-F:.%[\]_-]+$/;
const MAX_IP_LENGTH = 64;

function sanitizeIp(raw: string | null | undefined): string | null {
  const value = raw?.trim();
  if (!value || value.length > MAX_IP_LENGTH) return null;
  if (!IP_CHARS.test(value)) return null;
  return value;
}

/**
 * Cantidad de proxies confiables que agregan su par al final de
 * X-Forwarded-For. Con 1 (por defecto) se toma el último salto, que es la IP
 * que agregó el proxy inmediato; configurar 0 ignora cabeceras de proxy.
 */
function trustedProxyHops(): number {
  const raw = process.env.TRUST_PROXY_HOPS?.trim();
  if (raw) {
    const parsed = Number(raw);
    if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 10) return parsed;
  }
  return 1;
}

export function getClientIp(req: Request): string | null {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const hops = trustedProxyHops();
    if (hops > 0) {
      const chain = forwarded
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean);
      if (chain.length > 0) {
        const index = Math.max(0, chain.length - hops);
        const candidate = sanitizeIp(chain[index]);
        if (candidate) return candidate;
      }
    }
  }
  return sanitizeIp(req.headers.get("x-real-ip"));
}
