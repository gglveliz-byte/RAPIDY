import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it, vi } from "vitest";
import { isWebPushEndpoint } from "./admin-web-push";

describe("Admin Web Push", () => {
  it("accepts canonical HTTPS vendor URLs only", () => {
    expect(isWebPushEndpoint("https://fcm.googleapis.com/fcm/send/token:example")).toBe(true);
    expect(isWebPushEndpoint("https://updates.push.services.mozilla.com/wpush/v2/token-example")).toBe(true);
    expect(isWebPushEndpoint("https://web.push.apple.com/token-example")).toBe(true);
    expect(isWebPushEndpoint("https://example.com/fcm/send/token")).toBe(false);
    expect(isWebPushEndpoint("https://fcm.googleapis.com/other/token")).toBe(false);
  });

  it("delivers generic notifications without any open tabs and opens Admin Pedidos", async () => {
    const handlers = new Map<string, (event: any) => void>();
    const showNotification = vi.fn().mockResolvedValue(undefined);
    const openWindow = vi.fn().mockResolvedValue(undefined);
    runInNewContext(readFileSync("public/sw.js", "utf8"), {
      URL,
      self: {
        addEventListener: (name: string, handler: (event: any) => void) => handlers.set(name, handler),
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
