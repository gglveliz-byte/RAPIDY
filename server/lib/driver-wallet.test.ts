import { expect, it } from "vitest";
import { cents, debtRules } from "./driver-wallet";
const at = (value: string) => new Date(value);
const entry = (value: string, amountCents: number) => ({ createdAt: at(value), amountCents });
it("starts eight hours at $10, ignores further accrual for the deadline and frees new orders below $10", () => {
  const policy = { daily:false, thresholdCents:1000, graceHours:8 };
  const debts = [entry("2026-12-31T15:00:00Z",999)];
  const check=(now:string,paid=0)=>debtRules(debts,paid,policy,at(now));
  expect(check("2026-12-31T16:00:00Z").debtDueAt).toBeNull();
  debts.push(entry("2026-12-31T17:00:00Z",1));
  expect(check("2026-12-31T17:00:00Z").debtDueAt).toBe("2027-01-01T01:00:00.000Z");
  debts.push(entry("2026-12-31T18:00:00Z",100));
  expect(check("2027-01-01T00:59:59.999Z").ordersBlocked).toBe(false);
  expect(check("2027-01-01T01:00:00Z").ordersBlocked).toBe(true);
  expect(check("2027-01-01T01:00:01Z",101)).toMatchObject({ordersBlocked:false,withdrawalFrozen:true});
});
it("converts decimal USD amounts deterministically", () => {
  expect(cents("0.10") + cents("0.20")).toBe(30);
  expect(cents("1.8")).toBe(180);
  expect(() => cents("-1")).toThrow();
});
it("triggers on threshold plus grace, and FIFO payment resets when below threshold", () => {
  const debts = [entry("2026-12-14T17:00:00Z", 600), entry("2026-12-14T18:00:00Z", 400)];
  const policy = { daily: false, thresholdCents: 1000, graceHours: 2 };
  expect(debtRules(debts, 0, policy, at("2026-12-14T19:59:59Z")).ordersBlocked).toBe(false);
  expect(debtRules(debts, 0, policy, at("2026-12-14T20:00:00Z")).ordersBlocked).toBe(true);
  expect(debtRules(debts, 1, policy, at("2026-12-14T22:00:00Z"))).toMatchObject({
    debtCents: 999, ordersBlocked: false, withdrawalFrozen: true,
  });
});
it("starts daily grace at midnight Ecuador and clears on confirmed payments only", () => {
  const debts = [entry("2026-12-14T18:30:00Z", 600), entry("2026-12-15T10:00:00Z", 400)];
  const policy = { daily: true, thresholdCents: 0, graceHours: 1 };
  const now = at("2026-12-15T06:00:00Z");
  expect(debtRules(debts, 0, policy, now)).toMatchObject({ ordersBlocked: true, debtDueAt: "2026-12-15T06:00:00.000Z" });
  expect(debtRules(debts, 600, policy, now)).toMatchObject({ debtCents: 400, ordersBlocked: false });
  expect(debtRules(debts, 1000, policy, now)).toMatchObject({ debtCents: 0, ordersBlocked: false, withdrawalFrozen: false });
});
