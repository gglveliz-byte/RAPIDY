import { beforeAll, describe, expect, it, vi } from "vitest";

let sealLegalField: typeof import("./legal-crypto").sealLegalField;
let unsealLegalField: typeof import("./legal-crypto").unsealLegalField;

beforeAll(async () => {
  vi.stubEnv("APP_SECRET", "0123456789abcdef0123456789abcdef");
  vi.resetModules();
  ({ sealLegalField, unsealLegalField } = await import("./legal-crypto"));
});

describe("legal request field encryption", () => {
  it("round-trips an id number only under its own scope", () => {
    const sealed = sealLegalField("1712345678", "legal:REC-EC-2026-1");
    expect(sealed).not.toContain("1712345678");
    expect(unsealLegalField(sealed, "legal:REC-EC-2026-1")).toBe("1712345678");
    expect(() => unsealLegalField(sealed, "legal:REC-EC-2026-2")).toThrow();
  });

  it("rejects tampered payloads and malformed segments", () => {
    const sealed = sealLegalField("1712345678", "legal:ticket");
    const parts = sealed.split(".");
    const tampered = [parts[0], parts[1], `${parts[2].slice(0, -2)}AA`].join(".");
    expect(() => unsealLegalField(tampered, "legal:ticket")).toThrow();
    expect(() => unsealLegalField("only.two", "legal:ticket")).toThrow();
    expect(() => unsealLegalField(`${parts[0]}.${parts[1]}.${parts[2]}.extra`, "legal:ticket")).toThrow();
  });
});
