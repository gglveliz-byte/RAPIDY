import type { DeliveryPoint } from "./serviceZones";

type Candidate = {
  id: number;
  amountCents: number;
  startsAt: Date;
  endsAt: Date;
  createdAt: Date;
  stoppedAt: Date | null;
  zone: { southWest: DeliveryPoint; northEast: DeliveryPoint } | null;
};

export function chooseDeliveryCampaign<T extends Candidate>(
  campaigns: T[], deliveredAt: Date, point: DeliveryPoint | null,
): T | undefined {
  const time = deliveredAt.getTime();
  if (!Number.isFinite(time)) return undefined;
  return campaigns.filter((c) => {
    if (c.amountCents < 1 || time < c.createdAt.getTime() || time < c.startsAt.getTime()
      || time >= c.endsAt.getTime() || (c.stoppedAt && time >= c.stoppedAt.getTime())) return false;
    if (!c.zone) return true;
    if (!point || !Number.isFinite(point.lat) || !Number.isFinite(point.lng)) return false;
    return point.lat >= c.zone.southWest.lat && point.lat <= c.zone.northEast.lat &&
      point.lng >= c.zone.southWest.lng && point.lng <= c.zone.northEast.lng;
  }).sort((a, b) => b.amountCents - a.amountCents || a.id - b.id)[0];
}
