import { TRPCError } from "@trpc/server";
import { z } from "zod";
export const maxChatMediaBytes = 3 * 1024 * 1024;
const maxEncodedChars = Math.ceil(maxChatMediaBytes / 3) * 4;
export const chatMediaSchema = z.object({
  mime: z.enum(["image/jpeg", "image/png", "image/webp", "audio/mpeg", "audio/mp4", "audio/ogg", "audio/webm", "audio/wav"]),
  base64: z.string().min(16).max(maxEncodedChars)
});
export function checkChatMedia({ mime, base64 }: z.infer<typeof chatMediaSchema>) {
  if (base64.length > maxEncodedChars || base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "El archivo no coincide con un formato permitido de foto o audio." });
  }
  const data = Buffer.from(base64, "base64");
  const asc = (from: number, to: number) => data.toString("ascii", from, to);
  const magic = {
    "image/jpeg": data.subarray(0,3).equals(Buffer.from([255,216,255])),
    "image/png": data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),
    "image/webp": asc(0,4) === "RIFF" && asc(8,12) === "WEBP",
    "audio/mpeg": asc(0,3) === "ID3" || (data[0] === 255 && (data[1] & 224) === 224),
    "audio/mp4": asc(4,8) === "ftyp",
    "audio/ogg": asc(0,4) === "OggS",
    "audio/webm": data.subarray(0,4).equals(Buffer.from([26,69,223,163])),
    "audio/wav": asc(0,4) === "RIFF" && asc(8,12) === "WAVE",
  };
  if (data.length > maxChatMediaBytes || data.toString("base64") !== base64 || !magic[mime]) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "El archivo no coincide con un formato permitido de foto o audio." });
  }
}
