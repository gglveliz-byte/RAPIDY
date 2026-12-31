import { createCipheriv, createDecipheriv, hkdfSync, randomBytes, randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { and, desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { appSettings, drivers, walletBankAccounts, walletRequests } from "@db/schema";
import { adminQuery, createRouter, driverQuery, participantQuery } from "./middleware";
import { getDb } from "./queries/connection";
import { pauseKey, newOrderAccess, lockWallet, requireWallet, walletBalance, walletEnabled } from "./lib/driver-wallet";
import { env } from "./lib/env";

const bankSchema = z.object({
  bank: z.string().trim().min(2).max(100),
  accountType: z.enum(["savings", "checking"]),
  accountNumber: z.string().trim().regex(/^\d{4,24}$/),
  holderName: z.string().trim().min(3).max(120),
});
const reference = z.string().trim().min(4).max(80).regex(/^[a-zA-Z0-9 -]+$/)
  .transform(s => s.replace(/[ -]+/g, "").toUpperCase()).refine(s => s.length >= 4);
const maxBytes = 2 * 1024 * 1024;
const proof = z.string().max(Math.ceil(maxBytes / 3) * 4 + 30).refine(input => {
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(input);
  if (!m) return false;
  const b = Buffer.from(m[2], "base64");
  if (b.length < 16 || b.length > maxBytes || b.toString("base64") !== m[2]) return false;
  if (m[1] === "jpeg") return b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff && b.at(-2) === 0xff && b.at(-1) === 0xd9;
  if (m[1] === "png") return b.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex")) && b.subarray(12,16).toString() === "IHDR";
  return b.subarray(0,4).toString() === "RIFF" && b.subarray(8,12).toString() === "WEBP";
}, "Adjunta un comprobante JPG, PNG o WebP de hasta 2 MB.");
const base = z.object({
  amountCents: z.number().int().min(1).max(10_000_000),
  idempotencyKey: z.string().trim().min(8).max(100),
});
const statuses = z.enum(["pending", "confirmed", "rejected"]);

function key() {
  const secret = process.env.RAPIDY_WALLET_DATA_KEY || (env.isProduction ? "" : env.appSecret);
  if (secret.length < 32) throw new Error("Falta el secreto de cifrado de billetera");
  return Buffer.from(hkdfSync("sha256", secret, "rapidy", "wallet-v1", 32));
}
function seal(value: string, scope: string) {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(scope));
  const bytes = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), bytes].map(b => b.toString("base64url")).join(".");
}
function unseal(value: string, scope: string) {
  const parts = value.split(".");
  if (parts.length !== 3 || parts.some(part => !/^[A-Za-z0-9_-]+$/.test(part))) {
    throw new Error("Dato cifrado inválido");
  }
  const [iv, tag, body] = parts.map(v => Buffer.from(v, "base64url"));
  if (iv.length !== 12 || tag.length !== 16) throw new Error("Dato cifrado inválido");
  const cipher = createDecipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(scope));
  cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(body), cipher.final()]).toString("utf8");
}
const bank = (value: string | null | undefined, scope: string) =>
  value ? bankSchema.parse(JSON.parse(unseal(value, scope))) : null;
const selectRequest = {
  id: walletRequests.id, driverId: walletRequests.driverId, status: walletRequests.status,
  kind: walletRequests.kind, reference: walletRequests.reference, reason: walletRequests.reason,
  amountCents: walletRequests.amountCents, createdAt: walletRequests.createdAt, resolvedAt: walletRequests.resolvedAt,
  hasProof: sql<boolean>`${walletRequests.proofEncrypted} is not null`,
};

async function request(driverId: number, kind: "withdrawal" | "debt_payment",
  input: z.infer<typeof base> & { reference?: string; proof?: string }) {
  requireWallet();
  return getDb().transaction(async tx => {
    await lockWallet(tx, driverId);
    const [previous] = await tx.select({ ...selectRequest, proofEncrypted: walletRequests.proofEncrypted })
      .from(walletRequests).where(and(eq(walletRequests.driverId, driverId), eq(walletRequests.idempotencyKey, input.idempotencyKey)));
    if (previous) {
      const { proofEncrypted, ...stored } = previous;
      if (previous.kind !== kind || previous.amountCents !== input.amountCents ||
        (kind === "debt_payment" && (previous.reference !== input.reference ||
          (proofEncrypted ? unseal(proofEncrypted, `proof:${previous.id}`) : null) !== input.proof))) {
        throw new TRPCError({ code: "CONFLICT", message: "La solicitud ya existe con otros datos." });
      }
      return stored;
    }
    const id = randomUUID(), balance = await walletBalance(tx, driverId);
    let bankSnapshot: string | undefined;
    if (kind === "withdrawal") {
      if (balance.withdrawalFrozen || input.amountCents > balance.availableCents) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: balance.withdrawalFrozen
          ? "Paga el saldo pendiente antes de solicitar un retiro." : "El monto supera tu saldo disponible." });
      }
      const [account] = await tx.select().from(walletBankAccounts).where(eq(walletBankAccounts.driverId, driverId));
      if (!account) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Registra tu cuenta bancaria antes de retirar." });
      bankSnapshot = seal(unseal(account.encrypted, `account:${driverId}`), `snapshot:${id}`);
    } else {
      if (!balance.platformBankDetails.trim()) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "El administrador aún no configura una cuenta para recibir pagos." });
      if (input.amountCents > balance.debtCents - balance.pendingDebtCents) {
        throw new TRPCError({ code: "PRECONDITION_FAILED", message: "El monto supera la deuda pendiente sin comprobante." });
      }
    }
    const [created] = await tx.insert(walletRequests).values({
      id, driverId, kind, amountCents: input.amountCents, idempotencyKey: input.idempotencyKey,
      bankSnapshot, reference: input.reference, proofEncrypted: input.proof ? seal(input.proof, `proof:${id}`) : undefined,
    }).returning(selectRequest);
    return created;
  });
}

export const walletRouter = createRouter({
  myAccess: driverQuery.query(({ctx})=>newOrderAccess(getDb(),ctx.driver.id)),
  adminAccess: adminQuery.input(z.object({driverId:z.number().int().positive()}))
    .query(({input})=>newOrderAccess(getDb(),input.driverId)),
  setOrderPause: adminQuery.input(z.object({driverId:z.number().int().positive(),paused:z.boolean()}))
    .mutation(({input,ctx})=>getDb().transaction(async tx=>{
      const [driver]=await tx.select({id:drivers.id}).from(drivers).where(eq(drivers.id,input.driverId)).for("update");
      if(!driver) throw new TRPCError({code:"NOT_FOUND",message:"Repartidor no encontrado."});
      await lockWallet(tx,driver.id);
      const record={key:pauseKey(driver.id),value:String(input.paused),updatedBy:ctx.admin.id,updatedAt:new Date()};
      await tx.insert(appSettings).values(record).onConflictDoUpdate({target:appSettings.key,set:record});
      return newOrderAccess(tx,driver.id);
    })),
  getMine: driverQuery.query(async ({ ctx }) => {
    if (!walletEnabled()) return { enabled: false, availableCents: 0, reservedCents: 0, paidCents: 0, debtCents: 0,
      pendingDebtCents: 0, debtDueAt: null, withdrawalFrozen: false, ordersBlocked: false, platformBankDetails: "", bankAccount: null, requests: [] };
    const driverId = ctx.driver.id;
    return getDb().transaction(async tx => {
      await lockWallet(tx, driverId);
      const balance = await walletBalance(tx, driverId);
      const [account] = await tx.select().from(walletBankAccounts).where(eq(walletBankAccounts.driverId, driverId));
      const requests = await tx.select(selectRequest).from(walletRequests).where(eq(walletRequests.driverId, driverId))
        .orderBy(desc(walletRequests.createdAt)).limit(100);
      return { enabled: true, ...balance, requests, bankAccount: bank(account?.encrypted, `account:${driverId}`) };
    });
  }),
  saveBankAccount: driverQuery.input(bankSchema).mutation(async ({ ctx, input }) => {
    requireWallet();
    const driverId = ctx.driver.id;
    const encrypted = seal(JSON.stringify(input), `account:${driverId}`);
    await getDb().insert(walletBankAccounts).values({ driverId, encrypted })
      .onConflictDoUpdate({ target: walletBankAccounts.driverId, set: { encrypted, updatedAt: new Date() } });
    return { success: true };
  }),
  requestWithdrawal: driverQuery.input(base).mutation(({ ctx, input }) => request(ctx.driver.id, "withdrawal", input)),
  reportDebtPayment: driverQuery.input(base.extend({ reference, proof })).mutation(({ ctx, input }) => request(ctx.driver.id, "debt_payment", input)),
  adminList: adminQuery.input(z.object({ status: statuses.optional(), limit: z.number().int().min(1).max(100).default(50) }))
    .query(async ({ input, ctx }) => {
      if (!walletEnabled()) return { enabled: false, requests: [] };
      const rows = await getDb().select({ ...selectRequest, bankSnapshot: walletRequests.bankSnapshot, claimedBy: walletRequests.claimedBy, driverName: drivers.name })
        .from(walletRequests).innerJoin(drivers, eq(drivers.id, walletRequests.driverId))
        .where(input.status ? eq(walletRequests.status, input.status) : undefined).orderBy(desc(walletRequests.createdAt)).limit(input.limit);
      return { enabled: true, requests: rows.map(({ bankSnapshot, ...row }) => ({ ...row, claim: row.claimedBy === null ? ("unclaimed" as const) : row.claimedBy === ctx.admin.id ? ("mine" as const) : ("other" as const),
        bankAccount: row.status === "pending" && row.claimedBy === ctx.admin.id ? bank(bankSnapshot, `snapshot:${row.id}`) : null })) };
    }),
  claimWithdrawal: adminQuery.input(z.object({ id: z.string().uuid(), action: z.enum(["claim", "release"]) }))
    .mutation(async ({ ctx, input }) => {
      requireWallet();
      return getDb().transaction(async tx => {
        const filter = eq(walletRequests.id, input.id);
        const [first] = await tx.select({ driverId: walletRequests.driverId }).from(walletRequests).where(filter);
        if (!first) throw new TRPCError({ code: "NOT_FOUND" });
        await lockWallet(tx, first.driverId);
        const [row] = await tx.select().from(walletRequests).where(filter).for("update");
        if (!row || row.status !== "pending" || row.kind !== "withdrawal") {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "El retiro ya no está pendiente." });
        }
        if (row.claimedBy !== null && row.claimedBy !== ctx.admin.id) {
          throw new TRPCError({ code: "CONFLICT", message: "Otro administrador ya está procesando este retiro." });
        }
        if (input.action === "claim" && row.claimedBy === null && (await walletBalance(tx, row.driverId)).withdrawalFrozen) {
          throw new TRPCError({ code: "PRECONDITION_FAILED", message: "El repartidor tiene una deuda pendiente; no inicies la transferencia." });
        }
        if (input.action === "claim" && row.claimedBy !== null) return { success: true };
        await tx.update(walletRequests).set(input.action === "claim"
          ? { claimedBy: ctx.admin.id, claimedAt: new Date() }
          : { claimedBy: null, claimedAt: null }).where(filter);
        return { success: true };
      });
    }),
  resolve: adminQuery.input(z.object({ id: z.string().uuid(), action: z.enum(["confirm", "reject"]), reference: reference.optional(),
    proof: proof.optional(), reason: z.string().trim().min(3).max(300).optional() }))
    .mutation(async ({ input, ctx }) => {
      requireWallet();
      try {
        return await getDb().transaction(async tx => {
          const filter = eq(walletRequests.id, input.id);
          const [first] = await tx.select({ driverId: walletRequests.driverId }).from(walletRequests).where(filter);
          if (!first) throw new TRPCError({ code: "NOT_FOUND" });
          await lockWallet(tx, first.driverId);
          const [row] = await tx.select().from(walletRequests).where(filter).for("update");
          if (!row) throw new TRPCError({ code: "NOT_FOUND" });
          if (row.kind === "withdrawal" && row.claimedBy !== null && row.claimedBy !== ctx.admin.id) {
            throw new TRPCError({ code: "CONFLICT", message: "Solo el administrador que tomó el retiro puede resolverlo." });
          }
          const status = input.action === "reject" ? "rejected" : "confirmed";
          if (row.status === status) {
            const [current] = await tx.select(selectRequest).from(walletRequests).where(filter);
            return current;
          }
          if (row.status !== "pending") throw new TRPCError({ code: "CONFLICT", message: "La solicitud ya fue resuelta." });
          if (row.kind === "withdrawal" && status === "confirmed" && row.claimedBy !== ctx.admin.id) {
            throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Toma el retiro antes de registrar la transferencia." });
          }
          if (status === "rejected" && !input.reason) throw new TRPCError({ code: "BAD_REQUEST", message: "Indica el motivo." });
          if (status === "confirmed" && row.kind === "debt_payment" && (!row.reference || !row.proofEncrypted)) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Falta referencia o comprobante del depósito." });
          }
          if (status === "confirmed" && row.kind === "withdrawal" && (!input.proof || !input.reference)) {
            throw new TRPCError({ code: "BAD_REQUEST", message: "Registra referencia y comprobante del pago." });
          }
          const [updated] = await tx.update(walletRequests).set({
            status, resolvedAt: new Date(), resolvedBy: ctx.admin.id, reason: input.reason,
            ...(status === "confirmed" && row.kind === "withdrawal" ? {
              reference: input.reference, proofEncrypted: seal(input.proof!, `proof:${row.id}`),
            } : {}),
          }).where(filter).returning(selectRequest);
          return updated;
        });
      } catch (e) {
        const code = (e as { code?: string; cause?: { code?: string } })?.code ?? (e as { cause?: { code?: string } })?.cause?.code;
        if (code === "23505") throw new TRPCError({ code: "CONFLICT", message: "La referencia bancaria ya se confirmó en otra solicitud." });
        throw e;
      }
    }),
  getProof: participantQuery.input(z.object({ id: z.string().uuid(), as: z.enum(["driver", "admin"]).default("driver") })).query(async ({ input, ctx }) => {
    requireWallet();
    if (input.as === "admin" ? !ctx.admin : !ctx.driver) throw new TRPCError({ code: "FORBIDDEN" });
    const [row] = await getDb().select({ proofEncrypted: walletRequests.proofEncrypted }).from(walletRequests)
      .where(and(eq(walletRequests.id, input.id), input.as === "admin" ? undefined : eq(walletRequests.driverId, ctx.driver!.id)));
    return { proof: row?.proofEncrypted ? unseal(row.proofEncrypted, `proof:${input.id}`) : null };
  }),
});
