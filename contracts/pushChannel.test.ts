import { describe, expect, it } from "vitest";
import { resolvePushToken, storePushToken } from "./pushChannel";

describe("Android push compatibility", () => {
  const token = "firebase:test_123";
  it("only uses the versioned sound for registrations with the native channel", () => {
    expect(resolvePushToken(storePushToken(token, true))).toEqual({
      token, channelId: "rapidy_alerts_v2", sound: "rapidy_alert",
    });
  });
  it("preserves the old channel for old Android, other clients and existing tokens", () => {
    expect(storePushToken(token, false)).toBe(token);
    expect(resolvePushToken(token)).toEqual({
      token, channelId: "default_channel", sound: "default",
    });
  });
});
