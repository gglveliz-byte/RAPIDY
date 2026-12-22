import { afterAll, describe, expect, it, vi } from "vitest";

const APP_SECRET = "0123456789abcdef0123456789abcdef";
const DEDICATED_KEY = "abcdef0123456789".repeat(4);

type Modules = {
  legal: typeof import("./legal-crypto");
  partner: typeof import("./partner-documents");
};

async function loadModules(keys: { legal?: string; partner?: string } = {}): Promise<Modules> {
  vi.resetModules();
  vi.stubEnv("APP_SECRET", APP_SECRET);
  vi.stubEnv("RAPIDY_LEGAL_DATA_KEY", keys.legal ?? "");
  vi.stubEnv("RAPIDY_PARTNER_DATA_KEY", keys.partner ?? "");
  const [legal, partner] = await Promise.all([
    import("./legal-crypto"),
    import("./partner-documents"),
  ]);
  return { legal, partner };
}

afterAll(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("dedicated data encryption keys", () => {
  it("legal identity uses RAPIDY_LEGAL_DATA_KEY and still decrypts legacy APP_SECRET payloads", async () => {
    const legacy = await loadModules();
    const legacySealed = legacy.legal.sealLegalField("1712345678", "legal:scope");
    const dedicated = await loadModules({ legal: DEDICATED_KEY });

    expect(dedicated.legal.unsealLegalField(legacySealed, "legal:scope")).toBe("1712345678");
    const dedicatedSealed = dedicated.legal.sealLegalField("1793235505001", "legal:scope");
    expect(dedicated.legal.unsealLegalField(dedicatedSealed, "legal:scope")).toBe("1793235505001");
    expect(() => legacy.legal.unsealLegalField(dedicatedSealed, "legal:scope")).toThrow();
  });

  it("partner documents use RAPIDY_PARTNER_DATA_KEY and still read legacy APP_SECRET payloads", async () => {
    const jpeg = "data:image/jpeg;base64," + Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xff, 0xd9,
    ]).toString("base64");
    const legacy = await loadModules();
    const legacySealed = legacy.partner.encryptPartnerDocument("doc-1", jpeg);
    const dedicated = await loadModules({ partner: DEDICATED_KEY });

    expect(dedicated.partner.readPartnerDocument("doc-1", legacySealed)).toBe(jpeg);
    const dedicatedSealed = dedicated.partner.encryptPartnerDocument("doc-2", jpeg);
    expect(dedicated.partner.readPartnerDocument("doc-2", dedicatedSealed)).toBe(jpeg);
    expect(() => legacy.partner.readPartnerDocument("doc-2", dedicatedSealed)).toThrow();
  });
});
