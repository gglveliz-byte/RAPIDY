import { z } from "zod";
import { and, desc, eq, gte, lt, ne, count } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { createRouter, participantQuery } from "./middleware";
import { getDb } from "./queries/connection";
import { chatMediaSchema, checkChatMedia } from "./lib/chat-media";
import { orders, chatMessages, chatMedia } from "@db/schema";
import { emit } from "./events";
import { assertOrderAccess, resolveViewerForRole } from "./lib/order-access";
import type { ViewerRole } from "@contracts/orderStatus";

function senderTypeForViewer(role: ViewerRole): "customer" | "commerce" | "driver" {
  if (role === "customer") return "customer";
  if (role === "driver") return "driver";
  if (role === "merchant") return "commerce";
  throw new TRPCError({
    code: "FORBIDDEN",
    message: "El administrador no puede enviar mensajes como cliente, comercio o repartidor.",
  });
}

function readColumnForViewer(
  role: ViewerRole,
): "readByCustomer" | "readByDriver" | "readByCommerce" {
  if (role === "customer") return "readByCustomer";
  if (role === "driver") return "readByDriver";
  if (role === "merchant") return "readByCommerce";
  throw new TRPCError({
    code: "FORBIDDEN",
    message: "El administrador no puede marcar mensajes como leídos.",
  });
}

function isReadForViewer(
  row: {
    senderType: string;
    isRead: string;
    readByCustomer: string;
    readByDriver: string;
    readByCommerce: string;
  },
  role: ViewerRole,
): boolean {
  const ownType = senderTypeForViewer(role);
  if (row.senderType !== ownType) {
    return row[readColumnForViewer(role)] === "yes";
  }
  // Para un mensaje propio, se muestra leído si al menos otro participante lo leyó.
  const otherColumns =
    role === "customer"
      ? [row.readByDriver, row.readByCommerce]
      : role === "driver"
        ? [row.readByCustomer, row.readByCommerce]
        : [row.readByCustomer, row.readByDriver];
  return otherColumns.includes("yes") || row.isRead === "yes";
}

export const chatRouter = createRouter({
  send: participantQuery
    .input(
      z.object({
        orderId: z.number().int().positive(),
        message: z.string().trim().min(1, "El mensaje no puede estar vacío").max(2000),
        attachment: chatMediaSchema.optional(),
        /** Opcional: permite elegir entre roles propios (p. ej. driver que también es cliente). */
        as: z.enum(["customer", "driver", "merchant"]).optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const access = await assertOrderAccess(ctx, input.orderId);
      const { order } = access;

      // El rol lo elige quien envía, entre las identidades que realmente tiene:
      // una misma sesión puede ser cliente y repartidor a la vez (mismo
      // navegador/dispositivo), y el rol explícito debe mandar sobre el
      // privilegiado por defecto.
      const viewer = input.as
        ? await resolveViewerForRole(ctx, order, access.items, input.as)
        : access.viewer;

      if (!viewer) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "No puedes enviar mensajes con un rol que no te corresponde.",
        });
      }
      if (viewer.role === "admin") {
        throw new TRPCError({ code: "FORBIDDEN", message: "El administrador solo puede leer." });
      }
      if (viewer.role === "customer" && order.customerId !== ctx.customer!.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "No participas en este pedido." });
      }
      if (viewer.role === "driver" && order.driverId !== ctx.driver!.id) {
        throw new TRPCError({ code: "FORBIDDEN", message: "No participas en este pedido." });
      }

      const db = getDb();
      const since = new Date(Date.now() - 60_000);
      const recent = await db
        .select({ id: chatMessages.id })
        .from(chatMessages)
        .where(
          and(
            eq(chatMessages.orderId, input.orderId),
            eq(chatMessages.senderType, senderTypeForViewer(viewer.role)),
            eq(chatMessages.senderId, viewer.id),
            gte(chatMessages.createdAt, since),
          ),
        );
      if (recent.length >= 20) {
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: "Estás enviando mensajes demasiado rápido. Espera un momento.",
        });
      }

      const attachment = input.attachment;
      if (attachment) {
        if ((viewer.role !== "customer" && viewer.role !== "driver") || !order.driverId)
          throw new TRPCError({ code: "FORBIDDEN", message: "Los archivos se comparten solo con el repartidor asignado." });
        checkChatMedia(attachment);
      }
      const senderReadColumn = readColumnForViewer(viewer.role);
      const inserted = await db.transaction(async tx => {
        if (attachment) {
          const [locked] = await tx.select({ driverId: orders.driverId }).from(orders)
            .where(eq(orders.id, order.id)).for("update");
          if (!locked?.driverId || locked.driverId !== order.driverId)
            throw new TRPCError({ code: "CONFLICT", message: "El repartidor asignado cambió." });
          const [total] = await tx.select({ n: count() }).from(chatMedia)
            .innerJoin(chatMessages, eq(chatMedia.messageId, chatMessages.id))
            .where(eq(chatMessages.orderId, order.id));
          if (total.n >= 20) throw new TRPCError({ code: "BAD_REQUEST", message: "El chat permite hasta 20 archivos por pedido." });
        }
        const rows = await tx
        .insert(chatMessages)
        .values({
          orderId: input.orderId,
          senderType: senderTypeForViewer(viewer.role),
          senderId: viewer.id,
          senderName: viewer.name,
          message: attachment ? (attachment.mime.startsWith("image/") ? "Foto adjunta" : "Audio adjunto") : input.message,
          [senderReadColumn]: "yes",
        })
        .returning();
        if (attachment && order.driverId) await tx.insert(chatMedia).values({
          messageId: rows[0].id, driverId: order.driverId, ...attachment,
        });
        return rows;
      });

      emit(`order:${input.orderId}`, {
        type: "chat_message",
        orderId: input.orderId,
        messageId: inserted[0].id,
        senderType: inserted[0].senderType,
      });
      return inserted[0];
    }),

  getByOrder: participantQuery
    .input(
      z.object({
        orderId: z.number().int().positive(),
        limit: z.number().int().min(1).max(100).default(50),
        before: z.number().int().positive().optional(),
        /** Rol con el que se leen los acuses de lectura. */
        as: z.enum(["customer", "driver", "merchant"]).optional(),
      }),
    )
    .query(async ({ input, ctx }) => {
      const access = await assertOrderAccess(ctx, input.orderId);
      const viewer = input.as
        ? await resolveViewerForRole(ctx, access.order, access.items, input.as)
        : access.viewer;
      if (!viewer) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "No puedes leer el chat con un rol que no te corresponde.",
        });
      }
      const db = getDb();
      const rows = await db
        .select({ message: chatMessages, mime: chatMedia.mime, driverId: chatMedia.driverId })
        .from(chatMessages).leftJoin(chatMedia, eq(chatMedia.messageId, chatMessages.id))
        .where(
          input.before
            ? and(eq(chatMessages.orderId, input.orderId), lt(chatMessages.id, input.before))
            : eq(chatMessages.orderId, input.orderId),
        )
        .orderBy(desc(chatMessages.id))
        .limit(input.limit);
      return rows.reverse().flatMap(({ message, mime, driverId }) => {
        const mayRead = viewer.role === "customer" ||
          (viewer.role === "driver" && viewer.id === driverId);
        if (mime && !mayRead) return [];
        return [{ ...message, attachmentMime: mime,
          isRead: viewer.role === "admin" ? message.isRead : isReadForViewer(message, viewer.role) ? "yes" : "no" }];
      });
    }),

  getAttachment: participantQuery
    .input(z.object({ orderId: z.number().int().positive(), messageId: z.number().int().positive(), as: z.enum(["customer", "driver"]) }))
    .query(async ({ input, ctx }) => {
      const access = await assertOrderAccess(ctx, input.orderId);
      const viewer = await resolveViewerForRole(ctx, access.order, access.items, input.as);
      if (!viewer) throw new TRPCError({ code: "FORBIDDEN" });
      const [attachment] = await getDb().select({ mime: chatMedia.mime, base64: chatMedia.base64 })
        .from(chatMedia).innerJoin(chatMessages, eq(chatMedia.messageId, chatMessages.id))
        .where(and(eq(chatMessages.orderId, input.orderId), eq(chatMedia.messageId, input.messageId),
          viewer.role === "driver" ? eq(chatMedia.driverId, viewer.id) : undefined));
      if (!attachment) throw new TRPCError({ code: "NOT_FOUND" });
      ctx.resHeaders?.set("Cache-Control", "no-store");
      return attachment;
    }),

  markAsRead: participantQuery
    .input(
      z.object({
        orderId: z.number().int().positive(),
        /** Rol con el que se marcan los mensajes como leídos. */
        as: z.enum(["customer", "driver", "merchant"]).optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const access = await assertOrderAccess(ctx, input.orderId);
      const viewer = input.as
        ? await resolveViewerForRole(ctx, access.order, access.items, input.as)
        : access.viewer;
      if (!viewer) {
        throw new TRPCError({
          code: "FORBIDDEN",
          message: "No puedes marcar como leído con un rol que no te corresponde.",
        });
      }
      if (viewer.role === "admin") return { success: true };

      const db = getDb();
      const readColumn = readColumnForViewer(viewer.role);
      await db
        .update(chatMessages)
        .set({ [readColumn]: "yes" })
        .where(
          and(
            eq(chatMessages.orderId, input.orderId),
            ne(chatMessages.senderType, senderTypeForViewer(viewer.role)),
            eq(chatMessages[readColumn], "no"),
          ),
        );
      emit(`order:${input.orderId}`, {
        type: "chat_read",
        orderId: input.orderId,
        readerRole: viewer.role,
      });
      return { success: true };
    }),
});