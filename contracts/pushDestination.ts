type Role = "customer" | "driver" | "merchant";

export function pushDestination(role: Role, payload: unknown): string | null {
  if (!payload || typeof payload !== "object") return null;
  const { type, orderId } = payload as { type?: unknown; orderId?: unknown };
  if (type === "wallet_reminder") return role === "driver" ? "/driver/wallet" : null;
  if (typeof orderId !== "number" && (typeof orderId !== "string" || !/^\d+$/.test(orderId))) return null;
  const id = Number(orderId);
  if (!Number.isSafeInteger(id) || id < 1) return null;
  if (role === "merchant") return type === "new_order" ? "/commerce/orders" : null;
  if (role === "driver") {
    if (type === "chat_message") return `/driver/chat/${id}`;
    if (type === "new_available" || type === "order_assigned") return `/driver/order/${id}`;
    return null;
  }
  if (type === "chat_message") return `/chat/${id}`;
  if (type === "status_update" || type === "commerce_ready") return `/order/${id}`;
  return null;
}
