import { sendNotification } from "web-push";
import { and, eq, gt, lte, sql } from "drizzle-orm";
import { users } from "@db/schema";
import { adminWebPushSubscriptions as subscriptions } from "@db/admin-web-push-schema";
import { getDb } from "../queries/connection";

const vendorPaths = new Map([
  ["fcm.googleapis.com", /^\/fcm\/send\/[\w:-]+$/],
  ["updates.push.services.mozilla.com", /^\/wpush\/v2\/[\w-]+$/],
  ["web.push.apple.com", /^\/[^/]+$/],
]);

export function isWebPushEndpoint(value: string) {
  try {
    const u = new URL(value);
    return value.length <= 2048 && value === u.href && u.protocol === "https:" &&
      !u.port && !u.username && !u.password && !u.hash && !u.search &&
      !!vendorPaths.get(u.hostname)?.test(u.pathname);
  } catch { return false; }
}

export function getAdminPushKeys() {
  const publicKey = process.env.WEB_PUSH_VAPID_PUBLIC_KEY;
  const privateKey = process.env.WEB_PUSH_VAPID_PRIVATE_KEY;
  const subject = process.env.WEB_PUSH_VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject?.startsWith("mailto:")) return null;
  return { publicKey, privateKey, subject };
}

export async function sendAdminOrderPush(type: "new_transfer" | "new_cash_order", orderId: number) {
  const vapidDetails = getAdminPushKeys();
  if (!vapidDetails) return;
  const db = getDb();
  const now = new Date();
  await db.delete(subscriptions).where(lte(subscriptions.expiresAt, now));
  const entries = await db.select({ subscription: subscriptions }).from(subscriptions)
    .innerJoin(users, and(eq(users.id, subscriptions.userId), eq(users.role, "admin"),
      eq(subscriptions.sessionVersion, sql<number>`coalesce(${users.sessionVersion}, 0)`)))
    .where(gt(subscriptions.expiresAt, now)).limit(250);
  const payload = JSON.stringify({ type, tag: `rapidy-admin-order-${orderId}` });
  for (let i = 0; i < entries.length; i += 15) {
    await Promise.all(entries.slice(i, i + 15).map(async ({ subscription }) => {
      const { endpoint, auth, p256dh } = subscription;
      if (!isWebPushEndpoint(endpoint)) return;
      try {
        await sendNotification({ endpoint, keys: { auth, p256dh } }, payload, {
          vapidDetails, TTL: 300, timeout: 5000, urgency: "high",
        });
      } catch (error) {
        const status = (error as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) {
          await db.delete(subscriptions).where(and(eq(subscriptions.endpoint, endpoint),
            eq(subscriptions.sessionVersion, subscription.sessionVersion),
            eq(subscriptions.expiresAt, subscription.expiresAt)));
        } else {
          console.warn("[Admin Web Push] Delivery failed", status ?? "transport");
        }
      }
    }));
  }
}
