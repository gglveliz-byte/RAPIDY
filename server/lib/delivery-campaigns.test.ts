import { afterAll, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { customers, drivers, driverEarnings, orders, users, walletEntries } from "@db/schema";
import { deliveryCampaignRouter } from "../admin/delivery-campaigns-router";
import { closeDb, getDb } from "../queries/connection";
import { awardDeliveryCampaignBonus } from "./delivery-campaigns";

it("does not expose campaign administration to unauthenticated accounts", async () => {
  const caller = deliveryCampaignRouter.createCaller({ req: new Request("http://127.0.0.1"), resHeaders: new Headers() });
  await expect(caller.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
});

it.skipIf(process.env.RAPIDY_CAMPAIGN_LOCAL_TEST !== "1")("stores exactly one largest bonus in both legacy earnings and wallet", async () => {
  const url = new URL(process.env.DATABASE_URL || "");
  expect(url.hostname).toBe("127.0.0.1");
  expect(url.pathname).toBe("/rapidy_campaign_test");
  const db = getDb();
  vi.stubEnv("RAPIDY_WALLET_ENABLED", "false");
  try {
    const [admin] = await db.insert(users).values({ unionId: "qa-campaign", role: "admin" }).returning();
    const caller = deliveryCampaignRouter.createCaller({ req: new Request("http://127.0.0.1"), resHeaders: new Headers(), admin });
    const now = Date.now();
    const start = new Date(now - 5_000).toISOString();
    const end = new Date(now + 60_000).toISOString();
    await expect(caller.create({ name: "Prueba apagada", amountCents: 100, startsAt: start, endsAt: end })).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
    vi.stubEnv("RAPIDY_WALLET_ENABLED", "true");
    const [customer] = await db.insert(customers).values({ firstName: "QA", lastName: "Campaña", phone: "+12025550192", address: "Calle de prueba" }).returning();
    const [driver] = await db.insert(drivers).values({ name: "QA Campaña", phone: "+12025550193" }).returning();
    const [order] = await db.insert(orders).values({ customerId: customer.id, driverId: driver.id,
      subtotal: "10", total: "12.50", deliveryAddress: "Destino ficticio" }).returning();
    await caller.create({ name: "Bono A", amountCents: 110, startsAt: start, endsAt: end });
    const high = await caller.create({ name: "Bono B", amountCents: 275, startsAt: start, endsAt: end });
    await db.transaction(async (tx) => {
      const deliveredAt = new Date();
      const award = { order, driverId: driver.id, deliveredAt };
      await awardDeliveryCampaignBonus(tx, award);
      await awardDeliveryCampaignBonus(tx, award);
    });
    expect(await db.select().from(driverEarnings).where(and(eq(driverEarnings.orderId, order.id), eq(driverEarnings.type, "bonus")))).toMatchObject([{ amount: "2.75" }]);
    expect(await db.select().from(walletEntries).where(eq(walletEntries.orderId, order.id))).toMatchObject([
      { sourceKey: `bonus:${high.id}:${order.id}`, amountCents: 275, bucket: "earnings" },
    ]);
    await caller.stop(high);
    await expect(caller.stop(high)).rejects.toMatchObject({ code: "CONFLICT" });
  } finally { vi.unstubAllEnvs(); }
});
afterAll(closeDb);
