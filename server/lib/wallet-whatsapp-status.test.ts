import { createHmac } from "node:crypto";
import { Hono } from "hono";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createWalletWhatsAppWebhook } from "./wallet-whatsapp-status";
const key = "QA credential for webhook signature!";
const path = "/api/webhooks/neuroapi/whatsapp";
const write = vi.fn(async () => {});
const app = new Hono().route(path, createWalletWhatsAppWebhook(write));
const data = (sender = "123", ...records: unknown[]) => JSON.stringify({ entry: [{ changes: [{ value: { metadata: { phone_number_id: sender }, statuses: records } }] }] });
const message = { id: "wamid.TEST", status: "delivered", timestamp: "1797455000" };
const request = (body: string, sig = "sha256=" + createHmac("sha256", key).update(body).digest("hex")) =>
  app.request(path, { method: "POST", body, headers: { "x-hub-signature-256": sig, "content-type": "application/json" } });
beforeEach(() => {
  vi.stubEnv("RAPIDY_WALLET_WHATSAPP_WEBHOOK_SECRET", key);
  vi.stubEnv("RAPIDY_WALLET_WHATSAPP_PHONE_NUMBER_ID", "123");
  write.mockClear();
});
afterEach(() => vi.unstubAllEnvs());
it("authenticates raw bytes before parsing and refuses requests when unconfigured", async () => {
  expect((await request("not JSON", "sha256=" + "0".repeat(64))).status).toBe(401);
  expect((await request("not JSON")).status).toBe(400);
  vi.stubEnv("RAPIDY_WALLET_WHATSAPP_WEBHOOK_SECRET", "");
  expect((await request(data("123", message))).status).toBe(404);
  expect(write).not.toHaveBeenCalled();
});
it("ignores other numbers and non-status/unrecognized payloads", async () => {
  expect((await request(data("456", message))).status).toBe(204);
  expect((await request(data("123", { ...message, status: "unknown" }))).status).toBe(204);
  expect((await request(data("123", message))).status).toBe(204);
  expect(write).toHaveBeenCalledExactlyOnceWith({ id: "wamid.TEST", status: "delivered", at: new Date(1797455000000) });
});
it("rejects oversized deliveries without writing", async () => {
  expect((await request(" ".repeat(270_000))).status).toBe(413);
  expect(write).not.toHaveBeenCalled();
});
