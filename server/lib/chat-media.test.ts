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
  });
});
