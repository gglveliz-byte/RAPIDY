import { z } from "zod";
import { appSettings } from "@db/schema";
import { eq } from "drizzle-orm";
import type { getDb } from "../queries/connection";

const api = "https://api.neurochat.com.ec/api/v1/neuroapi";
export const waSenderSetting = "wallet_whatsapp_verified_sender";
export const waWebhookProofSetting = "wallet_whatsapp_webhook_sender";
export const waSendingSetting = "wallet_whatsapp_sending_enabled";
export const waSenderId = z.string().regex(/^\d{5,32}$/);
export const waMode = z.enum(["coexistence", "cloud_only", "selectable"]);
export const waKey = (env = process.env) => env.RAPIDY_WALLET_WHATSAPP_API_KEY?.trim() || env.NEUROCHAT_API_KEY?.trim();
export const usesSharedWaKey = (env = process.env) => !env.RAPIDY_WALLET_WHATSAPP_API_KEY?.trim() && !!env.NEUROCHAT_API_KEY?.trim();
export async function checkSharedWhatsAppScope(apiKey: string, send = fetch) {
  if (!usesSharedWaKey()) return;
  // Official read-only, scope-restricted operation. A number is not required to start Embedded Signup.
  const response = await send(api + "/messaging/templates?limit=1", {
    method:"GET", headers:{"x-api-key":apiKey}, redirect:"error", signal:AbortSignal.timeout(8000),
  });
  const result = await response.json().catch(()=>null) as { success?:boolean; code?:string; error?:string | { code?:string } } | null;
  const code = result?.code ?? (typeof result?.error === "string" ? result.error : result?.error?.code);
  if ((response.ok && result?.success === true) || (response.status === 404 && code === "NEUROAPI_PHONE_NOT_FOUND")) return;
  if (response.status === 401 || response.status === 403 || code === "NEUROAPI_SCOPE_DENIED") throw new Error("WA_AUTH");
  throw new Error("WA_PROVIDER");
}
export function onboardingConfig() {
  const apiKey = waKey();
  const secret = process.env.RAPIDY_WALLET_WHATSAPP_WEBHOOK_SECRET;
  const raw = process.env.RAPIDY_WALLET_WHATSAPP_PUBLIC_ORIGIN;
  if (!apiKey || !secret || secret.length < 32 || !raw) return null;
  try {
    const base = new URL(raw);
    if (base.protocol !== "https:" || base.username || base.password || base.port ||
        base.href !== base.origin + "/" || base.hostname === "localhost") return null;
    return { apiKey, secret, origin: base.origin };
  } catch { return null; }
}

export async function waRequest(path: string, apiKey: string, payload?: unknown, send = fetch, sender?: string) {
  const response = await send(api + path, {
    method: payload === undefined ? "GET" : "POST", redirect: "error",
    headers: { "x-api-key": apiKey, ...(sender ? { "x-phone-number-id": sender } : {}), ...(payload === undefined ? {} : { "Content-Type": "application/json" }) },
    body: payload === undefined ? undefined : JSON.stringify(payload), signal: AbortSignal.timeout(8000),
  });
  const result = z.object({ success: z.literal(true), data: z.unknown().optional() })
    .safeParse(await response.json().catch(() => null));
  if (!response.ok || !result.success) {
    if (response.status === 401 || response.status === 403) throw new Error("WA_AUTH");
    throw new Error("WA_PROVIDER");
  }
  return result.data.data;
}

export async function beginWaSignup(config: NonNullable<ReturnType<typeof onboardingConfig>>, mode: z.infer<typeof waMode>, send = fetch) {
  const data = await waRequest("/connect/sessions", config.apiKey, {
    service_type: "whatsapp_cloud_api", connection_mode: mode,
    return_url: config.origin + "/admin/settings?whatsapp=return",
    webhook_url: config.origin + "/api/webhooks/neuroapi/whatsapp",
    webhook_secret: config.secret,
  }, send);
  const { url, session_id } = z.object({ url: z.string().url(), session_id: z.string().min(1).max(128) }).parse(data);
  const target = new URL(url);
  if (!["https://neurochat.com.ec", "https://www.neurochat.com.ec"].includes(target.origin) ||
      target.username || target.password || target.pathname !== "/connect/session" ||
      target.searchParams.get("id") !== session_id || !target.searchParams.get("token")) throw new Error("WA_URL");
  return { url };
}

const waProviderNumber = z.object({ id: z.string().uuid(), phone_number_id: waSenderId,
  display_phone_number: z.string().max(60), waba_id: z.string().regex(/^\d{5,32}$/).nullable().optional() });
export async function waNumbers(apiKey: string, send = fetch) {
  const rows = z.array(waProviderNumber).max(1000).parse(await waRequest("/messaging/numbers", apiKey, undefined, send));
  return rows.map(row => ({ id: row.id, sender: row.phone_number_id, display: row.display_phone_number, waba: row.waba_id ?? null }));
}
export function canCreateForWaba(numbers: Awaited<ReturnType<typeof waNumbers>>, sender: string) {
  const number = numbers.find(row => row.sender === sender);
  return !!number && (numbers.length === 1 || (!!number.waba && numbers.every(row => row.waba === number.waba)));
}

export async function verifyWaSender(apiKey: string, sender: string, send = fetch) {
  const number = (await waNumbers(apiKey, send)).find(row => row.sender === sender);
  if (!number) return null;
  const limits = z.object({ status: z.string().optional(), isBanned: z.boolean().optional(),
    hasPaymentIssue: z.boolean().optional(), canSendMessage: z.string().optional() }).parse(
    await waRequest("/messaging/numbers/" + number.id + "/limits", apiKey, undefined, send));
  if (limits.status !== "CONNECTED" && limits.canSendMessage !== "AVAILABLE") return null;
  if (limits.isBanned || limits.hasPaymentIssue || limits.canSendMessage === "BLOCKED") return null;
  return { sender, display: number.display };
}

export async function readWaSetting(db: ReturnType<typeof getDb>, key: string) {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, key)).limit(1);
  return row?.value ?? null;
}

export async function verifiedWaSender(db: ReturnType<typeof getDb>) {
  const raw = await readWaSetting(db, waSenderSetting);
  if (!raw) return null;
  try { return z.object({ sender: waSenderId, display: z.string().max(60) }).parse(JSON.parse(raw)); }
  catch { return null; }
}
