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
const knownShapeKeys = ["success","data","numbers","items","code","error","id","otp_phone_number_id",
  "phone_number_id","phone_number","display_phone_number","waba_id","status","connectionMode","canSendMessage",
  "hasPaymentIssue","isBanned","templates","message_id"];
function asObject(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}
function shape(value: unknown, depth = 0): string {
  if (depth > 2) return "anidado";
  if (value === null) return "null";
  if (Array.isArray(value)) return value.length ? "array(" + shape(value[0],depth+1) + ")" : "array(vacio)";
  if (typeof value !== "object") return typeof value;
  const keys = Object.keys(value);
  const safe = keys.filter(key => knownShapeKeys.includes(key)).sort();
  return "obj(" + safe.join(",") + (safe.length < keys.length ? ",otros" : "") + ")";
}
function providerCode(body: unknown): string | undefined {
  const data = asObject(body);
  const code = data.code ?? asObject(data.error).code ?? data.error;
  // Only provider-declared error namespaces, never error free text or arbitrary tokens.
  return typeof code === "string" && /^(?:NEUROAPI_|OTP_API_KEY_|META_)[A-Z0-9_]{1,64}$/.test(code) ? code : undefined;
}
type WaStage = "scope" | "numbers" | "limits" | "signup" | "templates";
export class WaProviderError extends Error {
  readonly stage: WaStage;
  readonly status: number;
  readonly reason: "http"|"json"|"schema"|"network";
  readonly code?: string;
  readonly responseShape?: string;
  constructor(stage: WaStage, status: number, reason: WaProviderError["reason"], code?: string, responseShape?: string) {
    super("WA_PROVIDER");
    this.stage = stage; this.status = status; this.reason = reason; this.code = code; this.responseShape = responseShape;
  }
  get diagnostic() {
    return "[" + this.stage + " " + (this.status ? "HTTP " + this.status : "red") + " " + this.reason +
      (this.code ? " " + this.code : "") + (this.responseShape ? " " + this.responseShape : "") + "]";
  }
  get unauthorized() { return this.status === 401 || this.status === 403 || this.code === "NEUROAPI_SCOPE_DENIED"; }
}
function stageForPath(path: string): WaStage {
  if (path.startsWith("/connect/")) return "signup";
  if (path.includes("/limits")) return "limits";
  if (path.startsWith("/messaging/numbers")) return "numbers";
  return "templates";
}
async function requestBody(path: string, stage: WaStage, init: RequestInit, send: typeof fetch) {
  let response: Response;
  try { response = await send(api + path,init); }
  catch { throw new WaProviderError(stage,0,"network"); }
  let body: unknown;
  try { body = await response.json(); }
  catch { throw new WaProviderError(stage,response.status,response.ok ? "json" : "http"); }
  return { response, body, code:providerCode(body) };
}
export async function checkSharedWhatsAppScope(apiKey: string, send = fetch) {
  if (!usesSharedWaKey()) return;
  const {response,body,code} = await requestBody("/messaging/templates?limit=1","scope",{
    method:"GET", headers:{"x-api-key":apiKey}, redirect:"error", signal:AbortSignal.timeout(8000),
  },send);
  if ((response.ok && asObject(body).success === true) || ([400,404].includes(response.status) && code === "NEUROAPI_PHONE_NOT_FOUND")) return;
  throw new WaProviderError("scope",response.status,response.ok ? "schema" : "http",code,shape(body));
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
  const stage = stageForPath(path);
  const {response,body,code} = await requestBody(path,stage,{
    method: payload === undefined ? "GET" : "POST", redirect: "error",
    headers: { "x-api-key": apiKey, ...(sender ? { "x-phone-number-id": sender } : {}), ...(payload === undefined ? {} : { "Content-Type": "application/json" }) },
    body: payload === undefined ? undefined : JSON.stringify(payload), signal: AbortSignal.timeout(8000),
  },send);
  const result = z.object({success:z.literal(true),data:z.unknown().optional()}).safeParse(body);
  if (!response.ok || !result.success) throw new WaProviderError(stage,response.status,response.ok ? "schema" : "http",
    code,shape(body));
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

const waProviderNumber = z.object({
  id: z.string().uuid().optional(), otp_phone_number_id: z.string().uuid().optional(), phone_number_id: waSenderId,
  display_phone_number: z.string().max(60).nullable().optional(), phone_number: z.string().max(60).nullable().optional(),
  waba_id: z.string().regex(/^\d{5,32}$/).nullable().optional(),
}).refine(row=>Boolean(row.id || row.otp_phone_number_id) && Boolean(row.display_phone_number || row.phone_number) &&
  (!row.id || !row.otp_phone_number_id || row.id === row.otp_phone_number_id));
export function parseWaNumbers(data: unknown) {
  const object = asObject(data);
  const raw = Array.isArray(data) ? data : object.numbers ?? object.items;
  // Do not drop malformed rows: the WABA gate must see every returned identity.
  const parsed = z.array(waProviderNumber).max(1000).safeParse(raw);
  if (!parsed.success) throw new WaProviderError("numbers",200,"schema",undefined,shape(raw ?? data));
  return parsed.data.map(row=>({id:(row.id ?? row.otp_phone_number_id)!,sender:row.phone_number_id,
    display:(row.display_phone_number || row.phone_number)!,waba:row.waba_id ?? null}));
}
export async function waNumbers(apiKey: string, send = fetch) {
  return parseWaNumbers(await waRequest("/messaging/numbers", apiKey, undefined, send));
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
