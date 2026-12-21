import type { CookieOptions } from "hono/utils/cookie";

function isLoopbackHostname(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname === "127.0.0.1" ||
    hostname === "::1"
  );
}

function hostnameOf(host: string): string {
  const trimmed = host.trim();
  if (!trimmed) return "";
  try {
    // Soporta "localhost:3000", "127.0.0.1:3000" y "[::1]:3000".
    return new URL(`http://${trimmed}`).hostname.replace(/^\[|\]$/g, "").toLowerCase();
  } catch {
    return trimmed.toLowerCase();
  }
}

/**
 * Solo se considera loopback si TODAS las cabeceras de host son loopback.
 * Evita que un `X-Forwarded-Host: localhost` inyectado desactive `Secure`
 * cuando la petición real entra por un dominio público.
 */
function isLocalhost(headers: Headers): boolean {
  const candidates = [
    ...(headers.get("x-forwarded-host") ?? "").split(","),
    headers.get("host") ?? "",
  ]
    .map((value) => value.trim())
    .filter(Boolean);
  if (candidates.length === 0) return false;
  return candidates.every((candidate) => isLoopbackHostname(hostnameOf(candidate)));
}

function isHttps(headers: Headers): boolean {
  const proto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  if (proto) return proto === "https";
  const forwarded = headers.get("forwarded")?.toLowerCase() ?? "";
  return /(?:^|[;,]\s*)proto=https(?:[;,]|$)/.test(forwarded);
}

export function getSessionCookieOptions(headers: Headers): CookieOptions {
  const localhost = isLocalhost(headers);
  const production = process.env.NODE_ENV === "production";

  return {
    httpOnly: true,
    path: "/",
    // La app es same-origin (incluida la WebView de Capacitor que carga el
    // dominio remoto), así que Lax basta y reduce la superficie CSRF.
    sameSite: "Lax",
    // En producción fallar cerrado si el proxy no informa HTTPS; en dev se
    // permite HTTP local/LAN y HTTPS por túnel.
    secure: production ? !localhost : isHttps(headers),
  };
}

export function serializeSessionCookie(
  name: string,
  value: string,
  opts: Record<string, string | number | boolean | Date | undefined>,
): string {
  let str = `${encodeURIComponent(name)}=${encodeURIComponent(value)}`;
  if (opts.maxAge !== undefined) str += `; Max-Age=${opts.maxAge}`;
  if (opts.path) str += `; Path=${opts.path}`;
  if (opts.httpOnly) str += "; HttpOnly";
  if (opts.secure) str += "; Secure";
  if (opts.sameSite) str += `; SameSite=${opts.sameSite}`;
  if (opts.expires) str += `; Expires=${(opts.expires as Date).toUTCString()}`;
  return str;
}
