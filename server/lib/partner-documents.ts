import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { env } from "./env";

export const maxAttachmentBytes = 700_000;
function key() {
  const secret = env.appSecret;
  if (secret.length < 32) throw new Error("Missing secret for partner document encryption");
  return Buffer.from(hkdfSync("sha256", secret, "rapidy", "partner-documents-v1", 32));
}

export function encryptPartnerDocument(id: string, input: string) {
  // Public clients send recompressed JPEGs only, never original files or PDFs.
  if (!input.startsWith("data:image/jpeg;base64,") || input.length > Math.ceil(maxAttachmentBytes / 3) * 4 + 23) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "Adjunta una imagen JPG de hasta 700 KB." });
  }
  const data = input.slice(23);
  const bytes = Buffer.from(data, "base64");
  if (bytes.length < 8 || bytes.length > maxAttachmentBytes || bytes.toString("base64") !== data ||
      bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff ||
      bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "La imagen no es un JPG válido." });
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(id));
  const body = Buffer.concat([cipher.update(bytes), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map(x => x.toString("base64url")).join(".");
}

export function readPartnerDocument(id: string, encrypted: string) {
  const [iv, tag, data] = encrypted.split(".").map(s => Buffer.from(s, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAAD(Buffer.from(id));
  decipher.setAuthTag(tag);
  return "data:image/jpeg;base64," + Buffer.concat([decipher.update(data), decipher.final()]).toString("base64");
}
