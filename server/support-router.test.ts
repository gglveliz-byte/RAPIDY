import { afterAll, describe, expect, it } from "vitest";
import { supportRouter } from "./support-router";
import { closeDb } from "./queries/connection";
import type { TrpcContext } from "./context";

const context: TrpcContext = { req: new Request("http://127.0.0.1"), resHeaders: new Headers() };
const caller = (role: "customer" | "driver" | "merchant" | "admin", id: number) =>
  supportRouter.createCaller({ ...context, [role]: { id, role } });
const input = { role: "customer" as const, subject: "Pedido QA", message: "Mensaje interno de prueba." };

describe("RAPIDY support role checks", () => {
  it("unauthenticated and mismatched roles do not get requester or admin access", async () => {
    await expect(supportRouter.createCaller(context).mine({ role: "customer" })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
    await expect(caller("driver", 1).mine({ role: "customer" })).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(caller("merchant", 1).queue({ resolved: false })).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });
});

describe.skipIf(process.env.RAPIDY_SUPPORT_LOCAL_TEST !== "1")("RAPIDY support isolated PostgreSQL", () => {
  afterAll(closeDb);
  it("submits one ticket, isolates roles and owners, and returns the admin response once", async () => {
    const url = new URL(process.env.DATABASE_URL || "");
    expect(url.hostname).toBe("127.0.0.1");
    expect(url.pathname).toBe("/rapidy_support_test");
    const ownerId = Math.floor(Math.random() * 1_000_000_000);
    const owner = caller("customer", ownerId);
    const admin = caller("admin", 1);
    const { id } = await owner.create(input);
    expect(await owner.mine({ role: "customer" })).toMatchObject([{ id, reply: null }]);
    expect(await caller("customer", ownerId + 1).mine({ role: "customer" })).toEqual([]);
    expect(await caller("driver", ownerId).mine({ role: "driver" })).toEqual([]);
    expect((await admin.queue({ resolved: false })).some((entry) => entry.id === id)).toBe(true);
    await Promise.allSettled([admin.resolve({ id, reply: "Respuesta QA." }), admin.resolve({ id, reply: "Respuesta QA." })])
      .then((outcomes) => expect(outcomes.map((outcome) => outcome.status).sort()).toEqual(["fulfilled", "rejected"]));
    expect(await owner.mine({ role: "customer" })).toMatchObject([{ id, reply: "Respuesta QA.", resolvedAt: expect.any(Date) }]);
  });
});
