import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Hono } from "hono";
import type { HttpBindings } from "@hono/node-server";

vi.mock("./login-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./login-router")>();
  return { ...actual, seedAdminUser: vi.fn().mockResolvedValue(undefined) };
});

let app: Hono<{ Bindings: HttpBindings }>;

beforeAll(async () => {
  app = (await import("./boot")).default;
}, 60_000);

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("HTTP production surface", () => {
  it("serves liveness with hardened headers and no inline-script CSP allowance", async () => {
    const res = await app.request("http://localhost/api/health");
    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ status: "ok" });
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-frame-options")).toBe("DENY");
    const csp = res.headers.get("content-security-policy") ?? "";
    const scriptSrc = csp.split(";").map((directive) => directive.trim()).find((directive) => directive.startsWith("script-src"));
    expect(scriptSrc).toBe("script-src 'self'");
  });

  it("protects /api/metrics with METRICS_TOKEN in constant time shape", async () => {
    vi.stubEnv("METRICS_TOKEN", "");
    expect((await app.request("http://localhost/api/metrics")).status).toBe(404);

    vi.stubEnv("METRICS_TOKEN", "test-metrics-token-123456");
    expect((await app.request("http://localhost/api/metrics")).status).toBe(401);
    expect((await app.request("http://localhost/api/metrics", {
      headers: { authorization: "Bearer wrong-token" },
    })).status).toBe(401);

    const ok = await app.request("http://localhost/api/metrics", {
      headers: { authorization: "Bearer test-metrics-token-123456" },
    });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toContain("text/plain");
    expect(await ok.text()).toContain("rapidy_");
  });

  it("returns 404 for unknown API routes instead of SPA HTML", async () => {
    const res = await app.request("http://localhost/api/does-not-exist");
    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toEqual({ error: "Not Found" });
  });

  it("guards /api/cron/maintenance with a minimum-length CRON_SECRET", async () => {
    vi.stubEnv("CRON_SECRET", "short");
    expect((await app.request("http://localhost/api/cron/maintenance")).status).toBe(404);
    vi.stubEnv("CRON_SECRET", "0123456789abcdef0123456789abcdef");
    expect((await app.request("http://localhost/api/cron/maintenance")).status).toBe(401);
    expect((await app.request("http://localhost/api/cron/maintenance", {
      headers: { authorization: "Bearer wrong-secret" },
    })).status).toBe(401);
  });
});
