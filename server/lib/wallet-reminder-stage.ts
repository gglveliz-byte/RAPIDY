export function walletReminderStage(status: { debtCents: number; debtDueAt: string | null; ordersBlocked: boolean }, now: Date): "soon" | "overdue" | null {
  if (status.debtCents <= 0 || !status.debtDueAt) return null;
  const left = Date.parse(status.debtDueAt) - now.getTime();
  if (!Number.isFinite(left)) return null;
  if (left <= 0) return status.ordersBlocked ? "overdue" : null;
  if (left <= 24 * 60 * 60_000) return "soon";
  return null;
}
