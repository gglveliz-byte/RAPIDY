import { TRPCError } from "@trpc/server";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { deliveryCampaigns } from "@db/schema";
import { adminQuery, createRouter } from "../middleware";
import { getDb } from "../queries/connection";
import { readServiceZones } from "../lib/service-zones";
import { walletEnabled } from "../lib/driver-wallet";

export const deliveryCampaignRouter = createRouter({
  list: adminQuery.query(async () => ({
    walletEnabled: walletEnabled(),
    campaigns: await getDb().select().from(deliveryCampaigns).orderBy(desc(deliveryCampaigns.id)).limit(100),
  })),
  create: adminQuery.input(z.object({
    name: z.string().trim().min(2).max(80),
    amountCents: z.number().int().min(1).max(100_000),
    startsAt: z.string().datetime(),
    endsAt: z.string().datetime(),
    zoneId: z.string().uuid().optional(),
  })).mutation(async ({ input, ctx }) => {
    if (!walletEnabled()) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Activa la billetera antes de programar incentivos." });
    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(input.endsAt);
    if (endsAt <= startsAt || endsAt.getTime() <= Date.now()) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "La fecha de fin debe ser futura y posterior al inicio." });
    }
    const eligibleZone = input.zoneId
      ? (await readServiceZones()).find((zone) => zone.id === input.zoneId)
      : null;
    if (input.zoneId && !eligibleZone) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "El sector elegido ya no existe." });
    }
    const [campaign] = await getDb().insert(deliveryCampaigns).values({
      // Match the millisecond precision of deliveredAt, including same-tick deliveries.
      createdAt: new Date(),
      name: input.name, amountCents: input.amountCents, startsAt, endsAt, createdBy: ctx.admin.id,
      zone: eligibleZone ? {
        id: eligibleZone.id, name: eligibleZone.name,
        southWest: eligibleZone.southWest, northEast: eligibleZone.northEast,
      } : null,
    }).returning({ id: deliveryCampaigns.id });
    return campaign;
  }),
  stop: adminQuery.input(z.object({ id: z.number().int().positive() })).mutation(async ({ input }) => {
    const now = new Date();
    const [campaign] = await getDb().update(deliveryCampaigns).set({ stoppedAt: now }).where(and(
      eq(deliveryCampaigns.id, input.id), isNull(deliveryCampaigns.stoppedAt), gt(deliveryCampaigns.endsAt, now),
    )).returning({ id: deliveryCampaigns.id });
    if (!campaign) throw new TRPCError({ code: "CONFLICT", message: "La campaña terminó o ya fue detenida." });
    return campaign;
  }),
});
