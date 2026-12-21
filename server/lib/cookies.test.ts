import { afterEach, describe, expect, it, vi } from "vitest";
import { getSessionCookieOptions, serializeSessionCookie } from "./cookies";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("session cookies", () => {
  it("marca HttpOnly, SameSite=Lax y Path=/ en local", () => {
    vi.stubEnv("NODE_ENV", "development");
    const options = getSessionCookieOptions(new Headers({ host: "localhost:3000" }));
    expect(options).toMatchObject({
      httpOnly: true,
      path: "/",
      sameSite: "Lax",
      secure: false,
    });
  });

  it("no deja desactivar Secure con X-Forwarded-Host falso en producción", () => {
    vi.stubEnv("NODE_ENV", "production");
    const headers = new Headers({
      host: "rapidy.example.com",
      "x-forwarded-host": "localhost:3000",
      "x-forwarded-proto": "https",
    });
    expect(getSessionCookieOptions(headers).secure).toBe(true);
  });

  it("serializa borrado con Max-Age=0 y los mismos atributos de seguridad", () => {
    vi.stubEnv("NODE_ENV", "production");
    const options = getSessionCookieOptions(
      new Headers({ host: "rapidy.example.com", "x-forwarded-proto": "https" }),
    );
    const cookie = serializeSessionCookie("quickgo_admin_token", "", {
      ...options,
      maxAge: 0,
      path: "/",
      httpOnly: true,
    });
    expect(cookie).toContain("quickgo_admin_token=");
    expect(cookie).toContain("Max-Age=0");
    expect(cookie).toContain("Path=/");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("SameSite=Lax");
  });
});
