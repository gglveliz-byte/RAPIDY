import { eq } from "drizzle-orm";
import { z } from "zod";
import { appSettings } from "@db/schema";
import type { getDb } from "../queries/connection";

const base = "https://api.neurochat.com.ec/api/v1/neuroapi/messaging";
const e164 = /^\+[1-9]\d{7,14}$/;
export const walletWhatsAppSetting = "wallet_whatsapp_overdue_template";
export const walletWhatsAppSelection = z.object({
  name: z.string().max(512).regex(/^[a-z][a-z0-9_]*$/),
  language: z.string().regex(/^[a-z]{2,3}(?:_[A-Z]{2})?$/),
});
type Selection = z.infer<typeof walletWhatsAppSelection>;

export function walletWhatsAppConnection(env = process.env) {
  const apiKey = env.RAPIDY_WALLET_WHATSAPP_API_KEY?.trim();
  const sender = env.RAPIDY_WALLET_WHATSAPP_PHONE_NUMBER_ID?.trim();
  return apiKey && sender && /^\d+$/.test(sender) ? { apiKey, sender } : null;
}

export function walletWhatsAppOptions(env = process.env) {
  if (env.RAPIDY_WALLET_WHATSAPP_ENABLED !== "true") return null;
  const connection = walletWhatsAppConnection(env);
  if (!connection) throw new Error("Invalid WhatsApp reminder config");
  const recipients = new Map<number, string>();
  const phones = new Set<string>();
  const records = (env.RAPIDY_WALLET_WHATSAPP_OPT_INS ?? "").split(",").map(value => value.trim()).filter(Boolean);
  for (const record of records) {
    const [id, phone, extra] = record.split(":");
    if (extra !== undefined || !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)) ||
        !e164.test(phone ?? "") || recipients.has(Number(id)) || phones.has(phone)) {
      throw new Error("Invalid WhatsApp opt-ins");
    }
    recipients.set(Number(id), phone);
    phones.add(phone);
  }
  return { ...connection, recipients };
}

type Connection = NonNullable<ReturnType<typeof walletWhatsAppConnection>>;
export type WalletWhatsAppOptions = NonNullable<ReturnType<typeof walletWhatsAppOptions>>;

export async function readWalletWhatsAppSelection(db: ReturnType<typeof getDb>) {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings)
    .where(eq(appSettings.key, walletWhatsAppSetting)).limit(1);
  if (!row?.value) return null;
  try {
    const result = walletWhatsAppSelection.extend({ sender: z.string().regex(/^\d+$/) }).safeParse(JSON.parse(row.value));
    return result.success ? result.data : null;
  } catch { return null; }
}

const providerTemplate = walletWhatsAppSelection.extend({
  status: z.literal("APPROVED"),
  category: z.literal("UTILITY"),
  components: z.array(z.object({ type: z.string().max(32), text: z.string().max(4096) })).max(20),
});
const listResponse = z.object({ success: z.literal(true),
  data: z.object({ templates: z.array(z.unknown()).max(500) }),
});

export async function listWalletWhatsAppTemplates(options: Connection, send = fetch) {
  const url = new URL(base + "/templates");
  url.search = new URLSearchParams({ category: "UTILITY", status: "APPROVED", limit: "100",
    from_phone_number_id: options.sender }).toString();
  const response = await send(url.href, {
    method: "GET", headers: { "x-api-key": options.apiKey },
    redirect: "error", signal: AbortSignal.timeout(8000),
  });
  const body = listResponse.safeParse(await response.json().catch(() => null));
  if (!response.ok || !body.success) throw new Error("WhatsApp catalog unavailable");
  return body.data.data.templates.flatMap(raw => {
    const result = providerTemplate.safeParse(raw);
    if (!result.success) return [];
    const { name, language, status, category, components } = result.data;
    // Only fixed body text and optional text footer. Exclude any unknown, media,
    // button, header or parameterized template rather than guessing components.
    if (components.filter(c => c.type === "BODY").length !== 1 ||
        components.filter(c => c.type === "FOOTER").length > 1 ||
        components.some(c => !["BODY", "FOOTER"].includes(c.type) || !c.text.trim() || /\{\{|\}\}/.test(c.text))) return [];
    return [{ name, language, status, category }];
  });
}

const accepted = z.object({ success: z.literal(true), data: z.object({
  message_id: z.string().regex(/^wamid\.[\w+/=.-]{1,480}$/),
}) });

export async function sendWalletWhatsApp(options: Connection & Selection, phone: string, send = fetch): Promise<string | null> {
  if (!e164.test(phone) || !/^\d+$/.test(options.sender) || !options.apiKey.trim() ||
      !walletWhatsAppSelection.safeParse({ name: options.name, language: options.language }).success) return null;
  const response = await send(base + "/send", {
    method: "POST", redirect: "error", signal: AbortSignal.timeout(8000),
    headers: { "x-api-key": options.apiKey.trim(), "Content-Type": "application/json" },
    body: JSON.stringify({ from_phone_number_id: options.sender, to: phone.slice(1), type: "template",
      template: { name: options.name, language: { code: options.language } } }),
  });
  const body = accepted.safeParse(await response.json().catch(() => null));
  return response.ok && body.success ? body.data.data.message_id : null;
}
