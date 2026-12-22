import { beforeEach, describe, expect, it, vi } from "vitest";
import { SQL } from "drizzle-orm";
import type { getDb } from "../queries/connection";
import type { TrpcContext } from "../context";
import { createRouter } from "../middleware";
import { adminOrdersProcedures } from "./orders-router";

const dbMock = vi.hoisted(() => ({ current: null as unknown }));

vi.mock("../queries/connection", () => ({
  getDb: () => dbMock.current,
}));
vi.mock("../events", () => ({ emit: vi.fn() }));

type Update = { table: unknown; values: Record<string, unknown> };
type FakeQuery = {
  from: () => FakeQuery;
  where: () => FakeQuery;
  for: () => FakeQuery;
  limit: () => FakeQuery;
  then: (resolve: (value: unknown) => void, reject: (reason: unknown) => void) => void;
};
type FakeTx = {
  select: () => FakeQuery;
  update: (table: unknown) => {
    set: (values: Record<string, unknown>) => { where: () => Promise<undefined> };
  };
};

function setupDatabase(selectResults: unknown[][], updates: Update[]) {
  const tx: FakeTx = {
    select() {
      const query: FakeQuery = {
        from() {
          return query;
        },
        where() {
          return query;
        },
        for() {
          return query;
        },
        limit() {
          return query;
        },
        then(resolve, reject) {
          Promise.resolve(selectResults.shift() ?? []).then(resolve, reject);
        },
      };
      return query;
    },
    update(table) {
      return {
        set(values) {
          updates.push({ table, values });
          return { where: async () => undefined };
        },
      };
    },
  };
  const db = {
    transaction: async (callback: (client: FakeTx) => Promise<unknown>) => callback(tx),
  };
  dbMock.current = db;
  return db as unknown as ReturnType<typeof getDb>;
}

const originalUpdatedAt = new Date("2026-01-02T03:04:05.000Z");
const adminContext: TrpcContext = {
  req: new Request("http://127.0.0.1/api/trpc/admin.toggleCommerceSettled"),
  resHeaders: new Headers(),
  admin: { id: 1, role: "admin" } as TrpcContext["admin"],
};

describe("admin settlement preserves orders.updatedAt", () => {
  beforeEach(() => {
    dbMock.current = null;
  });

  it("toggleCommerceSettled keeps the mutable updatedAt unchanged", async () => {
    const updates: Update[] = [];
    setupDatabase(
      [
        [{ id: 10, status: "delivered", updatedAt: originalUpdatedAt }],
        [{ orderId: 10, commerceId: 1, settledAt: null }],
        [{ orderId: 10, commerceId: 1, settledAt: new Date() }],
      ],
      updates,
    );
    const router = createRouter(adminOrdersProcedures);
    const caller = router.createCaller(adminContext);
    await caller.toggleCommerceSettled({ id: 10, commerceId: 1 });

    const orderUpdate = updates.find((entry) => entry.values.commerceSettled === true);
    expect(orderUpdate).toBeDefined();
    // Debe ser una expresión SQL que conserve el valor exacto de la columna;
    // un Date nuevo o un parámetro JS perdería precisión/reescribiría la fecha.
    expect(orderUpdate?.values.updatedAt).toBeInstanceOf(SQL);
  });

  it("toggleDriverSettled keeps the mutable updatedAt unchanged", async () => {
    const updates: Update[] = [];
    setupDatabase(
      [
        [{ id: 10, status: "delivered", driverSettled: false, updatedAt: originalUpdatedAt }],
        [],
      ],
      updates,
    );
    const router = createRouter(adminOrdersProcedures);
    const caller = router.createCaller(adminContext);
    await caller.toggleDriverSettled({ id: 10 });

    const orderUpdate = updates.find((entry) => entry.values.driverSettled === true);
    expect(orderUpdate).toBeDefined();
    expect(orderUpdate?.values.updatedAt).toBeInstanceOf(SQL);
  });
});
