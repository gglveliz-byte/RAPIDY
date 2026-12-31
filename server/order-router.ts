import { storeOpen } from "@contracts/serviceZones";
import { nextStop, point } from "@contracts/driverRoute";
import { driverRoadRoute } from "./lib/driverRouting";
import { awardDeliveryCampaignBonus } from "./lib/delivery-campaigns";
import { accrueDeliveryWallet, assertWalletCanAccept, newOrderAccess } from "./lib/driver-wallet";
import { parseServiceZones, ZONE_PREFIX } from "./lib/service-zones";
import { zoneClosure } from "@contracts/serviceZones";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, inArray, isNull, lt, or, like } from "drizzle-orm";
import {
  createRouter,
  customerQuery,
  merchantQuery,
  driverQuery,
  adminQuery,
  participantQuery,
} from "./middleware";
import { getDb } from "./queries/connection";
import {
  appSettings,
  commerces,
  customers,
  driverEarnings,
  drivers,
  orderCommerceStatus,
  orderItems,
  orderStatusHistory,
  orders,
  products,
} from "@db/schema";
import { emit } from "./events";
import {
  assertCommerceOwnership,
  assertOrderAccess,
  safeDriver,
} from "./lib/order-access";
import { markCommerceReadyForOrder } from "./lib/order-ready";
import { driverHasOtherActiveOrders, releaseDriverIfIdle } from "./lib/driver-assignment";
import { guayaquilDateKey } from "./lib/dates";
import {
  syncAllCommerceStatuses,
  syncCommerceStatuses,
} from "./lib/order-status-sync";
import {
  canTransition,
  getOrderStatusMeta,
  isTerminalStatus,
  type OrderStatus,
} from "@contracts/orderStatus";
import { normalizePhone } from "./lib/otp";

import { deliveryLocationSchema, type DeliveryLocation } from "@contracts/deliveryLocation";
import { configuredPickup, priceByRoadDistance, routeMeters } from "./lib/road-delivery";

const quoteItemSchema = z.object({
  productId: z.number().int().positive(),
  quantity: z.number().positive().max(999),
});

const checkoutSchema = z.object({
  items: z.array(quoteItemSchema).min(1).max(50),
  deliveryAddress: z.string().trim().min(3).max(500),
  deliveryLocation: deliveryLocationSchema.optional(),
  expectedTotal: z.number().min(0).finite().optional(),
  customerPhone: z.string().trim().min(6).max(30),
  paymentMethod: z.enum(["cash", "transfer"]),
  paymentReceipt: z.string().max(7_500_000).optional(),
  notes: z.string().trim().max(500).optional(),
  idempotencyKey: z.string().trim().min(8).max(100),
});

export function assertReceipt(receipt: string | undefined) {
  if (!receipt) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Adjunta el comprobante de la transferencia.",
    });
  }
  if (receipt.length > 7_500_000) {
    throw new TRPCError({
      code: "PAYLOAD_TOO_LARGE",
      message: "El comprobante supera el tamaño máximo permitido (5 MB).",
    });
  }
  const match = /^data:(image\/(?:jpeg|jpg|png|webp)|application\/pdf);base64,([A-Za-z0-9+/]+={0,2})$/i.exec(receipt);
  if (!match) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "El comprobante debe ser una imagen JPG/PNG/WEBP o un PDF.",
    });
  }
  const encoded = match[2];
  if (encoded.length % 4 !== 0) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "El comprobante no es un archivo válido." });
  }
  const bytes = Buffer.from(encoded, "base64");
  if (bytes.length === 0 || bytes.toString("base64") !== encoded) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "El comprobante no es un archivo válido." });
  }
  const mime = match[1].toLowerCase();
  const validMagic =
    mime === "application/pdf"
      ? bytes.subarray(0, 5).toString("ascii") === "%PDF-"
      : mime === "image/png"
        ? bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
        : mime === "image/webp"
          ? bytes.subarray(0, 4).toString("ascii") === "RIFF" && bytes.subarray(8, 12).toString("ascii") === "WEBP"
          : bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (!validMagic) {
    throw new TRPCError({ code: "BAD_REQUEST", message: "El comprobante no es un archivo válido." });
  }
}

async function readPricing() {
  const db = getDb();
  const rows = await db
    .select()
    .from(appSettings)
    .where(or(inArray(appSettings.key, ["delivery_fee", "min_order_amount", "delivery_pricing_mode", "delivery_rate_per_km"]), like(appSettings.key, ZONE_PREFIX + "%")));
  const map = new Map(rows.map((row) => [row.key, row.value]));
  const deliveryFee = Number(map.get("delivery_fee") ?? "2.50");
  const minOrder = Number(map.get("min_order_amount") ?? "5.00");
  if (
    !Number.isFinite(deliveryFee) ||
    deliveryFee <= 0 ||
    deliveryFee > 100_000 ||
    !Number.isFinite(minOrder) ||
    minOrder <= 0 ||
    minOrder > 100_000
  ) {
    throw new TRPCError({
      code: "PRECONDITION_FAILED",
      message:
        "La configuración de envío o pedido mínimo es inválida. Contacta al administrador.",
    });
  }
  const roadPricing = (map.get("delivery_pricing_mode") ?? "road_km") === "road_km";
  const ratePerKm = Number(map.get("delivery_rate_per_km") ?? "1.00");
  if (roadPricing && (!Number.isFinite(ratePerKm) || ratePerKm <= 0 || ratePerKm > 1000)) {
    throw new TRPCError({ code: "PRECONDITION_FAILED", message: "La tarifa por kilómetro no es válida." });
  }
  return { deliveryFee, minOrder, roadPricing, ratePerKm, zones: parseServiceZones(rows).filter(z => z.enabled) };
}

interface QuoteLine {
  productId: number;
  name: string;
  image: string | null;
  unitType: string;
  unitPrice: number;
  quantity: number;
  total: number;
  commerceId: number;
  commerceName: string;
}

async function buildQuote(items: Array<z.infer<typeof quoteItemSchema>>, customerId: number, deliveryLocation?: DeliveryLocation) {
  const db = getDb();
  const ids = [...new Set(items.map((item) => item.productId))];
  const productRows = await db.select().from(products).where(inArray(products.id, ids));
  const productMap = new Map(productRows.map((product) => [product.id, product]));

  const commerceIds = [...new Set(productRows.map((product) => product.commerceId))];
  const commerceRows = commerceIds.length
    ? await db.select().from(commerces).where(inArray(commerces.id, commerceIds))
    : [];
  const commerceMap = new Map(commerceRows.map((commerce) => [commerce.id, commerce]));

  const pricing = await readPricing();
  const issues: string[] = [];
  const lines: QuoteLine[] = [];
  const groupTotals = new Map<number, number>();

  for (const item of items) {
    const product = productMap.get(item.productId);
    if (!product) {
      issues.push(`El producto #${item.productId} ya no existe.`);
      continue;
    }
    const commerce = commerceMap.get(product.commerceId);
    if (!commerce || commerce.status !== "active") {
      issues.push(`"${product.name}" no está disponible porque el comercio no está activo.`);
      continue;
    }
    if (!storeOpen(commerce)) {
      issues.push(`"${product.name}" no está disponible porque el comercio está cerrado.`);
      continue;
    }
    if (product.isAvailable !== "yes" || product.adminPaused) {
      issues.push(`"${product.name}" está agotado.`);
      continue;
    }
    if (product.unitType === "unit" && !Number.isInteger(item.quantity)) {
      issues.push(`"${product.name}" se vende por unidad; la cantidad debe ser entera.`);
      continue;
    }
    if (product.unitType === "kg" && item.quantity > 100) {
      issues.push(`"${product.name}" supera la cantidad máxima por pedido.`);
      continue;
    }

    const unitPrice = Number(product.price);
    if (!Number.isFinite(unitPrice) || unitPrice <= 0) {
      issues.push(`"${product.name}" tiene un precio inválido.`);
      continue;
    }
    if (unitPrice > 99_999_999.99) {
      issues.push(`"${product.name}" supera el precio máximo permitido.`);
      continue;
    }
    const total = Number((unitPrice * item.quantity).toFixed(2));
    if (!Number.isFinite(total)) {
      issues.push(`"${product.name}" genera un total inválido.`);
      continue;
    }
    lines.push({
      productId: product.id,
      name: product.name,
      image: product.image,
      unitType: product.unitType,
      unitPrice,
      quantity: item.quantity,
      total,
      commerceId: commerce.id,
      commerceName: commerce.name,
    });
    groupTotals.set(commerce.id, (groupTotals.get(commerce.id) ?? 0) + total);
  }

  for (const [commerceId, total] of groupTotals) {
    const commerce = commerceMap.get(commerceId);
    const commerceMin = Number(commerce?.minOrder ?? "0");
    if (!Number.isFinite(commerceMin) || commerceMin < 0) {
      issues.push(`El mínimo de ${commerce?.name ?? "este comercio"} es inválido.`);
      continue;
    }
    if (commerceMin > 0 && total < commerceMin) {
      issues.push(
        `El mínimo de ${commerce?.name ?? "este comercio"} es $${commerceMin.toFixed(2)}.`,
      );
    }
  }

  const subtotal = Number(
    [...groupTotals.values()].reduce((sum, total) => sum + total, 0).toFixed(2),
  );
  if (subtotal < pricing.minOrder) {
    issues.push(`El pedido mínimo general es $${pricing.minOrder.toFixed(2)}.`);
  }

  let commission = 0;
  const commerceCommissions: Array<{ commerceId: number; commissionAmount: string }> = [];
  for (const [commerceId, total] of groupTotals) {
    const commerce = commerceMap.get(commerceId);
    const rate = Number(commerce?.commissionRate ?? "10");
    if (!Number.isFinite(rate) || rate < 0 || rate > 100) {
      issues.push(`La comisión de ${commerce?.name ?? "este comercio"} es inválida.`);
      continue;
    }
    commission += total * (rate / 100);
    commerceCommissions.push({
      commerceId,
      commissionAmount: (total * (rate / 100)).toFixed(2),
    });
  }
  commission = Number(commission.toFixed(2));

  const zoneError = deliveryLocation ? zoneClosure(pricing.zones, deliveryLocation)?.message ?? "" : "";
  let meters: number | null = null;
  if (pricing.roadPricing && !zoneError && deliveryLocation && issues.length === 0 && groupTotals.size) {
    const pickups = [...groupTotals.keys()].sort((a, b) => a - b).map((id) => {
      const shop = commerceMap.get(id)!;
      return configuredPickup(shop.lat, shop.lng);
    });
    if (pickups.some((pickup) => !pickup)) {
      issues.push("Un comercio no tiene ubicación de recogida configurada.");
    } else {
      meters = await routeMeters(pickups as DeliveryLocation[], deliveryLocation, customerId);
    }
  }

  const deliveryFee = pricing.roadPricing
    ? meters === null ? null : priceByRoadDistance(meters, pricing.ratePerKm)
    : pricing.deliveryFee;
  const total = deliveryFee === null ? null : Number((subtotal + deliveryFee).toFixed(2));

  return {
    lines,
    subtotal,
    deliveryFee,
    roadMeters: meters,
    roadPricing: pricing.roadPricing,
    requiresDeliveryLocation: pricing.roadPricing || pricing.zones.length > 0,
    zoneError,
    commission,
    commerceCommissions,
    total,
    minOrder: pricing.minOrder,
    meetsMinOrder: issues.length === 0,
    issues,
  };
}

type SanitizedOrder = Omit<
  typeof orders.$inferSelect,
  "paymentReceipt" | "deliveryLat" | "deliveryLng" | "idempotencyKey"
>;
type CustomerOrder = Omit<
  SanitizedOrder,
  "commission" | "commerceSettled" | "driverSettled" | "driverCommissionRate"
>;
type DriverOrder = Omit<
  SanitizedOrder,
  "commission" | "commerceSettled" | "driverSettled"
>;

function sanitizeOrder(order: typeof orders.$inferSelect): SanitizedOrder {
  const {
    paymentReceipt: _paymentReceipt,
    deliveryLat: _deliveryLat,
    deliveryLng: _deliveryLng,
    idempotencyKey: _idempotencyKey,
    ...safe
  } = order;
  return safe;
}

function sanitizeCustomerOrder(order: typeof orders.$inferSelect): CustomerOrder {
  const {
    commission: _commission,
    commerceSettled: _commerceSettled,
    driverSettled: _driverSettled,
    driverCommissionRate: _driverCommissionRate,
    ...safe
  } = sanitizeOrder(order);
  return safe;
}

function sanitizeDriverOrder(order: typeof orders.$inferSelect): DriverOrder {
  const {
    commission: _commission,
    commerceSettled: _commerceSettled,
    driverSettled: _driverSettled,
    ...safe
  } = sanitizeOrder(order);
  return safe;
}

async function notifyReadyDrivers(orderId: number) {
  const db = getDb();
  const onlineDrivers = await db
    .select({ id: drivers.id })
    .from(drivers)
    .where(eq(drivers.status, "online"));
  for (const driver of onlineDrivers) {
    emit(`driver:${driver.id}`, { type: "new_available", orderId });
  }
}



interface MerchantStatusInput {
  id: number;
  status: "accepted" | "preparing" | "cancelled";
  notes?: string;
  cancellationReason?: string;
}

/**
 * Camino específico del comercio. No permite cambiar el pedido global a
 * ready_for_pickup (para eso existe commerce.markReady) ni cancelar pedidos
 * multi-comercio de otros locales.
 */
async function updateMerchantOrderStatus(
  ctx: Parameters<typeof assertOrderAccess>[0],
  access: Awaited<ReturnType<typeof assertOrderAccess>>,
  input: MerchantStatusInput,
) {
  const db = getDb();
  const merchantId = ctx.merchant!.id;
  const commerceIdsInOrder = [...new Set(access.items.map((item) => item.commerceId))];

  const ownedRows = await db
    .select({ id: commerces.id })
    .from(commerces)
    .where(
      and(
        inArray(commerces.id, commerceIdsInOrder),
        eq(commerces.merchantUserId, merchantId),
      ),
    );
  const ownedIds = ownedRows.map((row) => row.id);
  if (ownedIds.length === 0) {
    throw new TRPCError({ code: "FORBIDDEN", message: "No participas en este pedido." });
  }

  const result = await db.transaction(async (tx) => {
    const orderRows = await tx
      .select()
      .from(orders)
      .where(eq(orders.id, input.id))
      .for("update")
      .limit(1);
    const order = orderRows[0];
    if (!order) {
      throw new TRPCError({ code: "NOT_FOUND", message: "Pedido no encontrado" });
    }

    if (order.status === input.status) {
      return { order, globalChanged: false, releasedDriverId: null as number | null };
    }
    if (isTerminalStatus(order.status)) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "El pedido ya está cerrado y no se puede modificar.",
      });
    }

    if (input.status === "cancelled") {
      if (["picked_up", "on_the_way"].includes(order.status)) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "El pedido ya fue retirado por el repartidor; contacta a soporte.",
        });
      }
      if (ownedIds.length !== commerceIdsInOrder.length) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message:
            "Este pedido incluye otros comercios. No puedes cancelarlo completo; contacta a soporte.",
        });
      }

      const reason = input.cancellationReason?.trim() || input.notes?.trim() || "Cancelado por el comercio";
      await tx
        .update(orders)
        .set({
          status: "cancelled",
          cancellationReason: reason,
          cancelledBy: "merchant",
          updatedAt: new Date(),
        })
        .where(eq(orders.id, order.id));
      await tx.insert(orderStatusHistory).values({
        orderId: order.id,
        status: "cancelled",
        notes: `Cancelado por el comercio: ${reason}`,
      });
      await syncAllCommerceStatuses(tx, order.id, "cancelled");

      let releasedDriverId: number | null = null;
      if (order.driverId) {
        await releaseDriverIfIdle(tx, order.driverId, order.id);
        releasedDriverId = order.driverId;
      }

      const rows = await tx.select().from(orders).where(eq(orders.id, order.id));
      return { order: rows[0], globalChanged: true, releasedDriverId };
    }

    if (!["received", "accepted", "preparing"].includes(order.status)) {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "El pedido no está en un estado que permita prepararlo.",
      });
    }

    const currentRows = await tx
      .select()
      .from(orderCommerceStatus)
      .where(
        and(
          eq(orderCommerceStatus.orderId, order.id),
          inArray(orderCommerceStatus.commerceId, ownedIds),
        ),
      );

    if (input.status === "accepted") {
      const canAccept = currentRows.every((row) =>
        ["received", "accepted"].includes(row.status),
      );
      if (!canAccept) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Tu comercio ya avanzó este pedido.",
        });
      }
    }

    if (input.status === "preparing") {
      const blocked = currentRows.some((row) =>
        ["ready_for_pickup", "picked_up", "cancelled"].includes(row.status),
      );
      if (blocked) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Tu comercio ya marcó este pedido como listo o cancelado.",
        });
      }
    }

    await syncCommerceStatuses(tx, order.id, ownedIds, input.status);

    let globalChanged = false;
    if (
      order.status !== input.status &&
      canTransition(order.status, input.status, "merchant")
    ) {
      await tx
        .update(orders)
        .set({ status: input.status, updatedAt: new Date() })
        .where(eq(orders.id, order.id));
      await tx.insert(orderStatusHistory).values({
        orderId: order.id,
        status: input.status,
        notes:
          input.notes ??
          `Estado actualizado a ${getOrderStatusMeta(input.status).shortLabel} por el comercio`,
      });
      globalChanged = true;
    }

    const rows = await tx.select().from(orders).where(eq(orders.id, order.id));
    return { order: rows[0], globalChanged, releasedDriverId: null as number | null };
  });

  if (result.globalChanged) {
    emit(`order:${input.id}`, { type: "status_update", status: input.status });
    emit("admin:dashboard", { type: "dashboard_update" });
    if (result.releasedDriverId) {
      emit(`driver:${result.releasedDriverId}`, {
        type: "order_status",
        orderId: input.id,
        status: input.status,
      });
    }
  }
  for (const commerceId of ownedIds) {
    emit(`commerce:${commerceId}`, {
      type: "order_status",
      orderId: input.id,
      status: input.status,
    });
  }

  return sanitizeOrder(result.order);
}

export const orderRouter = createRouter({
  quote: customerQuery
    .input(z.object({ items: z.array(quoteItemSchema).min(1).max(50), deliveryLocation: deliveryLocationSchema.optional() }))
    .query(async ({ input, ctx }) => buildQuote(input.items, ctx.customer!.id, input.deliveryLocation)),

  create: customerQuery
    .input(checkoutSchema)
    .mutation(async ({ input, ctx }) => {
      const db = getDb();
      const customer = ctx.customer!;

      const existing = await db
        .select()
        .from(orders)
        .where(
          and(
            eq(orders.idempotencyKey, input.idempotencyKey),
            eq(orders.customerId, customer.id),
          ),
        )
        .limit(1);
      if (existing[0]) {
        return { success: true, order: sanitizeCustomerOrder(existing[0]), idempotent: true };
      }

      if (input.paymentMethod === "transfer") assertReceipt(input.paymentReceipt);

      const quote = await buildQuote(input.items, customer.id, input.deliveryLocation);
      if (quote.issues.length > 0 || quote.lines.length === 0) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: quote.issues[0] ?? "El pedido no tiene productos válidos.",
          cause: quote.issues,
        });
      }

      if (quote.requiresDeliveryLocation && !input.deliveryLocation) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Marca el punto de entrega en el mapa para comprobar la cobertura y el precio." });
      }
      if (quote.zoneError) throw new TRPCError({ code: "PRECONDITION_FAILED", message: quote.zoneError });
      if (quote.deliveryFee === null || quote.total === null) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Confirma la ubicación para calcular el envío." });
      }
      const { deliveryFee, total } = quote;
      if ((quote.roadPricing || input.expectedTotal !== undefined) && input.expectedTotal !== total) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "El total cambió. Revisa la cotización actualizada antes de confirmar." });
      }

      let customerPhone: string;
      try {
        customerPhone = normalizePhone(input.customerPhone);
      } catch {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "El teléfono de contacto no es válido.",
        });
      }

      const initialStatus: OrderStatus =
        input.paymentMethod === "transfer" ? "pending_payment" : "received";

      try {
        const newOrder = await db.transaction(async (tx) => {
          const inserted = await tx
            .insert(orders)
            .values({
              customerId: customer.id,
              status: initialStatus,
              subtotal: quote.subtotal.toFixed(2),
              deliveryFee: deliveryFee.toFixed(2),
              commission: quote.commission.toFixed(2),
              total: total.toFixed(2),
              paymentMethod: input.paymentMethod,
              paymentReceipt: input.paymentMethod === "transfer" ? input.paymentReceipt : undefined,
              deliveryAddress: input.deliveryAddress,
              deliveryLat: input.deliveryLocation?.lat.toFixed(8),
              deliveryLng: input.deliveryLocation?.lng.toFixed(8),
              customerPhone,
              notes: input.notes,
              idempotencyKey: input.idempotencyKey,
            })
            .returning();
          const order = inserted[0];

          const pickupLines = quote.roadPricing ? [...quote.lines].sort((a, b) => a.commerceId - b.commerceId) : quote.lines;
          for (const line of pickupLines) {
            await tx.insert(orderItems).values({
              orderId: order.id,
              productId: line.productId,
              commerceId: line.commerceId,
              productName: line.name,
              quantity: line.quantity.toString(),
              unitPrice: line.unitPrice.toFixed(2),
              total: line.total.toFixed(2),
            });
          }

          await tx.insert(orderStatusHistory).values({
            orderId: order.id,
            status: initialStatus,
            notes:
              input.paymentMethod === "transfer"
                ? "Pendiente de validación de pago"
                : "Pedido recibido",
          });

          const snapshotMap = new Map(
            quote.commerceCommissions.map((entry) => [entry.commerceId, entry.commissionAmount]),
          );
          for (const [commerceId, commissionAmount] of snapshotMap) {
            await tx.insert(orderCommerceStatus).values({
              orderId: order.id,
              commerceId,
              status: initialStatus,
              commissionAmount,
            });
          }

          return order;
        });

        const commerceIds = [...new Set(quote.lines.map((line) => line.commerceId))];
        if (input.paymentMethod !== "transfer") emit("admin:dashboard", { type: "new_cash_order", orderId: newOrder.id });
        if (input.paymentMethod !== "transfer") {
          for (const commerceId of commerceIds) {
            emit(`commerce:${commerceId}`, { type: "new_order", orderId: newOrder.id });
          }
        } else {
          // Si el método de pago es transferencia, alertar prioritariamente al admin con metadatos
          emit("admin:dashboard", {
            type: "new_transfer",
            orderId: newOrder.id,
            total: newOrder.total,
            customerPhone: newOrder.customerPhone,
            deliveryAddress: newOrder.deliveryAddress,
          });
        }
        emit("admin:dashboard", { type: "dashboard_update" });

        return { success: true, order: sanitizeCustomerOrder(newOrder), idempotent: false };
      } catch (err) {
        const pg = err as { code?: string; cause?: { code?: string } };
        const code = pg?.code ?? pg?.cause?.code;
        if (code === "23505") {
          const duplicate = await db
            .select()
            .from(orders)
            .where(
              and(
                eq(orders.idempotencyKey, input.idempotencyKey),
                eq(orders.customerId, customer.id),
              ),
            )
            .limit(1);
          if (duplicate[0]) {
            return { success: true, order: sanitizeCustomerOrder(duplicate[0]), idempotent: true };
          }
          throw new TRPCError({
            code: "CONFLICT",
            message: "La clave de idempotencia ya fue utilizada. Genera un nuevo intento.",
          });
        }
        throw err;
      }
    }),

  trackingRoadRoute: customerQuery
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      const { order, items } = await assertOrderAccess(ctx, input.id);
      if (!order.driverId || isTerminalStatus(order.status)) return null;
      const db = getDb();
      const shopIds = [...new Set(items.map((item) => item.commerceId))];
      const [driverRows, shops] = await Promise.all([
        db.select({ lat: drivers.currentLat, lng: drivers.currentLng })
          .from(drivers).where(eq(drivers.id, order.driverId)),
        shopIds.length ? db.select({
          id: commerces.id, name: commerces.name, address: commerces.address,
          lat: commerces.lat, lng: commerces.lng,
        }).from(commerces).where(inArray(commerces.id, shopIds)) : [],
      ]);
      const origin = point(driverRows[0]?.lat ?? null, driverRows[0]?.lng ?? null);
      const stop = nextStop(order, items, shops);
      // Do not guess the location of a customer whose order did not store an exact pin.
      if (!origin || !stop?.point) return null;
      const route = await driverRoadRoute(order.id, order.driverId, stop, origin, true);
      return route ? { ...route, stopId: stop.id, driverId: order.driverId } : null;
    }),

  getById: participantQuery
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ input, ctx }) => {
      const access = await assertOrderAccess(ctx, input.id);
      const db = getDb();
      const { order, items, viewer } = access;

      const terminal = isTerminalStatus(order.status);
      let driver = null;
      if (order.driverId) {
        const driverRows = await db.select().from(drivers).where(eq(drivers.id, order.driverId));
        if (driverRows[0]) {
          driver = safeDriver(driverRows[0]);
          if (terminal) {
            driver = { ...driver, phone: null, currentLat: null, currentLng: null };
          }
        }
      }

      const commerceIds = [...new Set(items.map((item) => item.commerceId))];
      const commerceRows = commerceIds.length
        ? await db
            .select({
              id: commerces.id,
              name: commerces.name,
              logo: commerces.logo,
              lat: commerces.lat,
              lng: commerces.lng,
              address: commerces.address,
            })
            .from(commerces)
            .where(inArray(commerces.id, commerceIds))
        : [];
      const statuses = await db
        .select()
        .from(orderCommerceStatus)
        .where(eq(orderCommerceStatus.orderId, order.id));
      const commerceStatuses = commerceRows.map((commerce) => ({
        ...commerce,
        status: statuses.find((s) => s.commerceId === commerce.id)?.status ?? order.status,
      }));

      const history = await db
        .select()
        .from(orderStatusHistory)
        .where(eq(orderStatusHistory.orderId, order.id))
        .orderBy(orderStatusHistory.createdAt)
        .limit(50);

      const baseOrder =
        viewer.role === "admin"
          ? sanitizeOrder(order)
          : viewer.role === "driver"
            ? sanitizeDriverOrder(order)
            : sanitizeCustomerOrder(order);
      const safeStatuses =
        viewer.role === "admin"
          ? statuses
          : statuses.map(({ commerceId, status, updatedAt }) => ({
            commerceId,
            status,
            updatedAt,
          }));

      return {
        ...baseOrder,
        driverCommissionRate:
          viewer.role === "driver" || viewer.role === "admin" ? order.driverCommissionRate : null,
        customerPhone: viewer.role === "driver" && terminal ? null : order.customerPhone,
        items,
        history,
        driver,
        commerces: commerceStatuses,
        commerceStatuses: safeStatuses,
        deliveryLat: viewer.role === "merchant" ? null : order.deliveryLat,
        deliveryLng: viewer.role === "merchant" ? null : order.deliveryLng,
        viewerRole: viewer.role,
      };
    }),

  getByCustomer: customerQuery
    .input(
      z
        .object({
          limit: z.number().int().min(1).max(50).default(20),
          cursor: z.number().int().positive().optional(),
        })
        .default({ limit: 20 }),
    )
    .query(async ({ input, ctx }) => {
      const db = getDb();
      const customerId = ctx.customer!.id;
      const list = await db
        .select()
        .from(orders)
        .where(
          input.cursor
            ? and(eq(orders.customerId, customerId), lt(orders.id, input.cursor))
            : eq(orders.customerId, customerId),
        )
        .orderBy(desc(orders.id))
        .limit(input.limit);

      if (list.length === 0) return [];
      const items = await db
        .select({
          orderId: orderItems.orderId,
          productName: orderItems.productName,
          quantity: orderItems.quantity,
          total: orderItems.total,
        })
        .from(orderItems)
        .where(inArray(orderItems.orderId, list.map((order) => order.id)));

      return list.map((order) => ({
        ...sanitizeCustomerOrder(order),
        items: items.filter((item) => item.orderId === order.id),
      }));
    }),

  getByDriver: driverQuery
    .input(z.object({ limit: z.number().int().min(1).max(50).default(20) }).default({ limit: 20 }))
    .query(async ({ input, ctx }) => {
      const db = getDb();
      const rows = await db
        .select()
        .from(orders)
        .where(eq(orders.driverId, ctx.driver!.id))
        .orderBy(desc(orders.createdAt))
        .limit(input.limit);
      return rows.map((order) => ({
        ...sanitizeDriverOrder(order),
        customerPhone: isTerminalStatus(order.status) ? null : order.customerPhone,
      }));
    }),

  getAvailableForDriver: driverQuery.query(async ({ ctx }) => {
    const db = getDb();
    const access=await newOrderAccess(db,ctx.driver.id);
    if (access.manual || access.overdue) return [];
    const rate = Number(ctx.driver!.commissionRate ?? "75");
    const orderRows = await db
      .select({
        id: orders.id,
        status: orders.status,
        subtotal: orders.subtotal,
        deliveryFee: orders.deliveryFee,
        total: orders.total,
        paymentMethod: orders.paymentMethod,
        createdAt: orders.createdAt,
      })
      .from(orders)
      .where(
        and(
          eq(orders.status, "ready_for_pickup"),
          isNull(orders.driverId),
        ),
      )
      .orderBy(orders.createdAt)
      .limit(50);

    if (orderRows.length === 0) return [];
    const orderIds = orderRows.map((order) => order.id);
    const itemRows = await db
      .select({
        orderId: orderItems.orderId,
        commerceId: orderItems.commerceId,
        commerceName: commerces.name,
        commerceAddress: commerces.address,
        commerceLat: commerces.lat,
        commerceLng: commerces.lng,
      })
      .from(orderItems)
      .leftJoin(commerces, eq(commerces.id, orderItems.commerceId))
      .where(inArray(orderItems.orderId, orderIds))
      .orderBy(orderItems.id);

    const itemsByOrder = new Map<number, typeof itemRows>();
    for (const item of itemRows) {
      const list = itemsByOrder.get(item.orderId) ?? [];
      list.push(item);
      itemsByOrder.set(item.orderId, list);
    }

    return orderRows.map((order) => {
      const items = itemsByOrder.get(order.id) ?? [];
      const first = items[0];
      const commerceIds = new Set(items.map((item) => item.commerceId));
      return {
        id: order.id,
        status: order.status,
        subtotal: order.subtotal,
        deliveryFee: order.deliveryFee,
        total: order.total,
        paymentMethod: order.paymentMethod,
        createdAt: order.createdAt,
        commerceName: first?.commerceName ?? null,
        commerceAddress: first?.commerceAddress ?? null,
        commerceLat: first?.commerceLat ?? null,
        commerceLng: first?.commerceLng ?? null,
        commerceCount: commerceIds.size,
        itemCount: items.length,
        // La dirección/teléfono/notas del cliente se entregan recién después
        // de aceptar el pedido, desde order.getById.
        estimatedEarning: (
          Number(order.deliveryFee ?? 0) * (rate / 100)
        ).toFixed(2),
      };
    });
  }),

  updateStatus: participantQuery
    .input(
      z.object({
        id: z.number().int().positive(),
        status: z.enum([
          "pending_payment",
          "received",
          "accepted",
          "preparing",
          "ready_for_pickup",
          "driver_assigned",
          "picked_up",
          "on_the_way",
          "delivered",
          "cancelled",
        ]),
        driverId: z.number().int().positive().optional(),
        notes: z.string().trim().max(500).optional(),
        cancellationReason: z.string().trim().max(500).optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const db = getDb();
      const access = await assertOrderAccess(ctx, input.id);
      const { order, viewer } = access;

      if (viewer.role === "driver") {
        if (input.status === "picked_up") {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "Usa el checklist de retiro por comercio para marcar el pedido como recogido.",
          });
        }
        if (input.status === "delivered") {
          const commerceIds = [...new Set(access.items.map((item) => item.commerceId))];
          const picked = new Set(order.pickedUpCommerceIds ?? []);
          if (!commerceIds.every((commerceId) => picked.has(commerceId))) {
            throw new TRPCError({
              code: "PRECONDITION_FAILED",
              message: "Debes retirar el pedido en todos los comercios antes de entregarlo.",
            });
          }
          if (order.status !== "on_the_way") {
            throw new TRPCError({
              code: "PRECONDITION_FAILED",
              message: "El pedido debe estar en camino antes de marcarlo entregado.",
            });
          }
        }
      }

      if (viewer.role === "merchant") {
        if (!["accepted", "preparing", "cancelled"].includes(input.status)) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message:
              "El comercio debe usar 'Marcar listo' para preparar el retiro del pedido.",
          });
        }
        return updateMerchantOrderStatus(ctx, access, {
          id: input.id,
          status: input.status as "accepted" | "preparing" | "cancelled",
          notes: input.notes,
          cancellationReason: input.cancellationReason,
        });
      }

      const sanitizeForViewer = (target: typeof order) => {
        if (viewer.role === "admin") return sanitizeOrder(target);
        if (viewer.role === "driver") return sanitizeDriverOrder(target);
        return sanitizeCustomerOrder(target);
      };

      if (order.status === input.status) {
        return sanitizeForViewer(order);
      }

      if (!canTransition(order.status, input.status as OrderStatus, viewer.role)) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: `No puedes pasar el pedido de "${getOrderStatusMeta(order.status).shortLabel}" a "${getOrderStatusMeta(input.status).shortLabel}".`,
        });
      }

      if (
        viewer.role === "admin" &&
        input.driverId !== undefined &&
        input.driverId !== order.driverId &&
        !["driver_assigned", "picked_up"].includes(input.status)
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "El repartidor solo puede asignarse al pasar a repartidor asignado o retirado.",
        });
      }

      const result = await db.transaction(async (tx) => {
        const lockedRows = await tx
          .select()
          .from(orders)
          .where(eq(orders.id, order.id))
          .for("update")
          .limit(1);
        const current = lockedRows[0];
        if (!current) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Pedido no encontrado" });
        }
        if (current.status !== order.status) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "El pedido cambió mientras lo actualizabas. Recarga e inténtalo de nuevo.",
          });
        }
        if (viewer.role === "customer" && current.customerId !== ctx.customer!.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "No tienes acceso a este pedido" });
        }
        if (viewer.role === "driver" && current.driverId !== ctx.driver!.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "Este pedido no está asignado a ti" });
        }
        if (input.status === "delivered" && current.status !== "on_the_way") {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "El pedido debe estar en camino antes de marcarlo entregado.",
          });
        }

        const allCommerceIds = [...new Set(access.items.map((item) => item.commerceId))];
        const commerceStatusRows = await tx
          .select()
          .from(orderCommerceStatus)
          .where(eq(orderCommerceStatus.orderId, order.id));

        let assignedDriverId = current.driverId;
        let previousDriverId: number | null = null;
        let driverCommissionRatePatch: string | null = null;

        if (
          viewer.role === "admin" &&
          input.driverId !== undefined &&
          input.driverId !== current.driverId
        ) {
          if (["picked_up", "on_the_way"].includes(current.status)) {
            throw new TRPCError({
              code: "PRECONDITION_FAILED",
              message: "No se puede cambiar el repartidor de un pedido retirado.",
            });
          }
          const driverRows = await tx
            .select()
            .from(drivers)
            .where(eq(drivers.id, input.driverId))
            .for("update")
            .limit(1);
          const driver = driverRows[0];
          if (!driver) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Repartidor no encontrado" });
          }
          if (driver.status !== "online") {
            throw new TRPCError({
              code: "PRECONDITION_FAILED",
              message: "El repartidor no está en línea para recibir pedidos.",
            });
          }
          await assertWalletCanAccept(tx, driver.id);
          if (await driverHasOtherActiveOrders(tx, driver.id, current.id)) {
            throw new TRPCError({
              code: "CONFLICT",
              message: "El repartidor ya tiene otro pedido activo.",
            });
          }
          previousDriverId = current.driverId;
          if (previousDriverId) {
            await releaseDriverIfIdle(tx, previousDriverId, current.id);
          }
          assignedDriverId = driver.id;
          driverCommissionRatePatch = driver.commissionRate;
        }
        if (viewer.role === "driver") {
          assignedDriverId = ctx.driver!.id;
        }

        if (viewer.role === "admin") {
          if (input.status === "driver_assigned") {
            if (!assignedDriverId) {
              throw new TRPCError({
                code: "PRECONDITION_FAILED",
                message: "El pedido necesita un repartidor asignado.",
              });
            }
            const allReady =
              allCommerceIds.length > 0 &&
              allCommerceIds.every((commerceId) =>
                commerceStatusRows.some(
                  (row) => row.commerceId === commerceId && row.status === "ready_for_pickup",
                ),
              );
            if (!allReady) {
              throw new TRPCError({
                code: "PRECONDITION_FAILED",
                message: "Todos los comercios deben estar listos antes de asignar un repartidor.",
              });
            }
          }
          if (input.status === "picked_up") {
            if (!assignedDriverId) {
              throw new TRPCError({
                code: "PRECONDITION_FAILED",
                message: "Asigna un repartidor antes de marcar el retiro.",
              });
            }
            const allReady =
              allCommerceIds.length > 0 &&
              allCommerceIds.every((commerceId) =>
                commerceStatusRows.some(
                  (row) =>
                    row.commerceId === commerceId &&
                    (row.status === "ready_for_pickup" || row.status === "picked_up"),
                ),
              );
            if (!allReady) {
              throw new TRPCError({
                code: "PRECONDITION_FAILED",
                message: "Todos los comercios deben estar listos antes de marcar el retiro.",
              });
            }
          }
          if (input.status === "delivered") {
            const pickedSet = new Set(current.pickedUpCommerceIds ?? []);
            const allPicked =
              allCommerceIds.length > 0 &&
              allCommerceIds.every((commerceId) => pickedSet.has(commerceId));
            if (!allPicked) {
              throw new TRPCError({
                code: "PRECONDITION_FAILED",
                message: "No se puede entregar: falta el retiro por comercio en el checklist.",
              });
            }
          }
        }

        if (input.status === "delivered") {
          const pickedSet = new Set(current.pickedUpCommerceIds ?? []);
          const allPicked =
            allCommerceIds.length > 0 &&
            allCommerceIds.every((commerceId) => pickedSet.has(commerceId));
          if (!allPicked) {
            throw new TRPCError({
              code: "PRECONDITION_FAILED",
              message: "Debes retirar el pedido en todos los comercios antes de entregarlo.",
            });
          }
        }

        if (input.status === "delivered" && assignedDriverId) {
          const existingEarning = await tx
            .select({ id: driverEarnings.id })
            .from(driverEarnings)
            .where(
              and(
                eq(driverEarnings.orderId, order.id),
                eq(driverEarnings.type, "delivery_fee"),
              ),
            )
            .limit(1);

          if (existingEarning.length === 0 && current.deliveryFee) {
            const driverRows = await tx
              .select()
              .from(drivers)
              .where(eq(drivers.id, assignedDriverId));
            const driver = driverRows[0];
            const rate = Number(
              current.driverCommissionRate ?? driver?.commissionRate ?? "75",
            );
            const amount = Number(current.deliveryFee) * (rate / 100);
            const today = guayaquilDateKey();
            await tx
              .insert(driverEarnings)
              .values({
                driverId: assignedDriverId,
                orderId: order.id,
                amount: amount.toFixed(2),
                type: "delivery_fee",
                date: today,
              })
              .onConflictDoNothing();
          }
        }

        let releasedDriverId: number | null = null;
        if (
          assignedDriverId &&
          ["delivered", "cancelled"].includes(input.status)
        ) {
          await releaseDriverIfIdle(tx, assignedDriverId, current.id);
          releasedDriverId = assignedDriverId;
        }

        if (
          assignedDriverId &&
          ["driver_assigned", "picked_up", "on_the_way"].includes(input.status)
        ) {
          await tx.update(drivers).set({ status: "busy" }).where(eq(drivers.id, assignedDriverId));
        }

        const patch: Partial<typeof orders.$inferInsert> = {
          status: input.status,
          updatedAt: new Date(),
        };
        if (input.status === "delivered") patch.deliveredAt = new Date();
        if (assignedDriverId) patch.driverId = assignedDriverId;
        if (driverCommissionRatePatch !== null) {
          patch.driverCommissionRate = driverCommissionRatePatch;
        }
        if (input.status === "picked_up" && viewer.role === "admin") {
          patch.pickedUpCommerceIds = allCommerceIds;
        }
        if (input.status === "cancelled") {
          patch.cancellationReason =
            input.cancellationReason?.trim() || input.notes?.trim() || "Cancelado";
          patch.cancelledBy = viewer.role;
        }

        await tx.update(orders).set(patch).where(eq(orders.id, order.id));
        await syncAllCommerceStatuses(tx, order.id, input.status);
        if (input.status === "picked_up" && viewer.role === "admin") {
          await tx
            .update(orderCommerceStatus)
            .set({ status: "picked_up", updatedAt: new Date() })
            .where(eq(orderCommerceStatus.orderId, order.id));
        }
        await tx.insert(orderStatusHistory).values({
          orderId: order.id,
          status: input.status,
          notes:
            input.notes ??
            (input.status === "cancelled"
              ? `Cancelado por ${viewer.role}: ${patch.cancellationReason}`
              : `Estado actualizado a ${getOrderStatusMeta(input.status).shortLabel}`),
        });

        const rows = await tx.select().from(orders).where(eq(orders.id, order.id));
        if (input.status === "delivered" && assignedDriverId && rows[0].deliveredAt) {
          await accrueDeliveryWallet(tx, current, assignedDriverId, rows[0].deliveredAt);
          await awardDeliveryCampaignBonus(tx, { order: current, driverId: assignedDriverId, deliveredAt: rows[0].deliveredAt });
        }
        return {
          order: rows[0],
          assignedDriverId,
          previousDriverId,
          releasedDriverId,
          assignedChanged: assignedDriverId !== current.driverId,
        };
      });

      emit(`order:${order.id}`, {
        type: "status_update",
        status: input.status,
        driverId: result.assignedDriverId ?? undefined,
      });
      emit("admin:dashboard", { type: "dashboard_update" });
      if (result.assignedDriverId) {
        emit(`driver:${result.assignedDriverId}`, {
          type:
            viewer.role === "admin" && input.status === "driver_assigned" && result.assignedChanged
              ? "order_assigned"
              : "order_status",
          orderId: order.id,
          status: input.status,
        });
      }
      if (result.previousDriverId) {
        emit(`driver:${result.previousDriverId}`, {
          type: "order_unassigned",
          orderId: order.id,
        });
      }

      const commerceRows = await db
        .select({ commerceId: orderItems.commerceId })
        .from(orderItems)
        .where(eq(orderItems.orderId, order.id));
      const commerceIds = [...new Set(commerceRows.map((row) => row.commerceId))];
      for (const commerceId of commerceIds) {
        emit(`commerce:${commerceId}`, {
          type: input.status === "received" ? "new_order" : "order_status",
          orderId: order.id,
          status: input.status,
        });
      }
      if (input.status === "ready_for_pickup") {
        await notifyReadyDrivers(order.id);
      }

      return sanitizeForViewer(result.order);
    }),

  markCommerceReady: merchantQuery
    .input(z.object({ orderId: z.number().int().positive(), commerceId: z.number().int().positive() }))
    .mutation(async ({ input, ctx }) => {
      await assertCommerceOwnership(ctx, input.commerceId);
      return markCommerceReadyForOrder(input.orderId, input.commerceId);
    }),

  getCommerceOrders: merchantQuery
    .input(
      z.object({
        commerceId: z.number().int().positive(),
        limit: z.number().int().min(1).max(200).default(100),
      }),
    )
    .query(async ({ input, ctx }) => {
      await assertCommerceOwnership(ctx, input.commerceId);
      const db = getDb();

      // Primero se acota la página de pedidos; nunca se cargan todos los
      // históricos ni todos los clientes.
      const orderIdRows = await db
        .select({ id: orders.id })
        .from(orders)
        .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
        .where(eq(orderItems.commerceId, input.commerceId))
        .groupBy(orders.id)
        .orderBy(desc(orders.createdAt))
        .limit(input.limit);
      const orderIds = orderIdRows.map((row) => row.id);
      if (orderIds.length === 0) return [];

      const [commerceRow] = await db
        .select()
        .from(commerces)
        .where(eq(commerces.id, input.commerceId));
      const commissionRate = Number(commerceRow?.commissionRate ?? "10");

      const [orderRows, items, statuses] = await Promise.all([
        db.select().from(orders).where(inArray(orders.id, orderIds)),
        db
          .select()
          .from(orderItems)
          .where(
            and(
              eq(orderItems.commerceId, input.commerceId),
              inArray(orderItems.orderId, orderIds),
            ),
          ),
        db
          .select()
          .from(orderCommerceStatus)
          .where(
            and(
              eq(orderCommerceStatus.commerceId, input.commerceId),
              inArray(orderCommerceStatus.orderId, orderIds),
            ),
          ),
      ]);

      const customerIds = [...new Set(orderRows.map((order) => order.customerId))];
      const customerRows = customerIds.length
        ? await db
            .select({
              id: customers.id,
              firstName: customers.firstName,
              lastName: customers.lastName,
              phone: customers.phone,
            })
            .from(customers)
            .where(inArray(customers.id, customerIds))
        : [];
      const customerMap = new Map(customerRows.map((customer) => [customer.id, customer]));
      const orderMap = new Map(orderRows.map((order) => [order.id, order]));

      return orderIds
        .map((orderId) => orderMap.get(orderId))
        .filter((order): order is (typeof orderRows)[number] => Boolean(order))
        .map((order) => {
          const orderItemsForOrder = items.filter((item) => item.orderId === order.id);
          const commerceTotal = orderItemsForOrder.reduce(
            (sum, item) => sum + Number(item.total),
            0,
          );
          const customer = customerMap.get(order.customerId);
          const myStatus = statuses.find(
            (status) => status.orderId === order.id && status.commerceId === input.commerceId,
          );
          const fallbackStatus = [
            "pending_payment",
            "payment_rejected",
            "received",
            "accepted",
            "cancelled",
            "delivered",
          ].includes(order.status)
            ? order.status
            : "preparing";

          // Comisión histórica: snapshot por comercio; la tasa actual solo se usa
          // como fallback para pedidos legacy sin snapshot.
          const snapshotCommission =
            myStatus?.commissionAmount !== null && myStatus?.commissionAmount !== undefined
              ? Number(myStatus.commissionAmount)
              : commerceTotal * (commissionRate / 100);

          // Proyección explícita: sin comprobante, sin idempotencyKey, sin
          // montos globales de otros comercios ni flags de liquidación.
          return {
            id: order.id,
            status: order.status,
            paymentMethod: order.paymentMethod,
            total: commerceTotal.toFixed(2),
            customerPhone: customer?.phone ?? order.customerPhone,
            notes: order.notes,
            createdAt: order.createdAt,
            updatedAt: order.updatedAt,
            cancellationReason: order.cancellationReason,
            cancelledBy: order.cancelledBy,
            driverId: order.driverId,
            items: orderItemsForOrder,
            customerName: customer ? `${customer.firstName} ${customer.lastName}` : "",
            myCommerceStatus: ["pending_payment", "payment_rejected"].includes(order.status)
              ? order.status
              : myStatus?.status ?? fallbackStatus,
            commerceCommission: snapshotCommission.toFixed(2),
          };
        });
    }),

  updatePaymentReceipt: customerQuery
    .input(
      z.object({
        orderId: z.number().int().positive(),
        receipt: z.string().min(20).max(7_500_000),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      assertReceipt(input.receipt);
      const access = await assertOrderAccess(ctx, input.orderId);
      if (access.viewer.role !== "customer" || access.order.customerId !== ctx.customer!.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "No puedes modificar este pedido" });
      }
      if (!["pending_payment", "payment_rejected"].includes(access.order.status)) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Solo puedes subir un comprobante mientras el pago está pendiente o fue rechazado.",
        });
      }

      const db = getDb();
      const updated = await db.transaction(async (tx) => {
        const lockedRows = await tx
          .select()
          .from(orders)
          .where(eq(orders.id, input.orderId))
          .for("update")
          .limit(1);
        const current = lockedRows[0];
        if (!current) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Pedido no encontrado" });
        }
        if (current.customerId !== ctx.customer!.id) {
          throw new TRPCError({ code: "FORBIDDEN", message: "No puedes modificar este pedido" });
        }
        if (!["pending_payment", "payment_rejected"].includes(current.status)) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "Solo puedes subir un comprobante mientras el pago está pendiente o fue rechazado.",
          });
        }
        const rows = await tx
          .update(orders)
          .set({
            paymentReceipt: input.receipt,
            status: "pending_payment",
            updatedAt: new Date(),
          })
          .where(eq(orders.id, input.orderId))
          .returning();
        await syncAllCommerceStatuses(tx, input.orderId, "pending_payment");
        await tx.insert(orderStatusHistory).values({
          orderId: input.orderId,
          status: "pending_payment",
          notes: "Comprobante re-subido por el cliente",
        });
        return rows[0];
      });

      emit(`order:${input.orderId}`, { type: "status_update", status: "pending_payment" });
      const commerceRows = await db
        .select({ commerceId: orderItems.commerceId })
        .from(orderItems)
        .where(eq(orderItems.orderId, input.orderId));
      for (const commerceId of new Set(commerceRows.map((row) => row.commerceId))) {
        emit(`commerce:${commerceId}`, {
          type: "order_status",
          orderId: input.orderId,
          status: "pending_payment",
        });
      }
      emit("admin:dashboard", {
        type: "new_transfer",
        orderId: input.orderId,
        total: updated.total,
        customerPhone: updated.customerPhone,
        deliveryAddress: updated.deliveryAddress,
        isResubmit: true,
      });
      emit("admin:dashboard", { type: "dashboard_update" });
      return sanitizeCustomerOrder(updated);
    }),

  list: adminQuery
    .input(z.object({ limit: z.number().int().min(1).max(200).default(100) }).default({ limit: 100 }))
    .query(async ({ input }) => {
      const db = getDb();
      const rows = await db
        .select()
        .from(orders)
        .orderBy(desc(orders.createdAt))
        .limit(input.limit);
      return rows.map(sanitizeOrder);
    }),
});
