import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizePhone } from "./otp";

describe("normalizePhone", () => {
  it("normaliza el formato del PhoneInput ecuatoriano quitando el 0 inicial", () => {
    expect(normalizePhone("+593 0991234567")).toBe("593991234567");
    expect(normalizePhone("+593 99 123 4567")).toBe("593991234567");
  });

  it("normaliza números locales ecuatorianos", () => {
    expect(normalizePhone("0991234567")).toBe("593991234567");
    expect(normalizePhone("991234567")).toBe("593991234567");
  });

  it("conserva números internacionales", () => {
    expect(normalizePhone("+54 9 11 1234-5678")).toBe("5491112345678");
  });

  it("rechaza números demasiado cortos", () => {
    expect(() => normalizePhone("123")).toThrow();
  });
});

async function loadOtp() {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", "test");
  vi.stubEnv("NEUROCHAT_API_KEY", "qa-key");
  vi.stubEnv("NEUROCHAT_BASE_URL", "https://api.neurochat.test/api/v1");
  vi.stubEnv("NEUROCHAT_TIMEOUT_MS", "2000");
  vi.stubEnv("OTP_DEV_FALLBACK", "false");
  return import("./otp");
}

function providerFetch(status: number, body: unknown) {
  return vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
    new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.resetModules();
});

describe("NeuroChat client validation", () => {
  it("rejects malformed otp_id responses without leaking or type-coercing them", async () => {
    const { sendOtp } = await loadOtp();
    const fetch = providerFetch(200, { success: true, data: { otp_id: { bad: true } } });
    vi.stubGlobal("fetch", fetch);
    await expect(sendOtp("593991234567")).rejects.toMatchObject({ code: "BAD_GATEWAY" });
    const [, init] = fetch.mock.calls[0];
    expect(init).toMatchObject({ redirect: "error" });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it("calls the provider with a valid envelope and clamps provider expiry", async () => {
    const { sendOtp } = await loadOtp();
    const fetch = providerFetch(200, {
      success: true,
      data: { otp_id: " otp-123 ", expires_at: "2099-01-01T00:00:00Z" },
    });
    vi.stubGlobal("fetch", fetch);
    const before = Date.now();
    const result = await sendOtp("593991234567");
    expect(result).toMatchObject({ provider: "neurochat", otpId: "otp-123" });
    expect(result.expiresAt.getTime()).toBeLessThanOrEqual(before + 5 * 60_000 + 1000);
    expect(result.expiresAt.getTime()).toBeGreaterThan(before);
  });

  it("maps malformed provider error codes to a stable BAD_GATEWAY result", async () => {
    const { verifyOtpWithProvider } = await loadOtp();
    const fetch = providerFetch(400, { success: false, error: { code: { bad: true } } });
    vi.stubGlobal("fetch", fetch);
    await expect(verifyOtpWithProvider("otp-1", "123456")).rejects.toMatchObject({ code: "BAD_GATEWAY" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("validates verification payloads and timeouts", async () => {
    const { verifyOtpWithProvider } = await loadOtp();
    vi.stubGlobal("fetch", providerFetch(200, { success: true, data: {} }));
    await expect(verifyOtpWithProvider("otp-1", "123456")).rejects.toMatchObject({ code: "BAD_GATEWAY" });

    vi.stubGlobal("fetch", providerFetch(200, { success: true, data: { valid: false, status: "pending", attempts_left: 2 } }));
    await expect(verifyOtpWithProvider("otp-1", "123456")).resolves.toEqual({ valid: false, status: "pending", attemptsLeft: 2 });

    const timeout = vi.fn(async (_url: string | URL | Request, _init?: RequestInit): Promise<Response> => {
      throw new DOMException("timed out", "TimeoutError");
    });
    vi.stubGlobal("fetch", timeout);
    await expect(verifyOtpWithProvider("otp-1", "123456")).rejects.toMatchObject({ code: "GATEWAY_TIMEOUT" });
    expect(timeout).toHaveBeenCalledTimes(1);
  });

  it("logs technical failures without phone numbers, OTP IDs or codes", async () => {
    const { verifyOtpWithProvider } = await loadOtp();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.stubGlobal("fetch", providerFetch(400, { success: false, error: { code: "BAD_REQUEST" } }));
    await expect(verifyOtpWithProvider("otp-secret-id", "654321")).rejects.toMatchObject({ code: "BAD_GATEWAY" });
    const logged = warn.mock.calls.flat().map(String).join(" ");
    expect(logged).toContain("HTTP 400");
    expect(logged).not.toContain("otp-secret-id");
    expect(logged).not.toContain("654321");
  });
});