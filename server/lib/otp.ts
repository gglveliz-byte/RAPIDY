import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { TRPCError } from "@trpc/server";
import { env } from "./env";

import { parsePhone } from "@contracts/phone";

export function normalizePhone(raw: string): string {
  const phone = parsePhone(raw);
  if (!phone) throw new TRPCError({
    code: "BAD_REQUEST",
    message: "El número no corresponde al país indicado. Selecciona el país o pega el número completo con +.",
  });
  return phone.number.slice(1);
}

export function maskPhone(phone: string): string {
  if (phone.length <= 4) return "****";
  return `${phone.slice(0, 3)}****${phone.slice(-3)}`;
}

export interface OtpSendResult {
  provider: "neurochat" | "dev";
  otpId: string;
  expiresAt: Date;
  /** Solo se devuelve en fallback de desarrollo. Nunca en producción. */
  devCode?: string;
}

export interface OtpVerifyResult {
  valid: boolean;
  status: string;
  attemptsLeft?: number;
}

/**
 * El proveedor se consulta con timeout y un reintento acotado. El timeout lo
 * valida y acota `env.ts` (NEUROCHAT_TIMEOUT_MS, 2 000–20 000 ms).
 */
const PROVIDER_TIMEOUT_MS = env.neurochatTimeoutMs;
const SEND_ATTEMPTS = 2;
const RETRY_BASE_DELAY_MS = 400;
const MAX_RETRY_DELAY_MS = 2_000;
const RETRYABLE_STATUSES = new Set([502, 503, 504]);

/** OTP_DEV_FALLBACK nunca se aplica en producción, aunque la variable esté en "true". */
if (env.isProduction && env.otpDevFallback) {
  // Fail-fast: mejor no arrancar que emitir OTP locales en producción.
  throw new Error(
    "OTP_DEV_FALLBACK está prohibido en producción. Elimínalo o ponlo en false y configura NEUROCHAT_API_KEY.",
  );
}
const DEV_FALLBACK_ENABLED =
  env.otpDevFallback &&
  !env.isProduction &&
  // Fail-closed: staging o NODE_ENV ausente nunca exponen devCode.
  (process.env.NODE_ENV === "development" || process.env.NODE_ENV === "test");

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isTimeoutError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const name = (error as { name?: unknown }).name;
  return name === "TimeoutError" || name === "AbortError";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasControlChars(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 32 || code === 127) return true;
  }
  return false;
}

/** Código de error del proveedor saneado para logs y clasificación estable. */
function readProviderErrorCode(envelope: Record<string, unknown>): string | undefined {
  const nested = isRecord(envelope.error) ? envelope.error : null;
  const raw = typeof nested?.code === "string"
    ? nested.code
    : typeof envelope.code === "string" ? envelope.code : undefined;
  const code = raw?.trim();
  return code && /^[A-Za-z0-9_.-]{1,64}$/.test(code) ? code : undefined;
}

/** Logs sin teléfono, OTP ni payload: solo el resultado técnico del proveedor. */
function logProviderFailure(
  operation: string,
  status: number | null,
  providerCode: string | null,
  attempt: number,
): void {
  const statusLabel = status ? `HTTP ${status}` : "sin respuesta";
  const codeLabel = providerCode ? ` código ${providerCode}` : "";
  console.warn(`[OTP] fallo de NeuroChat en ${operation} (${statusLabel}${codeLabel}, intento ${attempt})`);
}

function retryDelayMs(res: Response, attempt: number): number {
  const retryAfter = res.headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds > 0) {
      return Math.min(seconds * 1_000, MAX_RETRY_DELAY_MS);
    }
    const date = Date.parse(retryAfter);
    if (!Number.isNaN(date)) {
      return Math.min(Math.max(0, date - Date.now()), MAX_RETRY_DELAY_MS);
    }
  }
  return Math.min(RETRY_BASE_DELAY_MS * attempt, MAX_RETRY_DELAY_MS);
}

function isRetryableStatus(status: number): boolean {
  return RETRYABLE_STATUSES.has(status);
}

/** Acepta ISO 8601 o epoch en segundos/milisegundos; devuelve null si es inválido. */
function parseProviderExpiry(value: unknown): Date | null {
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value < 1e12 ? value * 1_000 : value);
  }
  if (typeof value === "string" && value.trim()) {
    const trimmed = value.trim();
    if (/^\d{10,13}$/.test(trimmed)) {
      const numeric = Number(trimmed);
      return new Date(numeric < 1e12 ? numeric * 1_000 : numeric);
    }
    return new Date(trimmed);
  }
  return null;
}

/** Errores claros y estables para el cliente; nunca se reenvía el mensaje crudo del proveedor. */
function providerError(status: number, providerCode: string | undefined): never {
  const normalized = (providerCode || "").toUpperCase();
  if (status === 429 || normalized === "RATE_LIMIT_OTP_SEND") {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Demasiados intentos. Espera un minuto antes de pedir otro código.",
    });
  }
  if (normalized === "QUOTA_EXCEEDED" || normalized === "SUBSCRIPTION_REQUIRED") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "El servicio de códigos no está disponible en este momento. Contacta a soporte.",
    });
  }
  if (
    normalized === "NO_PHONE_NUMBER" ||
    normalized === "SENDER_NOT_FOUND" ||
    normalized === "TEMPLATES_NOT_APPROVED"
  ) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message: "No pudimos enviar el código por WhatsApp. Intenta más tarde.",
    });
  }
  if (status === 401 || status === 403) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "El servicio de códigos no está disponible en este momento. Contacta a soporte.",
    });
  }
  if (status >= 500) {
    throw new TRPCError({
      code: "SERVICE_UNAVAILABLE",
      message: "El servicio de WhatsApp no está disponible. Intenta de nuevo en unos segundos.",
    });
  }
  throw new TRPCError({
    code: "BAD_GATEWAY",
    message: "El proveedor de WhatsApp no respondió correctamente. Intenta de nuevo.",
  });
}

interface NeurochatRequestOptions {
  /** Total de intentos, incluido el primero. Por defecto 1 (sin reintento). */
  attempts?: number;
}

async function neurochatRequest(
  path: string,
  body?: Record<string, unknown>,
  options: NeurochatRequestOptions = {},
) {
  const attempts = Math.max(1, options.attempts ?? 1);
  const url = `${env.neurochatBaseUrl.replace(/\/$/, "")}${path}`;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const res = await fetch(url, {
        method: body ? "POST" : "GET",
        headers: {
          "Content-Type": "application/json",
          "x-api-key": env.neurochatApiKey,
        },
        body: body ? JSON.stringify(body) : undefined,
        redirect: "error",
        signal: AbortSignal.timeout(PROVIDER_TIMEOUT_MS),
      });

      const json: unknown = await res.json().catch(() => null);
      const envelope = isRecord(json) ? json : null;
      const providerCode = envelope ? readProviderErrorCode(envelope) : undefined;

      if (!res.ok || !envelope || envelope.success !== true) {
        if (attempt < attempts && isRetryableStatus(res.status)) {
          logProviderFailure(path, res.status, providerCode ?? null, attempt);
          await sleep(retryDelayMs(res, attempt));
          continue;
        }
        logProviderFailure(path, res.status, providerCode ?? null, attempt);
        providerError(res.status, providerCode);
      }
      return envelope.data;
    } catch (error) {
      if (error instanceof TRPCError) throw error;

      if (isTimeoutError(error)) {
        logProviderFailure(path, null, "TIMEOUT", attempt);
        throw new TRPCError({
          code: "GATEWAY_TIMEOUT",
          message:
            "El servicio de WhatsApp tardó demasiado en responder. Intenta de nuevo en unos segundos.",
        });
      }

      logProviderFailure(path, null, "NETWORK_ERROR", attempt);
      if (attempt < attempts) {
        await sleep(RETRY_BASE_DELAY_MS * attempt);
        continue;
      }
      throw new TRPCError({
        code: "SERVICE_UNAVAILABLE",
        message: "No pudimos contactar al servicio de WhatsApp. Intenta de nuevo en unos segundos.",
      });
    }
  }

  throw new TRPCError({
    code: "SERVICE_UNAVAILABLE",
    message: "No pudimos contactar al servicio de WhatsApp. Intenta de nuevo en unos segundos.",
  });
}

export async function sendOtp(phone: string): Promise<OtpSendResult> {
  if (!env.neurochatApiKey) {
    if (env.isProduction || !DEV_FALLBACK_ENABLED) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: env.isProduction
          ? "La verificación por WhatsApp no está configurada. Contacta a soporte."
          : "La verificación por WhatsApp no está configurada.",
      });
    }
    const code = String(crypto.randomInt(10 ** (env.otpLength - 1), 10 ** env.otpLength));
    const expiresAt = new Date(Date.now() + env.otpExpiryMinutes * 60_000);
    // Sin teléfono ni código: el devCode viaja solo en la respuesta de desarrollo.
    console.info(`[OTP][DEV] código de desarrollo generado (expira ${expiresAt.toISOString()})`);
    return {
      provider: "dev",
      otpId: `local:${crypto.randomUUID()}`,
      expiresAt,
      devCode: code,
    };
  }

  const data = await neurochatRequest(
    "/otp/send",
    {
      to: phone,
      length: env.otpLength,
      expiry: env.otpExpiryMinutes,
      ...(env.neurochatOtpFrom ? { from: env.neurochatOtpFrom } : {}),
    },
    { attempts: SEND_ATTEMPTS },
  );

  const rawOtpId = isRecord(data) ? data.otp_id : undefined;
  const otpId = typeof rawOtpId === "string" ? rawOtpId.trim() : "";
  if (!otpId || otpId.length > 120 || hasControlChars(otpId)) {
    console.warn("[OTP] NeuroChat devolvió una respuesta con otp_id inválido");
    throw new TRPCError({
      code: "BAD_GATEWAY",
      message: "El proveedor de WhatsApp devolvió una respuesta inválida. Intenta de nuevo.",
    });
  }

  const parsedExpiry = parseProviderExpiry(isRecord(data) ? data.expires_at : undefined);
  const localMaxExpiry = new Date(Date.now() + env.otpExpiryMinutes * 60_000);
  const expiresAt =
    parsedExpiry && !Number.isNaN(parsedExpiry.getTime())
      ? // Nunca extender la vigencia local, aunque el proveedor devuelva más tiempo.
        new Date(Math.min(parsedExpiry.getTime(), localMaxExpiry.getTime()))
      : localMaxExpiry;

  return {
    provider: "neurochat",
    otpId,
    expiresAt,
  };
}

function invalidVerificationResponse(): TRPCError {
  console.warn("[OTP] NeuroChat devolvió una respuesta de verificación inválida");
  return new TRPCError({
    code: "BAD_GATEWAY",
    message: "El proveedor de WhatsApp devolvió una respuesta inválida. Intenta de nuevo.",
  });
}

export async function verifyOtpWithProvider(otpId: string, code: string): Promise<OtpVerifyResult> {
  // Sin reintento: cada verificación puede consumir un intento en el proveedor.
  const data = await neurochatRequest("/otp/verify", { otp_id: otpId, code });
  if (!isRecord(data) || typeof data.valid !== "boolean") throw invalidVerificationResponse();
  let status = "pending";
  if (data.status !== undefined) {
    if (typeof data.status !== "string" || data.status.length > 32) throw invalidVerificationResponse();
    status = data.status.trim() || "pending";
  }
  const attemptsLeft =
    typeof data.attempts_left === "number" &&
    Number.isInteger(data.attempts_left) && data.attempts_left >= 0 && data.attempts_left <= 100
      ? data.attempts_left
      : undefined;
  return { valid: data.valid, status, attemptsLeft };
}

export async function hashOtpCode(code: string): Promise<string> {
  return bcrypt.hash(code, 10);
}

export async function compareOtpCode(code: string, hash: string | null): Promise<boolean> {
  if (!hash) return false;
  try {
    return await bcrypt.compare(code, hash);
  } catch {
    return false;
  }
}

export function isDevOtpId(otpId: string): boolean {
  return otpId.startsWith("local:");
}