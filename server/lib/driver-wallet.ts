import { TRPCError } from "@trpc/server";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { appSettings, driverEarnings, walletEntries, walletRequests, type orders } from "@db/schema";
import { getDb } from "../queries/connection";

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type Db = Tx | ReturnType<typeof getDb>;
export function walletEnabled() { return process.env.RAPIDY_WALLET_ENABLED === "true"; }
export function requireWallet() {
  if (!walletEnabled()) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "La billetera no está habilitada." });
}
export function lockWallet(tx: Tx, driverId: number) {
  return tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${"rapidy-driver-wallet:" + driverId}, 0))`);
}

export function cents(value: string | null) {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(value ?? "0");
  if (!m) throw new Error("Cantidad inválida");
  const amount = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0"));
  if (!Number.isSafeInteger(amount)) throw new Error("Cantidad fuera de rango");
  return amount;
}
export async function accrueDeliveryWallet(tx: Tx, order: typeof orders.$inferSelect, driverId: number, deliveredAt: Date) {
  if (!walletEnabled()) return;
  await lockWallet(tx, driverId);
  const [earning] = await tx.select({ amount: driverEarnings.amount }).from(driverEarnings)
    .where(and(eq(driverEarnings.orderId, order.id), eq(driverEarnings.driverId, driverId), eq(driverEarnings.type, "delivery_fee")));
  if (!earning) throw new Error("Falta la ganancia del pedido entregado");
  const isCash = order.paymentMethod === "cash";
  const amountCents = isCash ? cents(order.deliveryFee) - cents(earning.amount) : cents(earning.amount);
  if (amountCents > 0) await tx.insert(walletEntries).values({
    sourceKey: `delivery:${order.id}`, orderId: order.id, driverId, bucket: isCash ? "debt" : "earnings",
    amountCents, createdAt: deliveredAt,
  }).onConflictDoNothing();
}
export async function creditWalletBonus(tx: Tx, input: { driverId: number; orderId: number; campaignId: string | number; amountCents: number }) {
  if (!walletEnabled()) return;
  await lockWallet(tx, input.driverId);
  await tx.insert(walletEntries).values({
    sourceKey: `bonus:${input.campaignId}:${input.orderId}`, driverId: input.driverId,
    orderId: input.orderId, bucket: "earnings", amountCents: input.amountCents,
  }).onConflictDoNothing();
}

function boundedInt(value: string | null | undefined, max: number, fallback: number) {
  if (!value || !/^\d+$/.test(value)) return fallback;
  return Math.min(Number(value), max);
}
export async function walletPolicy(db: Db) {
  const keys = ["wallet_debt_threshold_cents", "wallet_debt_daily", "wallet_debt_grace_hours", "wallet_debt_bank_details"];
  const rows = await db.select({ key: appSettings.key, value: appSettings.value })
    .from(appSettings).where(inArray(appSettings.key, keys));
  const settings = new Map(rows.map((r) => [r.key, r.value]));
  return {
    thresholdCents: boundedInt(settings.get(keys[0]), 10_000_000, 0),
    daily: settings.get(keys[1]) === "true",
    graceHours: boundedInt(settings.get(keys[2]), 168, 8),
    platformBankDetails: settings.get(keys[3]) ?? "",
  };
}
export function debtRules(entries: { createdAt: Date; amountCents: number }[], paid: number,
  policy: Pick<Awaited<ReturnType<typeof walletPolicy>>, "thresholdCents" | "daily" | "graceHours">, now = new Date()) {
  let remainingPaid = paid, outstanding = 0, oldest: Date | undefined, thresholdStart: Date | undefined;
  for (const entry of entries) {
    const applied = Math.min(remainingPaid, entry.amountCents);
    remainingPaid -= applied;
    const left = entry.amountCents - applied;
    if (!left) continue;
    outstanding += left;
    oldest ??= entry.createdAt;
    if (policy.thresholdCents > 0 && outstanding >= policy.thresholdCents) thresholdStart ??= entry.createdAt;
  }
  const grace = policy.graceHours * 3_600_000;
  const utcMinusFive = 5 * 3_600_000;
  const day = 24 * 3_600_000;
  const dailyDue = policy.daily && oldest
    ? (Math.floor((oldest.getTime() - utcMinusFive) / day) + 1) * day + utcMinusFive : Infinity;
  const due = Math.min(dailyDue, thresholdStart?.getTime() ?? Infinity);
  return { debtCents: outstanding, debtDueAt: Number.isFinite(due) ? new Date(due + grace).toISOString() : null, withdrawalFrozen: outstanding > 0, ordersBlocked: now.getTime() >= due + grace };
}
export async function walletBalance(db: Db, driverId: number, now = new Date()) {
  const entries = await db.select().from(walletEntries).where(eq(walletEntries.driverId, driverId))
    .orderBy(asc(walletEntries.createdAt), asc(walletEntries.sourceKey));
  const totals = await db.select({ kind: walletRequests.kind, status: walletRequests.status,
    amountCents: sql<number>`coalesce(sum(${walletRequests.amountCents}),0)`.mapWith(Number) })
    .from(walletRequests).where(and(eq(walletRequests.driverId, driverId), inArray(walletRequests.status, ["pending", "confirmed"])))
    .groupBy(walletRequests.kind, walletRequests.status);
  const amount = (kind: typeof walletRequests.$inferSelect.kind, status: typeof walletRequests.$inferSelect.status) =>
    totals.find(r => r.kind === kind && r.status === status)?.amountCents ?? 0;
  const policy = await walletPolicy(db);
  const reservedCents = amount("withdrawal", "pending");
  const paidCents = amount("withdrawal", "confirmed");
  const earnings = entries.filter(e => e.bucket === "earnings").reduce((sum, e) => sum + e.amountCents, 0);
  return {
    ...debtRules(entries.filter(e => e.bucket === "debt"), amount("debt_payment", "confirmed"), policy, now),
    availableCents: Math.max(0, earnings - reservedCents - paidCents), reservedCents, paidCents,
    pendingDebtCents: amount("debt_payment", "pending"), platformBankDetails: policy.platformBankDetails,
  };
}
export const pauseKey = (id:number) => "driver-orders-paused:"+id;
export async function newOrderAccess(db:Db, driverId:number) {
  const [pause]=await db.select({value:appSettings.value}).from(appSettings)
    .where(eq(appSettings.key,pauseKey(driverId))).limit(1);
  const balance = walletEnabled() ? await walletBalance(db, driverId) : null;
  return {
    manual: pause?.value === "true",
    overdue: balance?.ordersBlocked ?? false,
    debtDueAt: balance?.debtDueAt ?? null,
    debtCents: balance?.debtCents ?? 0,
  };
}
export async function assertWalletCanAccept(tx: Tx, driverId: number) {
  await lockWallet(tx, driverId);
  const access=await newOrderAccess(tx,driverId);
  if(access.manual) throw new TRPCError({
    code:"PRECONDITION_FAILED",message:"Administración pausó tus pedidos nuevos. Contacta a soporte.",
  });
  if (access.overdue) throw new TRPCError({
    code: "PRECONDITION_FAILED", message: "Tienes un saldo vencido con RAPIDY. Ve a Billetera para reportar el pago.",
  });
}

export async function walletDebtStatus(db: Db, driverId: number, now = new Date()) {
  const { debtCents, debtDueAt, ordersBlocked } = await walletBalance(db, driverId, now);
  return { debtCents, debtDueAt, ordersBlocked };
}
