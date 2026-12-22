import { afterEach, describe, expect, it, vi } from "vitest";
import { getClientIp } from "./client-ip";

function requestWith(headers: Record<string, string>) {
  return new Request("http://localhost/", { headers });
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getClientIp", () => {
  it("usa el último salto de X-Forwarded-For por defecto", () => {
    const req = requestWith({
      "x-forwarded-for": "203.0.113.9, 198.51.100.10",
      "x-real-ip": "192.0.2.1",
    });
    expect(getClientIp(req)).toBe("198.51.100.10");
  });

  it("respeta TRUST_PROXY_HOPS y permite ignorar cabeceras con 0", () => {
    const req = requestWith({ "x-forwarded-for": "203.0.113.9, 198.51.100.10" });
    vi.stubEnv("TRUST_PROXY_HOPS", "2");
    expect(getClientIp(req)).toBe("203.0.113.9");
    vi.stubEnv("TRUST_PROXY_HOPS", "0");
    expect(getClientIp(req)).toBeNull();
    expect(
      getClientIp(
        requestWith({
          "x-forwarded-for": "203.0.113.9",
          "x-real-ip": "192.0.2.1",
        }),
      ),
    ).toBeNull();
  });

  it("descarta valores inválidos o demasiado largos", () => {
    const long = "1".repeat(80);
    expect(getClientIp(requestWith({ "x-forwarded-for": "not an ip" }))).toBeNull();
    expect(getClientIp(requestWith({ "x-forwarded-for": long }))).toBeNull();
    expect(getClientIp(requestWith({ "x-real-ip": "2001:db8::1" }))).toBe("2001:db8::1");
  });
});
