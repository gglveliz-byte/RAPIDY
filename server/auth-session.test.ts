import { describe, expect, it, vi } from "vitest";
import * as jose from "jose";

vi.mock("./lib/env", () => ({
  env: { appSecret: "test-secret-for-session-payloads-0123456789" },
}));

import {
  signAdminRefreshToken,
  signAdminToken,
  verifyAdminRefreshTokenPayload,
  verifyAdminTokenPayload,
} from "./admin-auth";
import {
  signMerchantRefreshToken,
  signMerchantToken,
  verifyMerchantRefreshTokenPayload,
  verifyMerchantTokenPayload,
} from "./merchant-auth";
import {
  signDriverTokens,
  verifyDriverRefreshTokenPayload,
  verifyDriverTokenPayload,
} from "./driver-auth";
import {
  signCustomerTokens,
  verifyAccessTokenPayload,
  verifyRefreshTokenPayload,
} from "./customer-auth";

const secret = new TextEncoder().encode("test-secret-for-session-payloads-0123456789");

async function legacyToken(payload: Record<string, unknown>) {
  return new jose.SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("5 minutes")
    .sign(secret);
}

describe("payloads de sesión con sessionVersion", () => {
  it("acepta tokens firmados con sessionVersion", async () => {
    expect(await verifyAdminTokenPayload(await signAdminToken(7, 3))).toEqual({
      userId: 7,
      sessionVersion: 3,
    });
    expect(await verifyAdminRefreshTokenPayload(await signAdminRefreshToken(7, 3))).toEqual({
      userId: 7,
      sessionVersion: 3,
    });
    expect(await verifyMerchantTokenPayload(await signMerchantToken(8, 2))).toEqual({
      userId: 8,
      sessionVersion: 2,
    });
    expect(await verifyMerchantRefreshTokenPayload(await signMerchantRefreshToken(8, 2))).toEqual({
      userId: 8,
      sessionVersion: 2,
    });
    const driver = await signDriverTokens(9, 4);
    expect(await verifyDriverTokenPayload(driver.access)).toEqual({
      driverId: 9,
      sessionVersion: 4,
    });
    expect(await verifyDriverRefreshTokenPayload(driver.refresh)).toEqual({
      driverId: 9,
      sessionVersion: 4,
    });
    const customer = await signCustomerTokens(10, 1);
    expect(await verifyAccessTokenPayload(customer.access)).toEqual({
      customerId: 10,
      sessionVersion: 1,
    });
    expect(await verifyRefreshTokenPayload(customer.refresh)).toEqual({
      customerId: 10,
      sessionVersion: 1,
    });
  });

  it("rechaza tokens legacy sin sessionVersion", async () => {
    expect(
      await verifyAdminTokenPayload(
        await legacyToken({ userId: 1, role: "admin", type: "access" }),
      ),
    ).toBeNull();
    expect(
      await verifyAdminRefreshTokenPayload(
        await legacyToken({ userId: 1, role: "admin", type: "refresh" }),
      ),
    ).toBeNull();
    expect(
      await verifyMerchantTokenPayload(
        await legacyToken({ userId: 2, role: "merchant", type: "access" }),
      ),
    ).toBeNull();
    expect(
      await verifyMerchantRefreshTokenPayload(
        await legacyToken({ userId: 2, role: "merchant", type: "refresh" }),
      ),
    ).toBeNull();
    expect(
      await verifyDriverTokenPayload(
        await legacyToken({ driverId: 3, type: "access" }),
      ),
    ).toBeNull();
    expect(
      await verifyDriverRefreshTokenPayload(
        await legacyToken({ driverId: 3, type: "refresh" }),
      ),
    ).toBeNull();
    expect(
      await verifyAccessTokenPayload(
        await legacyToken({ customerId: 4, type: "access" }),
      ),
    ).toBeNull();
    expect(
      await verifyRefreshTokenPayload(
        await legacyToken({ customerId: 4, type: "refresh" }),
      ),
    ).toBeNull();
  });
});
