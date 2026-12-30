import { createHmac } from "node:crypto";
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
  if(typeof code==="number" && Number.isSafeInteger(code)) return "META_"+code;
  if(typeof data.code==="string" && /^[A-Z][A-Z_0-9]{2,60}$/.test(data.code)) return data.code;
  // Restrict free-form error strings to documented namespaces.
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

export async function beginWaSignup(config: NonNullable<ReturnType<typeof onboardingConfig>>, mode: z.infer<typeof waMode>, send = fetch, nonce?: string) {
  const data = await waRequest("/connect/sessions", config.apiKey, {
    service_type: "whatsapp_cloud_api", connection_mode: mode,
    return_url: config.origin + "/admin/whatsapp?whatsapp=return",
    webhook_url: config.origin + "/api/webhooks/neuroapi/whatsapp" + (nonce ? "?binding="+nonce : ""),
    webhook_secret: config.secret,
  }, send);
  const { url, session_id } = z.object({ url: z.string().url(), session_id: z.string().min(1).max(128) }).parse(data);
  const target = new URL(url);
  if (!["https://neurochat.com.ec", "https://www.neurochat.com.ec"].includes(target.origin) ||
      target.username || target.password || target.pathname !== "/connect/session" ||
      target.searchParams.get("id") !== session_id || !target.searchParams.get("token")) throw new Error("WA_URL");
  return { url };
}

export async function readWaSetting(db: ReturnType<typeof getDb>, key: string) {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, key)).limit(1);
  return row?.value ?? null;
}

export async function verifiedWaSender(db: ReturnType<typeof getDb>) {
  const raw = await readWaSetting(db, waSenderSetting);
  if (!raw) return null;
  try { return z.object({ nonce:z.string().uuid(), sender: waSenderId, display: z.string().max(60) }).parse(JSON.parse(raw)); }
  catch { return null; }
}

export function sessionSecret(secret:string,nonce:string) {
  return createHmac("sha256",secret).update("rapidy:coexistence:"+nonce).digest("hex");
}

export function matchInbound(raw:string,nonce:string,payload:Record<string,unknown>,now=Date.now()) {
  const state=z.object({nonce:z.literal(nonce),display:z.string(),expires:z.number()}).safeParse(JSON.parse(raw));
  if (!state.success || state.data.expires<=now || !Array.isArray(payload.entry)) return null;
  for(const entry of payload.entry) {
    const changes=asObject(entry).changes;
    if(!Array.isArray(changes)) continue;
    for(const change of changes) {
      const value=asObject(asObject(change).value);
      const meta=asObject(value.metadata);
      const id=waSenderId.safeParse(meta.phone_number_id);
      if(id.success && Array.isArray(value.messages) && value.messages.length &&
        typeof meta.display_phone_number==="string" && "+"+meta.display_phone_number.replace(/\D/g,"")===state.data.display)
        return {nonce,sender:id.data,display:state.data.display};
    }
  }
  return null;
}

// Explicit admin check only. Never expose other lines, even masked, to the browser.
export async function checkRapidyLine(config: NonNullable<ReturnType<typeof onboardingConfig>>,
    pending: {display:string; nonce:string}, send=fetch) {
  const result=await waRequest("/messaging/numbers",config.apiKey,undefined,send);
  const data=asObject(result);
  const rows=Array.isArray(result)?result:data.numbers??data.items;
  if(!Array.isArray(rows)) return {status:"format"} as const;
  const matches=rows.map(asObject).filter(row=>{
    const phone=row.display_phone_number||row.phone_number;
    return typeof phone==="string" && "+"+phone.replace(/\D/g,"")===pending.display;
  });
  if(matches.length!==1) return {status:matches.length?"ambiguous":"missing"} as const;
  const row=matches[0];
  const id=z.string().uuid().safeParse(row.otp_phone_number_id??row.id);
  const sender=waSenderId.safeParse(row.phone_number_id);
  if(!id.success||!sender.success) return {status:"format"} as const;
  const target=config.origin+"/api/webhooks/neuroapi/whatsapp";
  const url=target+"?binding="+pending.nonce;
  if(row.webhook_url && row.webhook_url!==url && row.webhook_url!==target)
    return {status:"otherWebhook"} as const;
  const limits=asObject(await waRequest("/messaging/numbers/"+id.data+"/limits",config.apiKey,undefined,send));
  if(limits.status!=="CONNECTED"||limits.isBanned===true||limits.canSendMessage==="BLOCKED")
    return {status:"offline"} as const;
  if((limits.connectionMode??row.connection_mode)!=="coexistence"||limits.isOnBizApp===false)
    return {status:"mode"} as const;
  if(row.webhook_url!==url || row.webhook_is_active===false){
    // Only repair an existing callback owned by this installation.
    if(!row.webhook_url) return {status:"noWebhook"} as const;
    await waRequest("/messaging/webhooks/api",config.apiKey,{
      otp_phone_number_id:id.data,url,secret:sessionSecret(config.secret,pending.nonce),is_active:true
    },send,sender.data);
  }
  return {status:"linked",sender:sender.data} as const;
}
