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
afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });
it("authenticates raw bytes before parsing and refuses requests when unconfigured", async () => {
  expect((await request("not JSON", "sha256=" + "0".repeat(64))).status).toBe(401);
  expect((await request("not JSON")).status).toBe(400);
  for (const sig of ["sha256=00", "sha256=" + "z".repeat(64), "sha1=" + "0".repeat(64), ""]) {
    expect((await request(data("123", message), sig)).status).toBe(401);
  }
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
it("accepts valid non-object JSON and duplicate status deliveries idempotently", async () => {
  expect((await request("null")).status).toBe(204);
  expect((await request("[]")).status).toBe(204);
  expect((await request(data("123", message, message))).status).toBe(204);
  expect(write).toHaveBeenCalledTimes(2);
  expect(write).toHaveBeenNthCalledWith(1, { id: "wamid.TEST", status: "delivered", at: new Date(1797455000000) });
  expect(write).toHaveBeenNthCalledWith(2, { id: "wamid.TEST", status: "delivered", at: new Date(1797455000000) });
});
it("returns 503 when persistence fails so the provider can retry", async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  write.mockRejectedValueOnce(new Error("database unavailable"));
  expect((await request(data("123", message))).status).toBe(503);
  expect((await request(data("123", message))).status).toBe(204);
});
it("rejects oversized deliveries and oversized update batches without writing", async () => {
  expect((await request(" ".repeat(270_000))).status).toBe(413);
  const records = Array.from({ length: 251 }, (_, index) => ({ ...message, timestamp: String(1797455000 + index) }));
  expect((await request(data("123", ...records))).status).toBe(413);
  expect(write).not.toHaveBeenCalled();
});
