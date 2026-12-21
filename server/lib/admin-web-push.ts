import { sendNotification } from "web-push";
import { and, eq, gt, lte, sql } from "drizzle-orm";
import { users } from "@db/schema";
import { adminWebPushSubscriptions as subscriptions } from "@db/schema";
import { getDb } from "../queries/connection";

const vendorPaths = new Map([
  ["fcm.googleapis.com", /^\/fcm\/send\/[\w:-]+$/],
  ["updates.push.services.mozilla.com", /^\/wpush\/v2\/[\w-]+$/],
  ["web.push.apple.com", /^\/[^/]+$/],
]);

export function isWebPushEndpoint(value: string) {
  if (value.length > 2048) return false;
  try {
    const u = new URL(value);
    return value === u.href && u.protocol === "https:" &&
      !u.port && !u.username && !u.password && !u.hash && !u.search &&
      !!vendorPaths.get(u.hostname)?.test(u.pathname);
  } catch { return false; }
}

const base64Url = /^[A-Za-z0-9_-]+$/;
function isVapidKey(value: string, bytes: number) {
  return base64Url.test(value) && Buffer.from(value, "base64url").length === bytes;
}

export function getAdminPushKeys() {
  const publicKey = process.env.WEB_PUSH_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.WEB_PUSH_VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.WEB_PUSH_VAPID_SUBJECT?.trim();
  if (!publicKey || !privateKey || !subject) return null;
  if (!isVapidKey(publicKey, 65) || !isVapidKey(privateKey, 32)) return null;
  if (subject.length > 254 || !/^mailto:[^\s@]+@[^\s@]+$/.test(subject)) return null;
  return { publicKey, privateKey, subject };
}

type StoredSubscription = {
  endpoint: string;
  sessionVersion: number;
  expiresAt: Date;
};

async function removeSubscription(db: ReturnType<typeof getDb>, subscription: StoredSubscription) {
  try {
    await db.delete(subscriptions).where(and(
      eq(subscriptions.endpoint, subscription.endpoint),
      eq(subscriptions.sessionVersion, subscription.sessionVersion),
      eq(subscriptions.expiresAt, subscription.expiresAt),
    ));
  } catch {
    console.warn("[Admin Web Push] No se pudo limpiar la suscripción");
  }
}

export async function sendAdminOrderPush(type: "new_transfer" | "new_cash_order", orderId: number) {
  const vapidDetails = getAdminPushKeys();
  if (!vapidDetails) return;
  const db = getDb();
  const now = new Date();
  try {
    await db.delete(subscriptions).where(lte(subscriptions.expiresAt, now));
  } catch {
    console.warn("[Admin Web Push] No se pudieron limpiar las suscripciones vencidas");
  }
  const entries = await db.select({ subscription: subscriptions }).from(subscriptions)
    .innerJoin(users, and(eq(users.id, subscriptions.userId), eq(users.role, "admin"),
      eq(subscriptions.sessionVersion, sql<number>`coalesce(${users.sessionVersion}, 0)`)))
    .where(gt(subscriptions.expiresAt, now)).limit(250);
  const payload = JSON.stringify({ type, tag: `rapidy-admin-order-${orderId}` });
  for (let i = 0; i < entries.length; i += 15) {
    await Promise.all(entries.slice(i, i + 15).map(async ({ subscription }) => {
      const { endpoint, auth, p256dh } = subscription;
      if (!isWebPushEndpoint(endpoint)) {
        await removeSubscription(db, subscription);
        return;
      }
      try {
        await sendNotification({ endpoint, keys: { auth, p256dh } }, payload, {
          vapidDetails, TTL: 300, timeout: 5000, urgency: "high",
        });
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await removeSubscription(db, subscription);
        } else {
          console.warn("[Admin Web Push] Delivery failed", status ?? "transport");
        }
      }
    }));
  }
}
