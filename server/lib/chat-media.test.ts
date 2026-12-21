import { describe, expect, it } from "vitest";
import { chatMediaSchema, checkChatMedia, maxChatMediaBytes } from "./chat-media";

describe("archivos privados en chat", () => {
  it("permite PNG y audio WAV con sus firmas", () => {
    expect(() => checkChatMedia({ mime: "image/png", base64: Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0]).toString("base64") })).not.toThrow();
    expect(() => checkChatMedia({ mime: "audio/wav", base64: Buffer.from("RIFF0000WAVEfmt ").toString("base64") })).not.toThrow();
  });
  it("rechaza SVG/HTML, MIME falso y base64 no canónico", () => {
    expect(chatMediaSchema.safeParse({ mime: "image/svg+xml", base64: Buffer.from("<svg/>").toString("base64") }).success).toBe(false);
    expect(() => checkChatMedia({ mime: "image/png", base64: Buffer.from("<html>payload</html>").toString("base64") })).toThrow();
    expect(() => checkChatMedia({ mime: "audio/wav", base64: Buffer.from("RIFF0000WAVEfmt ").toString("base64") + "!" })).toThrow();
  });
  it("limita tamaño antes de decodificar", () => {
    expect(chatMediaSchema.safeParse({ mime: "image/png", base64: "A".repeat(maxChatMediaBytes * 4 / 3 + 4) }).success).toBe(false);
    expect(() => checkChatMedia({ mime: "image/png", base64: "A".repeat(Math.ceil(maxChatMediaBytes / 3) * 4 + 4) })).toThrow();
    expect(() => checkChatMedia({ mime: "image/png", base64: Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0]).toString("base64") + "\n" })).toThrow();
  });
  it("acepta únicamente las firmas correspondientes al MIME declarado", () => {
    const valid = [
      ["image/jpeg", Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])],
      ["image/webp", Buffer.from("RIFF0000WEBP")],
      ["audio/mpeg", Buffer.from("ID3\u0004\u0000\u0000\u0000\u0000\u0000\u0000")],
      ["audio/mp4", Buffer.from("\u0000\u0000\u0000\u0018ftypmp42")],
      ["audio/ogg", Buffer.from("OggS\u0000\u0002\u0000\u0000\u0000\u0000\u0000\u0000")],
      ["audio/webm", Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 0, 0, 0, 0, 0, 0, 0, 0])],
    ] as const;
    for (const [mime, data] of valid) {
      expect(() => checkChatMedia({ mime, base64: data.toString("base64") })).not.toThrow();
    }
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]).toString("base64");
    expect(() => checkChatMedia({ mime: "image/png", base64: jpeg })).toThrow();
  });
});
