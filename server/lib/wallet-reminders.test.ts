import { afterEach, describe, expect, it, vi } from "vitest";
import { runWalletRemindersOnce, startWalletReminders } from "./wallet-reminders";

describe("wallet reminders single-pass runner", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns disabled without touching the database when the wallet feature is off", async () => {
    vi.stubEnv("RAPIDY_WALLET_ENABLED", "false");
    await expect(runWalletRemindersOnce()).resolves.toEqual({
      enabled: false,
      debtorsChecked: 0,
      pushSent: 0,
      whatsappSent: 0,
    });
  });

  it("returns an empty enabled summary when no delivery channel is configured", async () => {
    vi.stubEnv("RAPIDY_WALLET_ENABLED", "true");
    vi.stubEnv("RAPIDY_WALLET_PUSH_ENABLED", "false");
    vi.stubEnv("RAPIDY_WALLET_WHATSAPP_ENABLED", "false");
    await expect(runWalletRemindersOnce()).resolves.toEqual({
      enabled: true,
      debtorsChecked: 0,
      pushSent: 0,
      whatsappSent: 0,
    });
  });

  it("does not schedule timers when wallet is disabled", () => {
    vi.stubEnv("RAPIDY_WALLET_ENABLED", "false");
    const stop = startWalletReminders();
    expect(typeof stop).toBe("function");
    expect(() => stop()).not.toThrow();
  });
});
