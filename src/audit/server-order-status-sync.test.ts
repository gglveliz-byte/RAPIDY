import { describe, expect, it } from "vitest";
import {
  syncAllCommerceStatuses,
  syncCommerceStatuses,
} from "../../server/lib/order-status-sync";

type Recorded = { kind: "update" | "set" | "where"; value: unknown };
type Tx = Parameters<typeof syncAllCommerceStatuses>[0];

function fakeTx(recorded: Recorded[]): Tx {
  return {
    update(table: unknown) {
      recorded.push({ kind: "update", value: table });
      return {
        set(values: unknown) {
          recorded.push({ kind: "set", value: values });
          return {
            where(condition: unknown) {
              recorded.push({ kind: "where", value: condition });
              return Promise.resolve();
            },
          };
        },
      };
    },
  } as unknown as Tx;
}

const KITCHEN_STATUSES = [
  "pending_payment",
  "payment_rejected",
  "received",
  "accepted",
  "preparing",
  "ready_for_pickup",
  "cancelled",
];

describe("order-status-sync", () => {
  it("refleja todos los estados de cocina en order_commerce_status", async () => {
    for (const status of KITCHEN_STATUSES) {
      const recorded: Recorded[] = [];
      await syncAllCommerceStatuses(fakeTx(recorded), 42, status);
      expect(recorded.map((entry) => entry.kind)).toEqual(["update", "set", "where"]);
      expect(recorded[1]?.value).toMatchObject({ status, updatedAt: expect.any(Date) });
    }
  });

  it("no toca estados de reparto ni desconocidos", async () => {
    for (const status of ["driver_assigned", "picked_up", "on_the_way", "delivered", "desconocido"]) {
      const recorded: Recorded[] = [];
      await syncAllCommerceStatuses(fakeTx(recorded), 42, status);
      expect(recorded).toHaveLength(0);
    }
  });

  it("syncCommerceStatuses omite listas vacías y estados no aplicables", async () => {
    const emptyIds: Recorded[] = [];
    await syncCommerceStatuses(fakeTx(emptyIds), 42, [], "preparing");
    expect(emptyIds).toHaveLength(0);

    const nonKitchen: Recorded[] = [];
    await syncCommerceStatuses(fakeTx(nonKitchen), 42, [1, 2], "on_the_way");
    expect(nonKitchen).toHaveLength(0);

    const applied: Recorded[] = [];
    await syncCommerceStatuses(fakeTx(applied), 42, [1, 2], "ready_for_pickup");
    expect(applied.map((entry) => entry.kind)).toEqual(["update", "set", "where"]);
    expect(applied[1]?.value).toMatchObject({
      status: "ready_for_pickup",
      updatedAt: expect.any(Date),
    });
  });
});
