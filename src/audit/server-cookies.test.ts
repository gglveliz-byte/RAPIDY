import { afterEach, describe, expect, it, vi } from "vitest";
import { getSessionCookieOptions, serializeSessionCookie } from "../../server/lib/cookies";

function headers(host: string, extra: Record<string, string> = {}): Headers {
  return new Headers({ host, ...extra });
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("getSessionCookieOptions", () => {
  it("siempre marca cookies HttpOnly, SameSite=Lax y Path=/", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(getSessionCookieOptions(headers("localhost:3000"))).toMatchObject({
      httpOnly: true,
      path: "/",
      sameSite: "Lax",
    });
  });

  it("en producción falla cerrado con Secure aunque el proxy no informe HTTPS", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(getSessionCookieOptions(headers("rapidy.example.com"))).toMatchObject({
      secure: true,
    });
    expect(
      getSessionCookieOptions(
        headers("rapidy.example.com", { "x-forwarded-proto": "http" }),
      ),
    ).toMatchObject({ secure: true });
  });

  it("en producción un X-Forwarded-Host: localhost inyectado no desactiva Secure", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(
      getSessionCookieOptions(
        headers("rapidy.example.com", { "x-forwarded-host": "localhost:3000" }),
      ),
    ).toMatchObject({ secure: true });
    expect(
      getSessionCookieOptions(
        headers("localhost:3000", { "x-forwarded-host": "rapidy.example.com" }),
      ),
    ).toMatchObject({ secure: true });
  });

  it("en producción no exige Secure en loopback explícito", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(getSessionCookieOptions(headers("localhost:3000")).secure).toBe(false);
    expect(getSessionCookieOptions(headers("127.0.0.1:3000")).secure).toBe(false);
    expect(getSessionCookieOptions(headers("[::1]:3000")).secure).toBe(false);
  });

  it("en desarrollo refleja el protocolo reenviado para hosts públicos", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(
      getSessionCookieOptions(
        headers("rapidy.example.com", { "x-forwarded-proto": "https" }),
      ).secure,
    ).toBe(true);
    expect(
      getSessionCookieOptions(
        headers("rapidy.example.com", { "x-forwarded-proto": "http" }),
      ).secure,
    ).toBe(false);
    expect(getSessionCookieOptions(headers("rapidy.example.com")).secure).toBe(false);
  });

  it("acepta proto=https dentro de Forwarded y prioriza x-forwarded-host", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(
      getSessionCookieOptions(
        headers("internal:3000", {
          "x-forwarded-host": "rapidy.example.com, proxy.internal",
          forwarded: "for=192.0.2.1;proto=https",
        }),
      ).secure,
    ).toBe(true);
  });

  it("serializa cookies con Max-Age=0 para poder borrarlas", () => {
    expect(
      serializeSessionCookie("quickgo_token", "", { maxAge: 0, path: "/", httpOnly: true }),
    ).toBe("quickgo_token=; Max-Age=0; Path=/; HttpOnly");
    expect(
      serializeSessionCookie("refresh_token", "abc", {
        maxAge: 60,
        path: "/",
        httpOnly: true,
        secure: true,
        sameSite: "Lax",
      }),
    ).toBe("refresh_token=abc; Max-Age=60; Path=/; HttpOnly; Secure; SameSite=Lax");
  });
});
