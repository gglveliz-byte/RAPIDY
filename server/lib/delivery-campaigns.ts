import { and, gt, isNull, lte, or } from "drizzle-orm";
import { deliveryCampaigns, driverEarnings, type orders } from "@db/schema";
import { chooseDeliveryCampaign } from "@contracts/deliveryCampaigns";
import { guayaquilDateKey } from "./dates";
import { creditWalletBonus, walletEnabled } from "./driver-wallet";
import type { getDb } from "../queries/connection";

type Transaction = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

/** Call only inside the locked delivery transition and after the base wallet posting. */
export async function awardDeliveryCampaignBonus(tx: Transaction, input: {
  order: Pick<typeof orders.$inferSelect, "id" | "deliveryLat" | "deliveryLng">;
  driverId: number;
  deliveredAt: Date;
}) {
  if (!walletEnabled()) return;
  const { order, driverId, deliveredAt } = input;
  const candidates = await tx.select().from(deliveryCampaigns).where(and(
    lte(deliveryCampaigns.startsAt, deliveredAt),
    gt(deliveryCampaigns.endsAt, deliveredAt),
    lte(deliveryCampaigns.createdAt, deliveredAt),
    or(isNull(deliveryCampaigns.stoppedAt), gt(deliveryCampaigns.stoppedAt, deliveredAt)),
  ));
  const point = order.deliveryLat == null || order.deliveryLng == null ? null : {
    lat: Number(order.deliveryLat), lng: Number(order.deliveryLng),
  };
  const campaign = chooseDeliveryCampaign(candidates, deliveredAt, point);
  if (!campaign) return;
  const [awarded] = await tx.insert(driverEarnings).values({
    driverId, orderId: order.id, type: "bonus",
    amount: (campaign.amountCents / 100).toFixed(2), date: guayaquilDateKey(deliveredAt),
  }).onConflictDoNothing({ target: [driverEarnings.orderId, driverEarnings.type] })
    .returning({ id: driverEarnings.id });
  if (!awarded) return;
  await creditWalletBonus(tx, { driverId, orderId: order.id, campaignId: campaign.id, amountCents: campaign.amountCents });
}
