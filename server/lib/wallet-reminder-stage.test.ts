import { describe, it, expect } from "vitest";
import { walletReminderStage } from "./wallet-reminder-stage";
const now = new Date("2027-01-01T20:00:00Z");
describe("wallet reminders", () => {
  it("only warns about existing debt with a deadline in the next day", () => {
    expect(walletReminderStage({ debtCents: 500, debtDueAt: "2027-01-02T20:00:00Z", ordersBlocked: false }, now)).toBe("soon");
    expect(walletReminderStage({ debtCents: 500, debtDueAt: "2027-01-02T20:00:01Z", ordersBlocked: false }, now)).toBeNull();
    expect(walletReminderStage({ debtCents: 0, debtDueAt: "2027-01-02T20:00:00Z", ordersBlocked: false }, now)).toBeNull();
  });
  it("marks a debt overdue only when the admission block actually applies", () => {
    expect(walletReminderStage({ debtCents: 500, debtDueAt: "2027-01-01T20:00:00Z", ordersBlocked: true }, now)).toBe("overdue");
    expect(walletReminderStage({ debtCents: 500, debtDueAt: "2027-01-01T20:00:00Z", ordersBlocked: false }, now)).toBeNull();
  });
});
