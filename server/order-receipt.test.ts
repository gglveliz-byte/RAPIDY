import { describe, expect, it } from "vitest";
import { assertReceipt } from "./order-router";

function pngLike(tag = "A") {
  const bytes = Buffer.concat([
    Buffer.from("89504e470d0a1a0a", "hex"),
    Buffer.from(`receipt-${tag}`),
  ]);
  return `data:image/png;base64,${bytes.toString("base64")}`;
}

describe("order payment receipt validation", () => {
  it("accepts canonical JPG/PNG/WEBP/PDF data URLs with valid magic bytes", () => {
    expect(() => assertReceipt(pngLike())).not.toThrow();
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString("base64");
    expect(() => assertReceipt(`data:image/jpeg;base64,${jpeg}`)).not.toThrow();
    const pdf = Buffer.from("%PDF-1.7\n").toString("base64");
    expect(() => assertReceipt(`data:application/pdf;base64,${pdf}`)).not.toThrow();
  });

  it("rejects missing receipts, arbitrary base64 and unknown types", () => {
    expect(() => assertReceipt(undefined)).toThrow();
    expect(() =>
      assertReceipt(`data:image/png;base64,${"A".repeat(240)}`),
    ).toThrow();
    expect(() =>
      assertReceipt(`data:text/html;base64,${Buffer.from("<h1>x</h1>").toString("base64")}`),
    ).toThrow();
    expect(() => assertReceipt("not-a-data-url")).toThrow();
  });
});
