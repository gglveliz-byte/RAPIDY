import { createHmac, timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { sql } from "drizzle-orm";
import { getDb } from "../queries/connection";

type Db = ReturnType<typeof getDb>;
const statuses = { sent: 1, failed: 2, delivered: 3, read: 4 } as const;
type Status = keyof typeof statuses;
type Update = { id: string; status: Status; at: Date };
const validId = /^wamid\.[\w+\/=.-]{1,480}$/;

export async function recordWhatsAppAccepted(db: Db, input: { driverId: number; deadline: Date; messageId: string }) {
  if (!validId.test(input.messageId)) return;
  await db.execute(sql`update wallet_debt_notices
    set provider_message_id = ${input.messageId}, provider_accepted_at = now()
    where driver_id = ${input.driverId} and deadline = ${input.deadline.toISOString()}::timestamptz
      and stage = 'whatsapp_overdue' and provider_message_id is null`);
}

async function updateKnownMessage(db: Db, item: Update) {
  await db.execute(sql`update wallet_debt_notices
    set provider_status = ${item.status}, provider_status_at = ${item.at.toISOString()}::timestamptz
    where provider_message_id = ${item.id} and stage = 'whatsapp_overdue'
      and (provider_status is null or (
        provider_status_at <= ${item.at.toISOString()}::timestamptz and
        case provider_status when 'sent' then 1 when 'failed' then 2 when 'delivered' then 3 when 'read' then 4 else 0 end
          < ${statuses[item.status]}))`);
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export function createWalletWhatsAppWebhook(write = async (item: Update) => updateKnownMessage(getDb(), item)) {
  const webhook = new Hono();
  webhook.post("/", bodyLimit({ maxSize: 256 * 1024 }), async (c) => {
    const secret = process.env.RAPIDY_WALLET_WHATSAPP_WEBHOOK_SECRET;
    const sender = process.env.RAPIDY_WALLET_WHATSAPP_PHONE_NUMBER_ID;
    if (!secret || secret.length < 32 || !sender || !/^\d+$/.test(sender)) return c.body(null, 404);
    const header = c.req.header("x-hub-signature-256");
    if (!header || !/^sha256=[a-f0-9]{64}$/i.test(header)) return c.body(null, 401);
    const raw = Buffer.from(await c.req.arrayBuffer());
    const signature = createHmac("sha256", secret).update(raw).digest();
    if (!timingSafeEqual(signature, Buffer.from(header.slice(7), "hex"))) return c.body(null, 401);
    let payload: Record<string, unknown>;
    try { payload = object(JSON.parse(raw.toString("utf8"))); } catch { return c.body(null, 400); }
    if (!Array.isArray(payload.entry)) return c.body(null, 204);
    const updates: Update[] = [];
    for (const entry of payload.entry) {
      const changes = object(entry).changes;
      if (!Array.isArray(changes)) continue;
      for (const change of changes) {
        const value = object(object(change).value);
        if (object(value.metadata).phone_number_id !== sender || !Array.isArray(value.statuses)) continue;
        for (const record of value.statuses) {
          const { id, status, timestamp } = object(record);
          if (typeof id !== "string" || !validId.test(id) || typeof status !== "string" ||
              !Object.hasOwn(statuses, status) || typeof timestamp !== "string" || !/^\d{10}$/.test(timestamp)) continue;
          if (updates.length >= 250) return c.body(null, 413);
          updates.push({ id, status: status as Status, at: new Date(Number(timestamp) * 1000) });
        }
      }
    }
    try { for (const item of updates) await write(item); }
    catch { console.warn("[wallet] No se pudo registrar el estado de WhatsApp"); return c.body(null, 503); }
    return c.body(null, 204);
  });
  return webhook;
}
