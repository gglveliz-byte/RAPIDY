import * as jose from "jose";
import { getDb } from "./queries/connection";
import { users } from "@db/schema";
import { eq, and } from "drizzle-orm";
import { env } from "./lib/env";
import { getSessionCookieOptions, serializeSessionCookie } from "./lib/cookies";

const JWT_ALG = "HS256";
const ACCESS_EXPIRY = "24 hours";
const REFRESH_EXPIRY = "7 days";

export interface MerchantTokenPayload {
  userId: number;
  sessionVersion: number;
}

export async function signMerchantToken(userId: number, sessionVersion = 0) {
  const secret = new TextEncoder().encode(env.appSecret);
  return new jose.SignJWT({ userId, role: "merchant", sessionVersion, type: "access" })
    .setProtectedHeader({ alg: JWT_ALG })
    .setIssuedAt()
    .setExpirationTime(ACCESS_EXPIRY)
    .sign(secret);
}

export async function signMerchantRefreshToken(userId: number, sessionVersion = 0) {
  const secret = new TextEncoder().encode(env.appSecret);
  return new jose.SignJWT({
    userId,
    role: "merchant",
    sessionVersion,
    type: "refresh",
    jti: crypto.randomUUID(),
  })
    .setProtectedHeader({ alg: JWT_ALG })
    .setIssuedAt()
    .setExpirationTime(REFRESH_EXPIRY)
    .sign(secret);
}

export async function verifyMerchantTokenPayload(
  token: string,
): Promise<MerchantTokenPayload | null> {
  const secret = new TextEncoder().encode(env.appSecret);
  try {
    const { payload } = await jose.jwtVerify(token, secret, { algorithms: [JWT_ALG] });
    if (
      payload.type !== "access" ||
      payload.role !== "merchant" ||
      typeof payload.userId !== "number" ||
      typeof payload.sessionVersion !== "number"
    ) {
      return null;
    }
    return {
      userId: payload.userId,
      sessionVersion: payload.sessionVersion,
    };
  } catch {
    return null;
  }
}

export async function verifyMerchantRefreshTokenPayload(
  token: string,
): Promise<MerchantTokenPayload | null> {
  const secret = new TextEncoder().encode(env.appSecret);
  try {
    const { payload } = await jose.jwtVerify(token, secret, { algorithms: [JWT_ALG] });
    if (
      payload.type !== "refresh" ||
      payload.role !== "merchant" ||
      typeof payload.userId !== "number" ||
      typeof payload.sessionVersion !== "number"
    ) {
      return null;
    }
    return {
      userId: payload.userId,
      sessionVersion: payload.sessionVersion,
    };
  } catch {
    return null;
  }
}

export async function verifyMerchantToken(token: string): Promise<number | null> {
  return (await verifyMerchantTokenPayload(token))?.userId ?? null;
}

export async function verifyMerchantRefreshToken(token: string): Promise<number | null> {
  return (await verifyMerchantRefreshTokenPayload(token))?.userId ?? null;
}

export async function setMerchantCookie(
  resHeaders: Headers,
  reqHeaders: Headers,
  userId: number,
  expectedSessionVersion?: number,
) {
  const db = getDb();
  const result = await db.select().from(users).where(and(eq(users.id, userId), eq(users.role, "merchant")));
  if (result.length === 0) return null;
  const sessionVersion = result[0].sessionVersion ?? 0;
  if (expectedSessionVersion !== undefined && sessionVersion !== expectedSessionVersion) {
    return null;
  }
  const token = await signMerchantToken(userId, sessionVersion);
  const refreshToken = await signMerchantRefreshToken(userId, sessionVersion);
  const cookieOpts = getSessionCookieOptions(reqHeaders);
  resHeaders.append("Set-Cookie", serializeSessionCookie("quickgo_merchant_token", token, {
    ...cookieOpts,
    maxAge: 24 * 60 * 60,
    path: "/",
    httpOnly: true,
  }));
  resHeaders.append("Set-Cookie", serializeSessionCookie("quickgo_merchant_refresh", refreshToken, {
    ...cookieOpts,
    maxAge: 7 * 24 * 60 * 60,
    path: "/",
    httpOnly: true,
  }));
  return result[0];
}

export async function clearMerchantCookie(resHeaders: Headers, reqHeaders?: Headers) {
  const cookieOpts = getSessionCookieOptions(reqHeaders ?? new Headers());
  resHeaders.append("Set-Cookie", serializeSessionCookie("quickgo_merchant_token", "", {
    ...cookieOpts,
    maxAge: 0,
    path: "/",
    httpOnly: true,
  }));
  resHeaders.append("Set-Cookie", serializeSessionCookie("quickgo_merchant_refresh", "", {
    ...cookieOpts,
    maxAge: 0,
    path: "/",
    httpOnly: true,
  }));
}

export async function refreshMerchantAccessToken(refreshToken: string): Promise<{ access: string; refresh: string } | null> {
  const payload = await verifyMerchantRefreshTokenPayload(refreshToken);
  if (!payload) return null;
  const db = getDb();
  const rows = await db.select().from(users).where(eq(users.id, payload.userId));
  const user = rows[0];
  if (!user || user.role !== "merchant") return null;
  if ((user.sessionVersion ?? 0) !== payload.sessionVersion) {
    return null;
  }
  const sessionVersion = user.sessionVersion ?? 0;
  const access = await signMerchantToken(user.id, sessionVersion);
  const refresh = await signMerchantRefreshToken(user.id, sessionVersion);
  return { access, refresh };
}
