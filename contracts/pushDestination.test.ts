import { describe, expect, it } from "vitest";
import { pushDestination } from "./pushDestination";

describe("navigation from Rapidy push", () => {
  it.each([
    ["customer", "chat_message", "/chat/204"],
    ["driver", "chat_message", "/driver/chat/204"],
    ["customer", "status_update", "/order/204"],
    ["driver", "new_available", "/driver/order/204"],
    ["merchant", "new_order", "/commerce/orders"],
  ] as const)("routes %s %s", (role, type, destination) => {
    expect(pushDestination(role, { type, orderId: "204" })).toBe(destination);
  });
  it("ignores malformed payloads and foreign events", () => {
    expect(pushDestination("driver", { type: "new_available", orderId: "204/../" })).toBeNull();
    expect(pushDestination("customer", { type: "new_available", orderId: 204 })).toBeNull();
    expect(pushDestination("customer", { type: "status_update", orderId: "9999999999999999" })).toBeNull();
  });
});

 it("routes only drivers to their wallet with a generic reminder", () => {
   expect(pushDestination("driver", { type: "wallet_reminder" })).toBe("/driver/wallet");
   expect(pushDestination("customer", { type: "wallet_reminder" })).toBeNull();
   expect(pushDestination("merchant", { type: "wallet_reminder" })).toBeNull();
 });
