import { and, eq, gt } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { adminWebPushSubscriptions as subscriptions } from "@db/admin-web-push-schema";
import { getDb } from "../queries/connection";
import { adminQuery } from "../middleware";
import { getAdminPushKeys, isWebPushEndpoint } from "../lib/admin-web-push";

const endpoint = z.string().refine(isWebPushEndpoint, "Proveedor de notificaciones no compatible");
const isBrowserKey = (value: string, size: number) =>
  /^[\w-]+$/.test(value) && Buffer.from(value, "base64url").length === size;

export const adminWebPushProcedures = {
  webPushConfig: adminQuery.query(() => ({ publicKey: getAdminPushKeys()?.publicKey ?? null })),
  webPushStatus: adminQuery.input(z.object({ endpoint })).query(async ({ ctx, input }) => {
    if (!getAdminPushKeys()) return { enabled: false };
    const [row] = await getDb().select({ endpoint: subscriptions.endpoint }).from(subscriptions)
      .where(and(eq(subscriptions.endpoint, input.endpoint),
        eq(subscriptions.userId, ctx.admin.id),
        eq(subscriptions.sessionVersion, ctx.admin.sessionVersion ?? 0),
        gt(subscriptions.expiresAt, new Date())));
    return { enabled: !!row };
  }),
  webPushSubscribe: adminQuery.input(z.object({
    endpoint,
    auth: z.string().max(24).refine(value => isBrowserKey(value, 16)),
    p256dh: z.string().max(88).refine(value => isBrowserKey(value, 65)),
  })).mutation(async ({ ctx, input }) => {
    if (!getAdminPushKeys()) throw new TRPCError({ code: "PRECONDITION_FAILED" });
    const db = getDb();
    const row = {
      ...input, userId: ctx.admin.id, sessionVersion: ctx.admin.sessionVersion ?? 0,
      expiresAt: new Date(Date.now() + 30 * 86_400_000),
    };
    await db.insert(subscriptions).values(row).onConflictDoUpdate({
      target: subscriptions.endpoint, set: row,
    });
    return { ok: true };
  }),
  webPushUnsubscribe: adminQuery.input(z.object({ endpoint })).mutation(async ({ ctx, input }) => {
    await getDb().delete(subscriptions).where(and(
      eq(subscriptions.userId, ctx.admin.id), eq(subscriptions.endpoint, input.endpoint),
    ));
    return { ok: true };
  }),
};
