import { and, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { supportTickets } from "@db/schema";
import type { TrpcContext } from "./context";
import { adminQuery, createRouter, participantQuery } from "./middleware";
import { getDb } from "./queries/connection";

const roles = z.enum(["customer", "driver", "merchant"]);
function requester(ctx: TrpcContext, role: z.infer<typeof roles>) {
  const identity = ctx[role];
  if (!identity) throw new TRPCError({ code: "FORBIDDEN", message: "No tienes acceso a este perfil." });
  return identity.id;
}

export const supportRouter = createRouter({
  mine: participantQuery.input(z.object({ role: roles })).query(async ({ ctx, input }) => {
    const requesterId = requester(ctx, input.role);
    return getDb().select().from(supportTickets)
      .where(and(eq(supportTickets.role, input.role), eq(supportTickets.requesterId, requesterId)))
      .orderBy(desc(supportTickets.id)).limit(50);
  }),
  create: participantQuery.input(z.object({
    role: roles,
    subject: z.string().trim().min(3).max(120),
    message: z.string().trim().min(10).max(2000),
  })).mutation(async ({ ctx, input }) => {
    const requesterId = requester(ctx, input.role);
    return getDb().transaction(async (tx) => {
      const key = `support:${input.role}:${requesterId}`;
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${key}))`);
      const recent = await tx.select({ id: supportTickets.id }).from(supportTickets).where(and(
        eq(supportTickets.role, input.role),
        eq(supportTickets.requesterId, requesterId),
        gte(supportTickets.createdAt, new Date(Date.now() - 60 * 60 * 1_000)),
      )).limit(5);
      if (recent.length >= 5) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Ya enviaste cinco solicitudes esta hora. Intenta más tarde." });
      const [ticket] = await tx.insert(supportTickets).values({ ...input, requesterId }).returning({ id: supportTickets.id });
      return ticket;
    });
  }),
  queue: adminQuery.input(z.object({ resolved: z.boolean(), before: z.number().int().positive().optional() }))
    .query(({ input }) => getDb().select().from(supportTickets).where(and(
      input.resolved ? sql`${supportTickets.resolvedAt} is not null` : isNull(supportTickets.resolvedAt),
      input.before ? sql`${supportTickets.id} < ${input.before}` : undefined,
    )).orderBy(desc(supportTickets.id)).limit(51)),
  resolve: adminQuery.input(z.object({
    id: z.number().int().positive(), reply: z.string().trim().min(3).max(2000),
  })).mutation(async ({ input }) => {
    const [ticket] = await getDb().update(supportTickets).set({ reply: input.reply, resolvedAt: new Date() })
      .where(and(eq(supportTickets.id, input.id), isNull(supportTickets.resolvedAt)))
      .returning({ id: supportTickets.id });
    if (!ticket) throw new TRPCError({ code: "CONFLICT", message: "La solicitud ya fue atendida o no existe." });
    return ticket;
  }),
});
