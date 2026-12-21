import { TRPCError } from "@trpc/server";
import { and, eq, inArray, sql } from "drizzle-orm";
import { drivers, orders } from "@db/schema";
import { getDb } from "../queries/connection";

type Tx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];

/** Estados en los que un pedido ocupa al repartidor. */
export const ACTIVE_DRIVER_ORDER_STATUSES = [
  "driver_assigned",
  "ready_for_pickup",
  "picked_up",
  "on_the_way",
] as const;

export async function driverHasOtherActiveOrders(
  tx: Tx,
  driverId: number,
  excludeOrderId?: number,
): Promise<boolean> {
  const conditions = [
    eq(orders.driverId, driverId),
    inArray(orders.status, [...ACTIVE_DRIVER_ORDER_STATUSES]),
  ];
  if (excludeOrderId !== undefined) {
    conditions.push(sql`${orders.id} <> ${excludeOrderId}`);
  }
  const rows = await tx
    .select({ id: orders.id })
    .from(orders)
    .where(and(...conditions))
    .limit(1);
  return rows.length > 0;
}

export async function releaseDriverIfIdle(
  tx: Tx,
  driverId: number,
  excludeOrderId: number,
): Promise<void> {
  if (await driverHasOtherActiveOrders(tx, driverId, excludeOrderId)) return;
  await tx
    .update(drivers)
    .set({ status: "online" })
    .where(and(eq(drivers.id, driverId), eq(drivers.status, "busy")));
}

/**
 * Revoca la sesión del repartidor de forma atómica: bloquea su fila, exige que
 * no tenga un pedido activo y limpia estado/FCM incrementando la versión.
 */
export async function revokeDriverSession(driverId: number): Promise<void> {
  const db = getDb();
  await db.transaction(async (tx) => {
    const rows = await tx
      .select()
      .from(drivers)
      .where(eq(drivers.id, driverId))
      .for("update")
      .limit(1);
    if (!rows[0]) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Repartidor no encontrado" });
    }
    if (await driverHasOtherActiveOrders(tx, driverId)) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Finaliza tu pedido activo antes de cerrar sesión.",
      });
    }
    await tx
      .update(drivers)
      .set({
        status: "offline",
        fcmToken: null,
        sessionVersion: sql`coalesce(${drivers.sessionVersion}, 0) + 1`,
      })
      .where(eq(drivers.id, driverId));
  });
}
