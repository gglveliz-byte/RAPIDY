import { createHash, timingSafeEqual } from "node:crypto";
import { createWalletWhatsAppWebhook, recordWhatsAppAccepted } from "./lib/wallet-whatsapp-status";
import { runWalletRemindersOnce, startWalletReminders } from "./lib/wallet-reminders";
import { purgeClosedPartnerApplications } from "./partner-router";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { streamSSE } from "hono/streaming";
import type { HttpBindings } from "@hono/node-server";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";
import * as cookie from "cookie";
import { and, eq, inArray, sql } from "drizzle-orm";
import { appRouter } from "./router";
import { createContext } from "./context";
import { env } from "./lib/env";
import { subscribe } from "./events";
import { requestIdFromHeaders, runWithRequestId, logger } from "./lib/logger";
import { getSseConnectionCount, metrics, renderPrometheus, snapshot } from "./lib/metrics";
import {
  verifyAdminTokenPayload,
  verifyAdminRefreshTokenPayload,
} from "./admin-auth";
import { getDb, closeDb } from "./queries/connection";
import { commerces, orderItems, orders, users, drivers, customers } from "@db/schema";
import { verifyAccessTokenPayload, verifyRefreshTokenPayload } from "./customer-auth";
import {
  verifyDriverTokenPayload,
  verifyDriverRefreshTokenPayload,
} from "./driver-auth";
import {
  verifyMerchantTokenPayload,
  verifyMerchantRefreshTokenPayload,
} from "./merchant-auth";

async function seedAdmin() {
  try {
    const { seedAdminUser } = await import("./login-router");
    await seedAdminUser();
  } catch (error) {
    logger.warn("boot_seed_admin_failed", {
      error: error instanceof Error ? error.name : "unknown",
    });
  }
}

function constantTimeEquals(left: string, right: string): boolean {
  const leftDigest = createHash("sha256").update(left).digest();
  const rightDigest = createHash("sha256").update(right).digest();
  return timingSafeEqual(leftDigest, rightDigest);
}

const app = new Hono<{ Bindings: HttpBindings }>();

seedAdmin();

// ── Cabeceras de seguridad ─────────────────────────────────────
// CSP cerrada: solo los orígenes externos que la app usa de verdad.
// OSM (teselas + Nominatim), Unsplash, Picsum, Supabase y Google Fonts.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: blob: https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://images.unsplash.com https://plus.unsplash.com https://picsum.photos https://fastly.picsum.photos https://upload.wikimedia.org https://unpkg.com https://*.supabase.co",
  "font-src 'self' data: https://fonts.gstatic.com",
  "media-src 'self' blob:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://nominatim.openstreetmap.org",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "frame-src 'none'",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

/** Normaliza puertos por defecto para comparar Host y Origin. */
function normalizeHost(host: string): string {
  return host.toLowerCase().replace(/:(?:80|443)$/, "");
}

/** Host del request, respetando proxies (Vercel/Render) sin confiar en el Origin. */
function requestHost(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = forwarded || req.headers.get("host") || "";
  if (host) return normalizeHost(host);
  try {
    return normalizeHost(new URL(req.url).host);
  } catch {
    return "";
  }
}

/** Extrae el host de un Origin/Referer; null si no es una URL válida. */
function sourceHost(value: string): string | null {
  try {
    return normalizeHost(new URL(value).host);
  } catch {
    return null;
  }
}

/** Interpreta un host como hostname (soporta localhost, IPv4 e IPv6 entre corchetes). */
function hostnameOf(host: string): string {
  try {
    return new URL(`http://${host}`).hostname.replace(/^\[|\]$/g, "").toLowerCase();
  } catch {
    return host.toLowerCase();
  }
}

function isLoopbackHost(host: string): boolean {
  const hostname = hostnameOf(host);
  return (
    hostname === "localhost" ||
    hostname.endsWith(".localhost") ||
    hostname === "127.0.0.1" ||
    hostname === "::1"
  );
}

function configuredOriginHosts(): Set<string> {
  const raw = [process.env.TRUSTED_ORIGINS, process.env.APP_ORIGIN]
    .filter(Boolean)
    .join(",");
  const hosts = new Set<string>();
  for (const entry of raw.split(",")) {
    const value = entry.trim();
    if (!value) continue;
    const host = value.includes("://") ? sourceHost(value) : normalizeHost(value);
    if (host) hosts.add(host);
  }
  return hosts;
}

const trustedOriginHosts = configuredOriginHosts();

function isAllowedMutationSource(source: string, host: string): boolean {
  if (source === "null") return false;
  const originHost = sourceHost(source);
  if (!originHost) return false;
  if (originHost === host) return true;
  if (trustedOriginHosts.has(originHost)) return true;
  // En desarrollo se permite cualquier localhost/loopback, con cualquier puerto.
  if (!env.isProduction && isLoopbackHost(originHost)) return true;
  return false;
}

app.use("*", async (c, next) => {
  c.header("X-Content-Type-Options", "nosniff");
  c.header("X-Frame-Options", "DENY");
  c.header("Referrer-Policy", "strict-origin-when-cross-origin");
  c.header("Content-Security-Policy", CONTENT_SECURITY_POLICY);
  // No fijar HSTS en loopback (evita romper el smoke test http local).
  if (env.isProduction && !isLoopbackHost(requestHost(c.req.raw))) {
    c.header("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  await next();
});

// Correlation id para logs/errores (sin datos del usuario). Las respuestas de
// API no deben quedar en cachés intermedias (contienen datos privados).
app.use("/api/*", async (c, next) => {
  const requestId = requestIdFromHeaders(c.req.raw.headers);
  c.header("X-Request-Id", requestId);
  if (!c.req.path.startsWith("/api/events/")) {
    c.header("Cache-Control", "no-store");
  }
  await runWithRequestId(requestId, () => next());
});

// CSRF: toda mutación de tRPC debe venir del mismo origen (Origin o Referer).
// Los GET/HEAD/OPTIONS (queries y SSE) quedan intactos.
app.use("/api/trpc/*", async (c, next) => {
  const method = c.req.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return next();
  }

  const host = requestHost(c.req.raw);
  const source = c.req.header("origin") || c.req.header("referer");

  if (!source) {
    // Clientes sin navegador (curl/scripts) solo en dev local.
    if (!env.isProduction && isLoopbackHost(host)) return next();
    return c.json({ error: "Origen no permitido" }, 403);
  }

  if (!isAllowedMutationSource(source, host)) {
    return c.json({ error: "Origen no permitido" }, 403);
  }

  return next();
});

// Límite de payload: las imágenes viajan como data URL (máx. ~7.5 MB de
// comprobante y 2 MB por imagen), así que 20 MB deja margen sin aceptar 50 MB.
const configuredBodyLimit = Number(process.env.MAX_BODY_BYTES);
const MAX_BODY_BYTES =
  Number.isFinite(configuredBodyLimit) && configuredBodyLimit > 0
    ? configuredBodyLimit
    : 20 * 1024 * 1024;
app.use(bodyLimit({ maxSize: MAX_BODY_BYTES }));

app.route("/api/webhooks/neuroapi/whatsapp", createWalletWhatsAppWebhook());

// Liveness sin datos sensibles (no consulta DB ni expone versión/entorno).
app.get("/api/health", (c) => {
  c.header("Cache-Control", "no-store");
  return c.json({ status: "ok" });
});

// Readiness: sí consulta la DB y devuelve 503 si está degradada.
app.get("/api/health/ready", async (c) => {
  let dbStatus: "ok" | "error" = "ok";
  let dbLatencyMs = 0;
  try {
    const started = performance.now();
    await getDb().execute(sql`select 1`);
    dbLatencyMs = Math.round(performance.now() - started);
  } catch (error) {
    dbStatus = "error";
    logger.error("health_db_check_failed", {
      error: error instanceof Error ? error.name : "unknown",
    });
  }
  const healthy = dbStatus === "ok";
  c.header("Cache-Control", "no-store");
  return c.json(
    {
      status: healthy ? "ok" : "degraded",
      service: "rapidy-api",
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      checks: {
        db: { status: dbStatus, latencyMs: dbLatencyMs },
        sse: { status: "ok", connections: getSseConnectionCount() },
        metrics: { status: "ok", series: snapshot().series },
      },
    },
    healthy ? 200 : 503,
  );
});

// Métricas Prometheus solo si METRICS_TOKEN está configurado y coincide.
app.get("/api/metrics", (c) => {
  const expected = process.env.METRICS_TOKEN;
  if (!expected) return c.text("Not Found", 404);
  const authorization = c.req.header("authorization") ?? "";
  if (!constantTimeEquals(authorization, `Bearer ${expected}`)) {
    return c.text("Unauthorized", 401);
  }
  c.header("Cache-Control", "no-store");
  c.header("Content-Type", "text/plain; version=0.0.4; charset=utf-8");
  return c.body(renderPrometheus());
});

// Mantenimiento programado para despliegues serverless (Vercel Cron u otro
// scheduler). Requiere CRON_SECRET y Authorization: Bearer <secreto>.
app.all("/api/cron/maintenance", async (c) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16) return c.text("Not Found", 404);
  const authorization = c.req.header("authorization") ?? "";
  if (!constantTimeEquals(authorization, `Bearer ${secret}`)) {
    return c.text("Unauthorized", 401);
  }
  try {
    await purgeClosedPartnerApplications();
    const walletReminders = await runWalletRemindersOnce({ recordAccepted: recordWhatsAppAccepted });
    return c.json({
      ok: true,
      task: "maintenance",
      partnerApplicationsCleanup: true,
      walletReminders,
    });
  } catch (error) {
    logger.error("cron_maintenance_failed", {
      error: error instanceof Error ? error.name : "unknown",
    });
    return c.json({ ok: false }, 500);
  }
});

function setupSSE(c: any, channel: string, stream: any) {
  c.header("Cache-Control", "no-cache, no-transform");
  c.header("Connection", "keep-alive");
  c.header("X-Accel-Buffering", "no");
  const channelKind = channel.split(":")[0] || "other";
  metrics.sse.opened(channel);

  let closed = false;
  const unsubscribe = subscribe(channel, (data: any) => {
    if (closed) return;
    try {
      stream.writeSSE({ data: JSON.stringify(data), event: "update" });
    } catch (err) {
      logger.warn("sse_write_failed", {
        channel: channelKind,
        error: err instanceof Error ? err.name : "unknown",
      });
    }
  });

  // Clean up when the client disconnects (or the stream is aborted by the framework)
  const cleanup = () => {
    if (closed) return;
    closed = true;
    metrics.sse.closed(channel);
    try {
      unsubscribe();
    } catch (err) {
      logger.warn("sse_unsubscribe_failed", {
        channel: channelKind,
        error: err instanceof Error ? err.name : "unknown",
      });
    }
  };

  if (typeof stream.onAbort === "function") {
    stream.onAbort(cleanup);
  }
  const signal = (c.req as any)?.raw?.signal as AbortSignal | undefined;
  if (signal && !signal.aborted) {
    signal.addEventListener("abort", cleanup, { once: true });
  }

  return { cleanup, isClosed: () => closed };
}

type SseIdentity = {
  role: "customer" | "driver" | "merchant" | "admin";
  id: number;
};

async function resolveSseIdentities(c: any): Promise<SseIdentity[]> {
  const cookies = cookie.parse(c.req.header("cookie") || "");
  const identities: SseIdentity[] = [];
  const seen = new Set<string>();
  const db = getDb();
  const add = (role: SseIdentity["role"], id: number | null | undefined) => {
    if (!id) return;
    const key = `${role}:${id}`;
    if (seen.has(key)) return;
    seen.add(key);
    identities.push({ role, id });
  };

  const validAdmin = async (payload: { userId: number; sessionVersion: number } | null) => {
    if (!payload) return null;
    const rows = await db
      .select({ role: users.role, sessionVersion: users.sessionVersion })
      .from(users)
      .where(eq(users.id, payload.userId))
      .limit(1);
    const user = rows[0];
    if (!user || user.role !== "admin") return null;
    if ((user.sessionVersion ?? 0) !== payload.sessionVersion) {
      return null;
    }
    return payload.userId;
  };

  const validMerchant = async (payload: { userId: number; sessionVersion: number } | null) => {
    if (!payload) return null;
    const rows = await db
      .select({ role: users.role, sessionVersion: users.sessionVersion })
      .from(users)
      .where(eq(users.id, payload.userId))
      .limit(1);
    const user = rows[0];
    if (!user || user.role !== "merchant") return null;
    if ((user.sessionVersion ?? 0) !== payload.sessionVersion) {
      return null;
    }
    return payload.userId;
  };

  const validDriver = async (payload: { driverId: number; sessionVersion: number } | null) => {
    if (!payload) return null;
    const rows = await db
      .select({ sessionVersion: drivers.sessionVersion })
      .from(drivers)
      .where(eq(drivers.id, payload.driverId))
      .limit(1);
    const driver = rows[0];
    if (!driver) return null;
    if ((driver.sessionVersion ?? 0) !== payload.sessionVersion) {
      return null;
    }
    return payload.driverId;
  };

  const validCustomer = async (
    payload: { customerId: number; sessionVersion: number } | null,
  ) => {
    if (!payload) return null;
    const rows = await db
      .select({ sessionVersion: customers.sessionVersion, deletedAt: customers.deletedAt })
      .from(customers)
      .where(eq(customers.id, payload.customerId))
      .limit(1);
    const customer = rows[0];
    if (!customer || customer.deletedAt) return null;
    if ((customer.sessionVersion ?? 0) !== payload.sessionVersion) {
      return null;
    }
    return payload.customerId;
  };

  if (cookies.quickgo_admin_token) {
    add("admin", await validAdmin(await verifyAdminTokenPayload(cookies.quickgo_admin_token)));
  }
  if (cookies.quickgo_admin_refresh) {
    add(
      "admin",
      await validAdmin(await verifyAdminRefreshTokenPayload(cookies.quickgo_admin_refresh)),
    );
  }
  if (cookies.quickgo_token) {
    add("customer", await validCustomer(await verifyAccessTokenPayload(cookies.quickgo_token)));
  }
  if (cookies.refresh_token) {
    add("customer", await validCustomer(await verifyRefreshTokenPayload(cookies.refresh_token)));
  }
  if (cookies.quickgo_driver_token) {
    add(
      "driver",
      await validDriver(await verifyDriverTokenPayload(cookies.quickgo_driver_token)),
    );
  }
  if (cookies.quickgo_driver_refresh) {
    add(
      "driver",
      await validDriver(await verifyDriverRefreshTokenPayload(cookies.quickgo_driver_refresh)),
    );
  }
  if (cookies.quickgo_merchant_token) {
    add(
      "merchant",
      await validMerchant(await verifyMerchantTokenPayload(cookies.quickgo_merchant_token)),
    );
  }
  if (cookies.quickgo_merchant_refresh) {
    add(
      "merchant",
      await validMerchant(
        await verifyMerchantRefreshTokenPayload(cookies.quickgo_merchant_refresh),
      ),
    );
  }

  return identities;
}

async function canAccessOrder(identities: SseIdentity[], orderId: number): Promise<boolean> {
  if (identities.length === 0) return false;
  if (identities.some((identity) => identity.role === "admin")) return true;

  const db = getDb();
  const rows = await db
    .select({ customerId: orders.customerId, driverId: orders.driverId })
    .from(orders)
    .where(eq(orders.id, orderId))
    .limit(1);
  const order = rows[0];
  if (!order) return false;

  if (identities.some((identity) => identity.role === "customer" && identity.id === order.customerId)) {
    return true;
  }
  if (identities.some((identity) => identity.role === "driver" && identity.id === order.driverId)) {
    return true;
  }

  const merchantIds = identities
    .filter((identity) => identity.role === "merchant")
    .map((identity) => identity.id);
  if (merchantIds.length === 0) return false;

  const items = await db
    .select({ commerceId: orderItems.commerceId })
    .from(orderItems)
    .where(eq(orderItems.orderId, orderId));
  const commerceIds = [...new Set(items.map((item) => item.commerceId))];
  if (commerceIds.length === 0) return false;

  const owned = await db
    .select({ id: commerces.id })
    .from(commerces)
    .where(
      and(
        inArray(commerces.id, commerceIds),
        inArray(commerces.merchantUserId, merchantIds),
      ),
    )
    .limit(1);
  return owned.length > 0;
}

async function canAccessCommerce(identities: SseIdentity[], commerceId: number): Promise<boolean> {
  if (identities.length === 0) return false;
  if (identities.some((identity) => identity.role === "admin")) return true;

  const merchantIds = identities
    .filter((identity) => identity.role === "merchant")
    .map((identity) => identity.id);
  if (merchantIds.length === 0) return false;

  const db = getDb();
  const owned = await db
    .select({ id: commerces.id })
    .from(commerces)
    .where(
      and(
        eq(commerces.id, commerceId),
        inArray(commerces.merchantUserId, merchantIds),
      ),
    )
    .limit(1);
  return owned.length > 0;
}

// SSE endpoints for real-time updates
app.get("/api/events/orders/:orderId", async (c) => {
  const orderId = Number(c.req.param("orderId"));
  if (!Number.isInteger(orderId) || orderId <= 0) return c.text("Bad Request", 400);
  const identities = await resolveSseIdentities(c);
  if (!(await canAccessOrder(identities, orderId))) return c.text("Unauthorized", 401);

  return streamSSE(c, async (stream) => {
    const { cleanup, isClosed } = setupSSE(c, `order:${orderId}`, stream);

    try {
      while (!isClosed()) {
        await stream.sleep(15000);
        if (isClosed()) break;
        try {
          stream.writeSSE({ data: JSON.stringify({ type: "ping" }), event: "update" });
        } catch (err) {
          logger.warn("sse_ping_failed", {
            error: err instanceof Error ? err.name : "unknown",
          });
          break;
        }
      }
    } finally {
      cleanup();
    }
  });
});

app.get("/api/events/commerce/:commerceId", async (c) => {
  const commerceId = Number(c.req.param("commerceId"));
  if (!Number.isInteger(commerceId) || commerceId <= 0) return c.text("Bad Request", 400);
  const identities = await resolveSseIdentities(c);
  if (!(await canAccessCommerce(identities, commerceId))) return c.text("Unauthorized", 401);

  return streamSSE(c, async (stream) => {
    const { cleanup, isClosed } = setupSSE(c, `commerce:${commerceId}`, stream);

    try {
      while (!isClosed()) {
        await stream.sleep(15000);
        if (isClosed()) break;
        try {
          stream.writeSSE({ data: JSON.stringify({ type: "ping" }), event: "update" });
        } catch (err) {
          logger.warn("sse_ping_failed", {
            error: err instanceof Error ? err.name : "unknown",
          });
          break;
        }
      }
    } finally {
      cleanup();
    }
  });
});

app.get("/api/events/driver/:driverId", async (c) => {
  const driverId = Number(c.req.param("driverId"));
  if (!Number.isInteger(driverId) || driverId <= 0) return c.text("Bad Request", 400);
  const identities = await resolveSseIdentities(c);
  const allowed = identities.some(
    (identity) =>
      identity.role === "admin" || (identity.role === "driver" && identity.id === driverId),
  );
  if (!allowed) return c.text("Unauthorized", 401);

  return streamSSE(c, async (stream) => {
    const { cleanup, isClosed } = setupSSE(c, `driver:${driverId}`, stream);

    try {
      while (!isClosed()) {
        await stream.sleep(15000);
        if (isClosed()) break;
        try {
          stream.writeSSE({ data: JSON.stringify({ type: "ping" }), event: "update" });
        } catch (err) {
          logger.warn("sse_ping_failed", {
            error: err instanceof Error ? err.name : "unknown",
          });
          break;
        }
      }
    } finally {
      cleanup();
    }
  });
});

// SSE endpoint para el panel de administración (protegido por token/refresh cookie)
app.get("/api/events/admin-dashboard", async (c) => {
  const identities = await resolveSseIdentities(c);
  if (!identities.some((identity) => identity.role === "admin")) {
    return c.text("Unauthorized", 401);
  }

  return streamSSE(c, async (stream) => {
    const { cleanup, isClosed } = setupSSE(c, "admin:dashboard", stream);
    try {
      while (!isClosed()) {
        await stream.sleep(30000);
        if (isClosed()) break;
        try {
          stream.writeSSE({ data: JSON.stringify({ type: "ping" }), event: "update" });
        } catch (err) {
          logger.warn("sse_ping_failed", {
            channel: "admin",
            error: err instanceof Error ? err.name : "unknown",
          });
          break;
        }
      }
    } finally {
      cleanup();
    }
  });
});

app.get("/api/events/commerces", async (c) => {
  const identities = await resolveSseIdentities(c);
  if (identities.length === 0) return c.text("Unauthorized", 401);

  return streamSSE(c, async (stream) => {
    const { cleanup, isClosed } = setupSSE(c, "commerces:global", stream);

    try {
      while (!isClosed()) {
        await stream.sleep(15000);
        if (isClosed()) break;
        try {
          stream.writeSSE({ data: JSON.stringify({ type: "ping" }), event: "update" });
        } catch (err) {
          logger.warn("sse_ping_failed", {
            error: err instanceof Error ? err.name : "unknown",
          });
          break;
        }
      }
    } finally {
      cleanup();
    }
  });
});

app.get("/api/events/products", async (c) => {
  const identities = await resolveSseIdentities(c);
  if (identities.length === 0) return c.text("Unauthorized", 401);

  return streamSSE(c, async (stream) => {
    const { cleanup, isClosed } = setupSSE(c, "products:global", stream);

    try {
      while (!isClosed()) {
        await stream.sleep(15000);
        if (isClosed()) break;
        try {
          stream.writeSSE({ data: JSON.stringify({ type: "ping" }), event: "update" });
        } catch (err) {
          logger.warn("sse_ping_failed", {
            error: err instanceof Error ? err.name : "unknown",
          });
          break;
        }
      }
    } finally {
      cleanup();
    }
  });
});

app.all("/api/trpc/*", async (c) => {
  const started = performance.now();
  const procedure = c.req.path.replace(/^\/api\/trpc\/?/, "").split("?")[0] || "unknown";
  try {
    const response = await fetchRequestHandler({
      endpoint: "/api/trpc",
      req: c.req.raw,
      router: appRouter,
      createContext,
    });
    const outcome = response.status < 400 ? "success" : "error";
    metrics.trpc.request(procedure, outcome, performance.now() - started);
    if (outcome === "error") metrics.trpc.error(procedure, String(response.status));
    return response;
  } catch (err) {
    metrics.trpc.request(procedure, "error", performance.now() - started);
    metrics.trpc.error(procedure, "exception");
    logger.error("trpc_handler_error", {
      procedure,
      error: err instanceof Error ? err.name : "unknown",
    });
    throw err;
  }
});

app.all("/api/*", (c) => c.json({ error: "Not Found" }, 404));

export default app;

if (env.isProduction && !process.env.VERCEL) {
  const cleanupPartnerApplications = () => {
    void purgeClosedPartnerApplications().catch((error) => {
      logger.warn("partner_cleanup_failed", {
        error: error instanceof Error ? error.name : "unknown",
      });
    });
  };
  cleanupPartnerApplications();
  const partnerCleanup = setInterval(cleanupPartnerApplications, 60 * 60 * 1000);
  partnerCleanup.unref();
  const stopWalletReminders = startWalletReminders({ recordAccepted: recordWhatsAppAccepted });

  const { serve } = await import("@hono/node-server");
  const { serveStaticFiles } = await import("./lib/vite");
  serveStaticFiles(app);

  const port = parseInt(process.env.PORT || "3000");
  const hostname = process.env.HOST || "0.0.0.0";
  const server = serve({ fetch: app.fetch, port, hostname }, () => {
    console.log(`Server running on http://${hostname}:${port}/`);
  });

  let shuttingDown = false;
  const shutdown = async (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[boot] ${signal} recibido; cerrando servidor y pool`);
    const force = setTimeout(() => process.exit(1), 10_000);
    force.unref();
    server.close();
    clearInterval(partnerCleanup);
    stopWalletReminders();
    await closeDb().catch((error) => {
      logger.error("boot_close_db_failed", {
        error: error instanceof Error ? error.name : "unknown",
      });
    });
    clearTimeout(force);
    process.exit(0);
  };
  process.once("SIGTERM", () => void shutdown("SIGTERM"));
  process.once("SIGINT", () => void shutdown("SIGINT"));
}
