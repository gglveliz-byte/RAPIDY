import { randomInt } from "node:crypto";
import { and, desc, eq, gte, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { accountDeletionRequests, legalRequests } from "@db/schema";
import { adminQuery, createRouter, publicQuery } from "./middleware";
import { getClientIp } from "./lib/client-ip";
import { guayaquilDateKey } from "./lib/dates";
import { normalizePhone } from "./lib/otp";
import { sealLegalField, unsealLegalField } from "./lib/legal-crypto";
import { getDb } from "./queries/connection";

const WINDOW_MS = 60 * 60_000;
const PHONE_LIMIT_PER_WINDOW = 3;
const IP_LIMIT_PER_WINDOW = 10;
const REQUEST_STATUSES = ["pending", "in_review", "resolved", "rejected"] as const;
const DELETION_STATUSES = ["pending", "processed", "rejected"] as const;
const idNumberSchema = z.string().trim().regex(/^\d{10}(\d{3})?$/, "Ingresa una cédula de 10 dígitos o RUC de 13 dígitos.");
const emailSchema = z
  .string()
  .trim()
  .max(254)
  .refine(
    (value) => value === "" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value),
    "Ingresa un correo electrónico válido.",
  )
  .optional()
  .transform((value) => value || null);

async function createRequest(kind: "claim" | "regret", input: {
  fullName: string;
  idNumber: string;
  phone: string;
  email: string | null;
  orderReference: string | null;
  incidentType: string | null;
  reason: string | null;
  details: string;
}, req: Request) {
  let phone: string;
  try {
    phone = normalizePhone(input.phone);
  } catch {
    throw new TRPCError({ code: "BAD_REQUEST", message: "El número de teléfono no es válido." });
  }
  const ip = getClientIp(req);
  const db = getDb();
  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`legal-phone:${phone}`}))`);
    if (ip) {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`legal-ip:${ip}`}))`);
    }
    const since = new Date(Date.now() - WINDOW_MS);
    const recentPhone = await tx
      .select({ id: legalRequests.id })
      .from(legalRequests)
      .where(and(
        eq(legalRequests.phone, phone),
        gte(legalRequests.createdAt, since),
      ))
      .limit(PHONE_LIMIT_PER_WINDOW);
    if (recentPhone.length >= PHONE_LIMIT_PER_WINDOW) {
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: "Ya recibimos varias solicitudes para este número. Espera una hora o escríbenos por soporte.",
      });
    }
    if (ip) {
      const [ipCount] = await tx
        .select({ total: sql<number>`count(*)::int` })
        .from(legalRequests)
        .where(and(eq(legalRequests.ip, ip), gte(legalRequests.createdAt, since)));
      if ((ipCount?.total ?? 0) >= IP_LIMIT_PER_WINDOW) {
        throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Demasiadas solicitudes desde esta conexión. Intenta más tarde." });
      }
    }

    const ticketId = `${kind === "claim" ? "REC" : "ARR"}-EC-${guayaquilDateKey().slice(0, 4)}-${randomInt(100000, 999999)}`;
    const encrypted = sealLegalField(input.idNumber, `legal:${ticketId}`);
    const [created] = await tx.insert(legalRequests).values({
      ticketId,
      kind,
      fullName: input.fullName,
      idNumberEncrypted: encrypted,
      idNumberLast4: input.idNumber.slice(-4),
      phone,
      email: input.email,
      orderReference: input.orderReference,
      incidentType: input.incidentType,
      reason: input.reason,
      details: input.details,
      ip,
    }).returning({ ticketId: legalRequests.ticketId, createdAt: legalRequests.createdAt });
    return { success: true as const, ...created };
  });
}

const claimInput = z.object({
  fullName: z.string().trim().min(3).max(200),
  idNumber: idNumberSchema,
  phone: z.string().trim().min(9).max(30),
  email: emailSchema,
  orderReference: z.string().trim().max(160).optional().transform((value) => value || null),
  incidentType: z.string().trim().min(2).max(160),
  details: z.string().trim().min(15).max(3000),
});

const regretInput = z.object({
  fullName: z.string().trim().min(3).max(200),
  idNumber: idNumberSchema,
  phone: z.string().trim().min(9).max(30),
  orderReference: z.string().trim().min(1).max(160),
  reason: z.string().trim().min(3).max(200),
  details: z.string().trim().max(3000).optional().transform((value) => value || "Sin detalle adicional"),
});

const queueRow = {
  id: legalRequests.id,
  ticketId: legalRequests.ticketId,
  kind: legalRequests.kind,
  fullName: legalRequests.fullName,
  idNumberLast4: legalRequests.idNumberLast4,
  phone: legalRequests.phone,
  email: legalRequests.email,
  orderReference: legalRequests.orderReference,
  incidentType: legalRequests.incidentType,
  reason: legalRequests.reason,
  details: legalRequests.details,
  status: legalRequests.status,
  adminReply: legalRequests.adminReply,
  resolvedAt: legalRequests.resolvedAt,
  resolvedBy: legalRequests.resolvedBy,
  createdAt: legalRequests.createdAt,
};

export const legalRouter = createRouter({
  createClaim: publicQuery.input(claimInput).mutation(async ({ input, ctx }) => {
    return createRequest("claim", {
      fullName: input.fullName,
      idNumber: input.idNumber,
      phone: input.phone,
      email: input.email,
      orderReference: input.orderReference,
      incidentType: input.incidentType,
      reason: null,
      details: input.details,
    }, ctx.req);
  }),

  createRegret: publicQuery.input(regretInput).mutation(async ({ input, ctx }) => {
    return createRequest("regret", {
      fullName: input.fullName,
      idNumber: input.idNumber,
      phone: input.phone,
      email: null,
      orderReference: input.orderReference,
      incidentType: null,
      reason: input.reason,
      details: input.details,
    }, ctx.req);
  }),

  queue: adminQuery.input(z.object({
    kind: z.enum(["claim", "regret"]).optional(),
    status: z.enum(REQUEST_STATUSES).optional(),
    before: z.number().int().positive().optional(),
  })).query(async ({ input }) => {
    const conditions = [
      input.kind ? eq(legalRequests.kind, input.kind) : undefined,
      input.status ? eq(legalRequests.status, input.status) : undefined,
      input.before ? sql`${legalRequests.id} < ${input.before}` : undefined,
    ].filter(Boolean);
    return getDb()
      .select(queueRow)
      .from(legalRequests)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(legalRequests.id))
      .limit(51);
  }),

  detail: adminQuery.input(z.object({ id: z.number().int().positive() })).query(async ({ input }) => {
    const [row] = await getDb()
      .select({ ...queueRow, idNumberEncrypted: legalRequests.idNumberEncrypted })
      .from(legalRequests)
      .where(eq(legalRequests.id, input.id))
      .limit(1);
    if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "La solicitud no existe." });
    let idNumber: string;
    try {
      idNumber = unsealLegalField(row.idNumberEncrypted, `legal:${row.ticketId}`);
    } catch {
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "No pudimos leer la identificación de la solicitud." });
    }
    const { idNumberEncrypted: _encrypted, ...safeRow } = row;
    return { ...safeRow, idNumber };
  }),

  update: adminQuery.input(z.object({
    id: z.number().int().positive(),
    status: z.enum(["in_review", "resolved", "rejected"]),
    reply: z.string().trim().max(3000).optional(),
  })).mutation(async ({ input, ctx }) => {
    const adminId = ctx.admin?.id;
    if (!adminId) throw new TRPCError({ code: "UNAUTHORIZED" });
    const terminal = input.status === "resolved" || input.status === "rejected";
    const reply = input.reply?.trim() || "";
    if (terminal && reply.length < 3) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Escribe una respuesta antes de cerrar la solicitud." });
    }
    return getDb().transaction(async (tx) => {
      const [row] = await tx
        .select({ id: legalRequests.id, status: legalRequests.status })
        .from(legalRequests)
        .where(eq(legalRequests.id, input.id))
        .for("update");
      if (!row) throw new TRPCError({ code: "NOT_FOUND", message: "La solicitud no existe." });
      if (row.status === "resolved" || row.status === "rejected") {
        throw new TRPCError({ code: "CONFLICT", message: "La solicitud ya fue cerrada." });
      }
      const [updated] = await tx.update(legalRequests)
        .set({
          status: input.status,
          adminReply: reply || undefined,
          resolvedAt: terminal ? new Date() : null,
          resolvedBy: terminal ? adminId : undefined,
        })
        .where(eq(legalRequests.id, input.id))
        .returning({ id: legalRequests.id, ticketId: legalRequests.ticketId, status: legalRequests.status, resolvedAt: legalRequests.resolvedAt });
      return { success: true as const, request: updated };
    });
  }),

  deletionQueue: adminQuery.input(z.object({
    status: z.enum(DELETION_STATUSES).optional(),
    before: z.number().int().positive().optional(),
  })).query(async ({ input }) => {
    const conditions = [
      input.status ? eq(accountDeletionRequests.status, input.status) : undefined,
      input.before ? sql`${accountDeletionRequests.id} < ${input.before}` : undefined,
    ].filter(Boolean);
    return getDb()
      .select()
      .from(accountDeletionRequests)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(accountDeletionRequests.id))
      .limit(51);
  }),

  resolveDeletion: adminQuery.input(z.object({
    id: z.number().int().positive(),
    status: z.enum(["processed", "rejected"]),
    note: z.string().trim().min(3).max(2000),
  })).mutation(async ({ input, ctx }) => {
    const adminId = ctx.admin?.id;
    if (!adminId) throw new TRPCError({ code: "UNAUTHORIZED" });
    const [updated] = await getDb().update(accountDeletionRequests)
      .set({
        status: input.status,
        adminNote: input.note,
        processedBy: adminId,
        processedAt: new Date(),
      })
      .where(and(eq(accountDeletionRequests.id, input.id), eq(accountDeletionRequests.status, "pending")))
      .returning({ id: accountDeletionRequests.id, ticketId: accountDeletionRequests.ticketId, status: accountDeletionRequests.status, processedAt: accountDeletionRequests.processedAt });
    if (!updated) {
      throw new TRPCError({ code: "CONFLICT", message: "La solicitud ya fue procesada o no existe." });
    }
    return { success: true as const, request: updated };
  }),
});
