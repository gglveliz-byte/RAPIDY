import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { env } from "./env";

function deriveKey(secret: string): Buffer {
  return Buffer.from(hkdfSync("sha256", secret, "rapidy", "legal-requests-v1", 32));
}

function key(): Buffer {
  const secret = env.legalDataKey || env.appSecret;
  if (secret.length < 32) throw new Error("Falta APP_SECRET o RAPIDY_LEGAL_DATA_KEY para cifrar datos legales");
  return deriveKey(secret);
}

function legacyKey(): Buffer | null {
  if (!env.legalDataKey || env.appSecret.length < 32 || env.legalDataKey === env.appSecret) return null;
  return deriveKey(env.appSecret);
}

function decryptWith(secret: Buffer, iv: Buffer, tag: Buffer, body: Buffer, scope: string): string {
  const decipher = createDecipheriv("aes-256-gcm", secret, iv);
  decipher.setAAD(Buffer.from(scope));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
}

export function sealLegalField(value: string, scope: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(scope));
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((part) => part.toString("base64url")).join(".");
}

export function unsealLegalField(value: string, scope: string): string {
  const parts = value.split(".");
  if (parts.length !== 3) throw new Error("Formato cifrado inválido");
  const [iv, tag, body] = parts.map((part) => Buffer.from(part, "base64url"));
  if (iv.length !== 12 || tag.length !== 16) throw new Error("Formato cifrado inválido");
  try {
    return decryptWith(key(), iv, tag, body, scope);
  } catch (error) {
    const legacy = legacyKey();
    if (!legacy) throw error;
    return decryptWith(legacy, iv, tag, body, scope);
  }
}
