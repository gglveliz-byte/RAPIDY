import { describe, expect, it, vi } from "vitest";

vi.mock("../../server/lib/env", () => ({
  env: { appSecret: "audit-test-secret-with-more-than-32-chars-0001" },
}));

import {
  encryptPartnerDocument,
  maxAttachmentBytes,
  readPartnerDocument,
} from "../../server/lib/partner-documents";

const JPEG_BYTES = Uint8Array.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9,
]);
const JPEG_DATA_URL = `data:image/jpeg;base64,${Buffer.from(JPEG_BYTES).toString("base64")}`;

describe("partner-documents", () => {
  it("cifra y descifra un JPG canónico conservando el data URL exacto", () => {
    const encrypted = encryptPartnerDocument("application-1", JPEG_DATA_URL);
    expect(encrypted).not.toContain(JPEG_DATA_URL.slice(23));
    expect(encrypted.split(".")).toHaveLength(3);
    expect(readPartnerDocument("application-1", encrypted)).toBe(JPEG_DATA_URL);
  });

  it("usa un IV aleatorio por cifrado", () => {
    const first = encryptPartnerDocument("application-1", JPEG_DATA_URL);
    const second = encryptPartnerDocument("application-1", JPEG_DATA_URL);
    expect(first).not.toBe(second);
  });

  it("liga el criptograma al id mediante AAD y detecta manipulación", () => {
    const encrypted = encryptPartnerDocument("application-1", JPEG_DATA_URL);
    expect(() => readPartnerDocument("application-2", encrypted)).toThrow();
    const tampered = `${encrypted.slice(0, -1)}${encrypted.endsWith("A") ? "B" : "A"}`;
    expect(() => readPartnerDocument("application-1", tampered)).toThrow();
  });

  it("rechaza prefijos, tamaños y firmas JPEG inválidas", () => {
    const badPrefix = JPEG_DATA_URL.replace("data:image/jpeg;base64,", "data:image/png;base64,");
    expect(() => encryptPartnerDocument("application-1", badPrefix)).toThrow(
      "Adjunta una imagen JPG de hasta 700 KB.",
    );

    const notJpeg = `data:image/jpeg;base64,${Buffer.from("no es un jpeg").toString("base64")}`;
    expect(() => encryptPartnerDocument("application-1", notJpeg)).toThrow(
      "La imagen no es un JPG válido.",
    );

    const withoutEndMarker = `data:image/jpeg;base64,${Buffer.from([
      0xff, 0xd8, 0xff, 0xe0, 0x01, 0x02, 0x03, 0x04,
    ]).toString("base64")}`;
    expect(() => encryptPartnerDocument("application-1", withoutEndMarker)).toThrow(
      "La imagen no es un JPG válido.",
    );

    const nonCanonical = `data:image/jpeg;base64,${Buffer.from(JPEG_BYTES).toString("base64")} `;
    expect(() => encryptPartnerDocument("application-1", nonCanonical)).toThrow();

    const oversized = `data:image/jpeg;base64,${"A".repeat(maxAttachmentBytes + 16)}`;
    expect(() => encryptPartnerDocument("application-1", oversized)).toThrow();
  });

  it("falla al leer un criptograma truncado o con formato inválido", () => {
    expect(() => readPartnerDocument("application-1", "solo-un-fragmento")).toThrow();
    const encrypted = encryptPartnerDocument("application-1", JPEG_DATA_URL);
    expect(() => readPartnerDocument("application-1", encrypted.split(".").slice(0, 2).join("."))).toThrow();
  });
});
