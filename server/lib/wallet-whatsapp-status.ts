import { createHmac, timingSafeEqual } from "node:crypto";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { and, eq, sql } from "drizzle-orm";
import { appSettings } from "@db/schema";
import { waSenderSetting, matchInbound, sessionSecret, readWaSetting, verifiedWaSender, waWebhookProofSetting } from "./wallet-whatsapp-onboarding";
import { getDb } from "../queries/connection";

type Db = ReturnType<typeof getDb>;
const statuses = { sent: 1, failed: 2, delivered: 3, read: 4 } as const;
type Status = keyof typeof statuses;
type Update = { id: string; status: Status; at: Date };
const validId = /^wamid\.[\w+/=.-]{1,480}$/;
const maxBodyBytes = 256 * 1024;
const maxUpdates = 250;

export async function recordWhatsAppAccepted(db: Db, input: { driverId: number; deadline: Date; messageId: string }) {
  if (!validId.test(input.messageId)) return;
  await db.execute(sql`update wallet_debt_notices
    set provider_message_id = ${input.messageId}, provider_accepted_at = now()
    where driver_id = ${input.driverId} and deadline = ${input.deadline.toISOString()}::timestamptz
      and stage = 'whatsapp_overdue' and provider_message_id is null`);
}

async function updateKnownMessage(db: Db, item: Update) {
  const at = item.at.toISOString();
  await db.execute(sql`update wallet_debt_notices
    set provider_status = ${item.status}, provider_status_at = ${at}::timestamptz
    where provider_message_id = ${item.id} and stage = 'whatsapp_overdue'
      and (provider_status is null or provider_status_at is null or (
        provider_status_at <= ${at}::timestamptz and
        case provider_status when 'sent' then 1 when 'failed' then 2 when 'delivered' then 3 when 'read' then 4 else 0 end
          < ${statuses[item.status]}))`);
}

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

async function observeSender(sender: string) {
  if (!process.env.RAPIDY_WALLET_WHATSAPP_PUBLIC_ORIGIN) return;
  const db = getDb();
  if (await readWaSetting(db, waWebhookProofSetting) === sender) return;
  const values = {key:waWebhookProofSetting,value:sender,updatedBy:null,updatedAt:new Date()};
  await db.insert(appSettings).values(values).onConflictDoUpdate({target:appSettings.key,set:values,
    setWhere:eq(appSettings.value,"")});
}
export function createWalletWhatsAppWebhook(write = async (item: Update) => updateKnownMessage(getDb(), item),
    currentSender = async () => (process.env.RAPIDY_WALLET_WHATSAPP_PUBLIC_ORIGIN ? (await verifiedWaSender(getDb()))?.sender : undefined)
      ?? process.env.RAPIDY_WALLET_WHATSAPP_PHONE_NUMBER_ID?.trim(), markSender = observeSender) {
  const webhook = new Hono();
  webhook.post("/", bodyLimit({ maxSize: maxBodyBytes }), async (c) => {
    let binding=c.req.query("binding");
    // Some relays drop query parameters. Still require the unique session signature.
    if (!binding && process.env.RAPIDY_WALLET_WHATSAPP_PUBLIC_ORIGIN) {
      try {binding=JSON.parse(await readWaSetting(getDb(),waSenderSetting)??"{}").nonce;}
      catch {return c.body(null,503);}
    }
    if (binding && !/^[a-f0-9-]{36}$/.test(binding)) return c.body(null,404);
    if (!binding && process.env.RAPIDY_WALLET_WHATSAPP_PUBLIC_ORIGIN) return c.body(null,404);
    let secret = process.env.RAPIDY_WALLET_WHATSAPP_WEBHOOK_SECRET;
    if (!secret || secret.length < 32) return c.body(null, 404);
    const header = c.req.header("x-hub-signature-256");
    if (!header || !/^sha256=[a-f0-9]{64}$/i.test(header)) return c.body(null, 401);
    let raw: Buffer;
    try {
      raw = Buffer.from(await c.req.arrayBuffer());
    } catch {
      return c.body(null, 400);
    }
    if (raw.length > maxBodyBytes) return c.body(null, 413);
    if(binding) secret=sessionSecret(secret,binding);
    const signature = createHmac("sha256", secret).update(raw).digest();
    const provided = Buffer.from(header.slice(7), "hex");
    if (provided.length !== signature.length || !timingSafeEqual(signature, provided)) return c.body(null, 401);
    let sender: string | undefined;

    let payload: Record<string, unknown>;
    try { payload = object(JSON.parse(raw.toString("utf8"))); } catch { return c.body(null, 400); }
    if (!Array.isArray(payload.entry)) return c.body(null, 204);
    try {
      if (binding) {
        const db=getDb();
        const rawState=await readWaSetting(db,waSenderSetting);
        if (!rawState || JSON.parse(rawState).nonce!==binding) return c.body(null,404);
        const active=await verifiedWaSender(db);
        if (active?.nonce===binding) sender=active.sender;
        else {
          const matched=matchInbound(rawState,binding,payload);
          if (!matched) return c.body(null,204);
          await db.transaction(async tx=>{
            const rows=await tx.update(appSettings).set({value:JSON.stringify(matched),updatedAt:new Date()})
              .where(and(eq(appSettings.key,waSenderSetting),eq(appSettings.value,rawState))).returning({key:appSettings.key});
            if(rows.length) await tx.update(appSettings).set({value:matched.sender,updatedAt:new Date()})
              .where(eq(appSettings.key,waWebhookProofSetting));
          });
          return c.body(null,204);
        }
      } else sender=await currentSender();
    } catch {return c.body(null,503);}
    if (!sender || !/^\d+$/.test(sender)) return c.body(null,404);
    const updates: Update[] = [];
    let observed = false;
    for (const entry of payload.entry) {
      const changes = object(entry).changes;
      if (!Array.isArray(changes)) continue;
      for (const change of changes) {
        const value = object(object(change).value);
        if (object(value.metadata).phone_number_id !== sender) continue;
        if (!binding || (Array.isArray(value.messages) && value.messages.length>0)) observed = true;
        if (!Array.isArray(value.statuses)) continue;
        for (const record of value.statuses) {
          const { id, status, timestamp } = object(record);
          if (typeof id !== "string" || !validId.test(id) || typeof status !== "string" ||
              !Object.hasOwn(statuses, status) || typeof timestamp !== "string" || !/^\d{10}$/.test(timestamp)) continue;
          if (updates.length >= maxUpdates) return c.body(null, 413);
          updates.push({ id, status: status as Status, at: new Date(Number(timestamp) * 1000) });
        }
      }
    }
    try { if (observed && binding) {
        const db=getDb();
        await db.transaction(async tx=>{
          const [current]=await tx.select({value:appSettings.value}).from(appSettings).where(eq(appSettings.key,waSenderSetting)).for("update");
          const line=JSON.parse(current?.value??"{}");
          if(line.nonce===binding && line.sender===sender) await tx.update(appSettings)
            .set({value:line.sender,updatedAt:new Date()}).where(and(eq(appSettings.key,waWebhookProofSetting),eq(appSettings.value,"")));
        });
      } else if(observed) await markSender(sender); for (const item of updates) await write(item); }
    catch { console.warn("[wallet] No se pudo registrar el estado de WhatsApp"); return c.body(null, 503); }
    return c.body(null, 204);
  });
  return webhook;
}
