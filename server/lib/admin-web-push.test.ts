import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getAdminPushKeys, isWebPushEndpoint, sendAdminOrderPush } from "./admin-web-push";

afterEach(() => vi.unstubAllEnvs());

describe("Admin Web Push", () => {
  it("accepts canonical HTTPS vendor URLs only", () => {
    expect(isWebPushEndpoint("https://fcm.googleapis.com/fcm/send/token:example")).toBe(true);
    expect(isWebPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/token-example")).toBe(true);
    expect(isWebPushEndpoint("https://web.push.apple.com/token-example")).toBe(true);
    expect(isWebPushEndpoint("https://example.com/fcm/send/token")).toBe(false);
    expect(isWebPushEndpoint("https://fcm.googleapis.com/other/token")).toBe(false);
    expect(isWebPushEndpoint("http://fcm.googleapis.com/fcm/send/token")).toBe(false);
    expect(isWebPushEndpoint("https://user:pass@fcm.googleapis.com/fcm/send/token")).toBe(false);
    expect(isWebPushEndpoint("https://fcm.googleapis.com:443/fcm/send/token")).toBe(false);
    expect(isWebPushEndpoint("https://FCM.googleapis.com/fcm/send/token")).toBe(false);
    expect(isWebPushEndpoint("https://fcm.googleapis.com/fcm/send/token?x=1")).toBe(false);
    expect(isWebPushEndpoint("https://fcm.googleapis.com/fcm/send/token#x")).toBe(false);
    expect(isWebPushEndpoint("https://web.push.apple.com/a/b")).toBe(false);
    expect(isWebPushEndpoint("https://fcm.googleapis.com/fcm/send/" + "a".repeat(2100))).toBe(false);
  });

  it("validates VAPID configuration before exposing or using it", () => {
    const publicKey = Buffer.alloc(65, 1).toString("base64url");
    const privateKey = Buffer.alloc(32, 2).toString("base64url");
    vi.stubEnv("WEB_PUSH_VAPID_PUBLIC_KEY", "");
    vi.stubEnv("WEB_PUSH_VAPID_PRIVATE_KEY", "");
    vi.stubEnv("WEB_PUSH_VAPID_SUBJECT", "");
    expect(getAdminPushKeys()).toBeNull();
    vi.stubEnv("WEB_PUSH_VAPID_PUBLIC_KEY", ` ${publicKey} `);
    vi.stubEnv("WEB_PUSH_VAPID_PRIVATE_KEY", privateKey);
    vi.stubEnv("WEB_PUSH_VAPID_SUBJECT", " mailto:soporte@rapidy.app ");
    expect(getAdminPushKeys()).toEqual({
      publicKey, privateKey, subject: "mailto:soporte@rapidy.app",
    });
    vi.stubEnv("WEB_PUSH_VAPID_PUBLIC_KEY", "short");
    expect(getAdminPushKeys()).toBeNull();
    vi.stubEnv("WEB_PUSH_VAPID_PUBLIC_KEY", publicKey);
    vi.stubEnv("WEB_PUSH_VAPID_SUBJECT", "https://rapidy.app");
    expect(getAdminPushKeys()).toBeNull();
    vi.stubEnv("WEB_PUSH_VAPID_SUBJECT", "mailto:");
    expect(getAdminPushKeys()).toBeNull();
  });

  it("is a safe no-op without valid VAPID configuration", async () => {
    vi.stubEnv("WEB_PUSH_VAPID_PUBLIC_KEY", "");
    await expect(sendAdminOrderPush("new_transfer", 42)).resolves.toBeUndefined();
  });

  it("delivers generic notifications without any open tabs and opens Admin Pedidos", async () => {
    type SwEvent = {
      data?: { json: () => unknown };
      waitUntil?: (promise: Promise<unknown>) => void;
      notification?: { close: () => void };
    };
    const handlers = new Map<string, (event: SwEvent) => void>();
    const showNotification = vi.fn().mockResolvedValue(undefined);
    const openWindow = vi.fn().mockResolvedValue(undefined);
    runInNewContext(readFileSync("public/sw.js", "utf8"), {
      URL,
      self: {
        addEventListener: (name: string, handler: (event: SwEvent) => void) => handlers.set(name, handler),
        location: { origin: "https://rapidy.example" },
        registration: { showNotification },
        clients: { matchAll: async () => [], openWindow },
      },
    });
    const waitUntil = vi.fn();
    handlers.get("push")?.({ data: { json: () => ({
      type: "new_transfer", tag: "rapidy-admin-order-42", customerPhone: "protected",
    }) }, waitUntil });
    expect(showNotification).toHaveBeenCalledWith("RAPIDY · Pedidos", expect.objectContaining({
      body: "Hay una transferencia para revisar en Pedidos.",
      tag: "rapidy-admin-order-42",
    }));
    expect(JSON.stringify(showNotification.mock.calls)).not.toContain("protected");
    handlers.get("notificationclick")?.({ notification: { close: vi.fn() }, waitUntil });
    await waitUntil.mock.lastCall?.[0];
    expect(openWindow).toHaveBeenCalledWith("https://rapidy.example/admin/orders");
  });
});

describe("Admin Web Push authorization", () => {
  it("never provides configuration to unauthenticated clients", async () => {
    const { createRouter } = await import("../middleware");
    const { adminWebPushProcedures } = await import("../admin/web-push-router");
    const router = createRouter(adminWebPushProcedures);
    const caller = router.createCaller({ req: new Request("https://rapidy.example"), resHeaders: new Headers() });
    await expect(caller.webPushConfig()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(caller.webPushSubscribe({
      endpoint: "https://fcm.googleapis.com/fcm/send/token",
      auth: "a".repeat(22), p256dh: "a".repeat(87),
    })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});
