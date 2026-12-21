import { beforeEach, describe, expect, it, vi } from "vitest";
import { TRPCError } from "@trpc/server";

const updates: Array<Record<string, unknown>> = [];

vi.mock("./lib/env", () => ({
  env: {
    isProduction: false,
    otpExpiryMinutes: 5,
    appSecret: "test-secret-for-customer-otp-attempts-0123456789",
  },
}));

vi.mock("./queries/connection", () => {
  const fakeDb = {
    select: () => ({
      from: () => ({
        where: () => ({
          orderBy: () => ({
            limit: async () => [
              {
                id: 55,
                phone: "593987654321",
                otpId: "provider-otp",
                codeHash: null,
                status: "pending",
                attempts: 0,
                expiresAt: new Date(Date.now() + 60_000),
              },
            ],
          }),
          limit: async () => [],
        }),
      }),
    }),
    update: () => ({
      set: (values: Record<string, unknown>) => {
        updates.push(values);
        return {
          where: () => ({
            returning: async () => [{ attempts: 1 }],
            then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
              Promise.resolve(undefined).then(resolve, reject),
          }),
        };
      },
    }),
  };
  return { getDb: () => fakeDb };
});

vi.mock("./lib/otp", () => ({
  normalizePhone: () => "593987654321",
  sendOtp: vi.fn(),
  verifyOtpWithProvider: vi.fn(async () => {
    throw new TRPCError({ code: "GATEWAY_TIMEOUT", message: "timeout" });
  }),
  hashOtpCode: vi.fn(),
  compareOtpCode: vi.fn(),
  isDevOtpId: () => false,
}));

import { customerRouter } from "./customer-router";

const caller = customerRouter.createCaller({
  req: new Request("http://localhost/api/trpc/customer.verifyOtp", { method: "POST" }),
  resHeaders: new Headers(),
});

describe("verifyOtp intentos locales", () => {
  beforeEach(() => {
    updates.length = 0;
  });

  it("devuelve el intento local si el proveedor falla por red o timeout", async () => {
    await expect(
      caller.verifyOtp({ phone: "09987654321", otpId: "provider-otp", code: "123456" }),
    ).rejects.toMatchObject({ code: "GATEWAY_TIMEOUT" });
    expect(updates).toHaveLength(2);
    expect(Object.keys(updates[0])).toContain("attempts");
    expect(Object.keys(updates[1])).toContain("attempts");
  });
});
