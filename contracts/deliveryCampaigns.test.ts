import { describe, expect, it } from "vitest";
import { chooseDeliveryCampaign } from "./deliveryCampaigns";

const date = (hour: number) => new Date(Date.UTC(2027, 0, 1, hour));
const zero = { id: 1, amountCents: 100, createdAt: date(2), startsAt: date(1), endsAt: date(5), stoppedAt: null, zone: null };
const local = {
  ...zero, id: 2, amountCents: 300,
  zone: { southWest: { lat: -2, lng: -80 }, northEast: { lat: -1, lng: -79 } },
};

describe("Qualifying delivery campaigns", () => {
  it("matches inside the destination rectangle; missing or outside destination does not earn a zoned bonus", () => {
    expect(chooseDeliveryCampaign([local], date(3), { lat: -1, lng: -80 })?.id).toBe(2);
    expect(chooseDeliveryCampaign([local], date(3), { lat: -3, lng: -80 })).toBeUndefined();
    expect(chooseDeliveryCampaign([local], date(3), null)).toBeUndefined();
    expect(chooseDeliveryCampaign([local, zero], date(3), null)?.id).toBe(1);
  });
  it("never backdates; start inclusive, end and stop exclusive", () => {
    expect(chooseDeliveryCampaign([zero], date(1), null)).toBeUndefined();
    expect(chooseDeliveryCampaign([zero], date(2), null)?.id).toBe(1);
    expect(chooseDeliveryCampaign([zero], date(5), null)).toBeUndefined();
    expect(chooseDeliveryCampaign([{ ...zero, stoppedAt: date(3) }], date(3), null)).toBeUndefined();
  });
  it("chooses highest bonus exactly once, using older id for ties", () => {
    expect(chooseDeliveryCampaign([{ ...local, id: 3 }, zero, local], date(3), { lat: -1.5, lng: -79.5 })?.id).toBe(2);
  });
});
