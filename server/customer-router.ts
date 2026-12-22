import { storePushToken } from "../contracts/pushChannel";
import { z } from "zod";
import { and, desc, eq, gte, isNull, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import crypto from "node:crypto";
import * as cookie from "cookie";
import { createRouter, publicQuery, customerQuery, adminQuery } from "./middleware";
import { getDb } from "./queries/connection";
import { accountDeletionRequests, customers, otpVerifications } from "@db/schema";
import {
  setCustomerCookies,
  clearCustomerCookies,
  verifyRefreshTokenPayload,
  signRegistrationToken,
  verifyRegistrationToken,
} from "./customer-auth";
import {
  normalizePhone,
  sendOtp,
  verifyOtpWithProvider,
  hashOtpCode,
  compareOtpCode,
  isDevOtpId,
} from "./lib/otp";
import { safeCustomer } from "./lib/order-access";
import { env } from "./lib/env";
import { getClientIp } from "./lib/client-ip";
import { guayaquilDateKey } from "./lib/dates";

const PHONE_WINDOW_MS = 10 * 60_000;
const PHONE_MAX_PER_WINDOW = 3;
const IP_WINDOW_MS = 60 * 60_000;
const IP_MAX_PER_WINDOW = 20;

function clientIp(req: Request): string | null {
  return getClientIp(req);
}

function phoneVariants(phone: string): string[] {
  const variants = new Set([phone]);
  if (phone.startsWith("593")) variants.add(`0${phone.slice(3)}`);
  return [...variants];
}

type OtpTx = Parameters<Parameters<ReturnType<typeof getDb>["transaction"]>[0]>[0];
type QueryExecutor = OtpTx | ReturnType<typeof getDb>;

async function findCustomerByPhone(phone: string, executor?: QueryExecutor) {
  const db = executor ?? getDb();
  const variants = phoneVariants(phone);
  const rows = await db
    .select()
    .from(customers)
    .where(
      and(
        sql`REGEXP_REPLACE(${customers.phone}, '[^0-9]', '', 'g') IN (${sql.join(
          variants.map((v) => sql`${v}`),
          sql`, `,
        )})`,
        isNull(customers.deletedAt),
      ),
    )
    .limit(2);
  if (rows.length > 1) throw new TRPCError({ code: "CONFLICT", message: "Este número necesita revisión. Contacta con soporte." });
  return rows[0] ?? null;
}

async function enforceOtpRateLimit(phone: string, ip: string | null, db: QueryExecutor) {
  const now = Date.now();

  const phoneRows = await db
    .select({ id: otpVerifications.id })
    .from(otpVerifications)
    .where(
      and(
        eq(otpVerifications.phone, phone),
        gte(otpVerifications.createdAt, new Date(now - PHONE_WINDOW_MS)),
      ),
    );

  if (phoneRows.length >= PHONE_MAX_PER_WINDOW) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Pediste demasiados códigos. Espera unos minutos antes de intentar de nuevo.",
    });
  }

  const lastRow = await db
    .select({ createdAt: otpVerifications.createdAt })
    .from(otpVerifications)
    .where(eq(otpVerifications.phone, phone))
    .orderBy(desc(otpVerifications.createdAt))
    .limit(1);

  if (lastRow[0] && now - lastRow[0].createdAt.getTime() < 45_000) {
    throw new TRPCError({
      code: "TOO_MANY_REQUESTS",
      message: "Espera 45 segundos antes de pedir otro código.",
    });
  }

  if (ip) {
    const ipRows = await db
      .select({ id: otpVerifications.id })
      .from(otpVerifications)
      .where(
        and(
          eq(otpVerifications.ip, ip),
          gte(otpVerifications.createdAt, new Date(now - IP_WINDOW_MS)),
        ),
      );
    if (ipRows.length >= IP_MAX_PER_WINDOW) {
      throw new TRPCError({
        code: "TOO_MANY_REQUESTS",
        message: "Demasiadas solicitudes desde esta conexión. Intenta más tarde.",
      });
    }
  }
}

export const customerRouter = createRouter({
  requestOtp: publicQuery
    .input(
      z.object({
        phone: z.string().min(6).max(30),
        purpose: z.enum(["login", "register"]).default("login"),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const phone = normalizePhone(input.phone);
      const ip = clientIp(ctx.req);
      const db = getDb();

      // Reserva el intento de forma atómica antes de llamar al proveedor:
      // peticiones concurrentes del mismo teléfono/IP no pueden saltarse el
      // límite de 3/10 min ni el cooldown de 45 s.
      const reserved = await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"otp-phone:" + phone}))`);
        if (ip) {
          await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"otp-ip:" + ip}))`);
        }
        await enforceOtpRateLimit(phone, ip, tx);
        const [row] = await tx
          .insert(otpVerifications)
          .values({
            phone,
            otpId: null,
            codeHash: null,
            provider: "neurochat",
            purpose: input.purpose,
            status: "pending",
            ip,
            expiresAt: new Date(Date.now() + env.otpExpiryMinutes * 60_000),
          })
          .returning({ id: otpVerifications.id });
        return row;
      });

      let result: Awaited<ReturnType<typeof sendOtp>>;
      try {
        result = await sendOtp(phone);
      } catch (error) {
        // El intento fallido también cuenta para el rate limit: evita martillar al
        // proveedor cuando está caído. La fila es auditoría; no se loggea PII.
        try {
          await db
            .update(otpVerifications)
            .set({ status: "send_failed" })
            .where(eq(otpVerifications.id, reserved.id));
        } catch {
          console.warn("[OTP] no se pudo registrar el intento fallido de envío");
        }
        throw error;
      }

      const codeHash = result.devCode ? await hashOtpCode(result.devCode) : null;
      await db
        .update(otpVerifications)
        .set({
          otpId: result.otpId,
          codeHash,
          provider: result.provider,
          expiresAt: result.expiresAt,
        })
        .where(
          and(
            eq(otpVerifications.id, reserved.id),
            eq(otpVerifications.status, "pending"),
          ),
        );

      return {
        success: true,
        otpId: result.otpId,
        expiresAt: result.expiresAt,
        channel: result.provider === "neurochat" ? "whatsapp" : "dev",
        devCode: env.isProduction ? undefined : result.devCode,
      };
    }),

  verifyOtp: publicQuery
    .input(
      z.object({
        phone: z.string().min(6).max(30),
        otpId: z.string().min(3).max(120),
        code: z.string().regex(/^\d{4,8}$/, "El código debe tener entre 4 y 8 dígitos"),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const phone = normalizePhone(input.phone);

      if ((env.isProduction && isDevOtpId(input.otpId)) || input.otpId.startsWith("reviewer:")) {
        // Un OTP de desarrollo jamás puede verificar sesiones en producción.
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "El código no existe o ya fue utilizado. Pide uno nuevo.",
        });
      }
      const db = getDb();

      const rows = await db
        .select()
        .from(otpVerifications)
        .where(
          and(
            eq(otpVerifications.phone, phone),
            eq(otpVerifications.otpId, input.otpId),
            eq(otpVerifications.status, "pending"),
          ),
        )
        .orderBy(desc(otpVerifications.createdAt))
        .limit(1);

      const record = rows[0];
      if (!record) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "El código no existe o ya fue utilizado. Pide uno nuevo.",
        });
      }
      if (record.expiresAt.getTime() < Date.now()) {
        await db
          .update(otpVerifications)
          .set({ status: "expired" })
          .where(eq(otpVerifications.id, record.id));
        throw new TRPCError({ code: "BAD_REQUEST", message: "El código expiró. Pide uno nuevo." });
      }
      if (record.attempts >= 3) {
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: "Superaste los 3 intentos. Pide un código nuevo.",
        });
      }

      // Incremento atómico: dos verificaciones concurrentes no pueden superar 3 intentos.
      const claimedRows = await db
        .update(otpVerifications)
        .set({ attempts: sql`${otpVerifications.attempts} + 1` })
        .where(
          and(
            eq(otpVerifications.id, record.id),
            eq(otpVerifications.status, "pending"),
            sql`${otpVerifications.attempts} < 3`,
          ),
        )
        .returning({ attempts: otpVerifications.attempts });

      const currentAttempt = claimedRows[0]?.attempts;
      if (currentAttempt === undefined) {
        const [latest] = await db
          .select({ status: otpVerifications.status })
          .from(otpVerifications)
          .where(eq(otpVerifications.id, record.id))
          .limit(1);
        if (!latest || latest.status !== "pending") {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "El código no existe o ya fue utilizado. Pide uno nuevo.",
          });
        }
        throw new TRPCError({
          code: "TOO_MANY_REQUESTS",
          message: "Superaste los 3 intentos. Pide un código nuevo.",
        });
      }

      let valid = false;
      let providerStatus = "pending";

      if (isDevOtpId(input.otpId)) {
        valid = await compareOtpCode(input.code, record.codeHash);
        providerStatus = valid ? "verified" : "pending";
      } else {
        try {
          const provider = await verifyOtpWithProvider(input.otpId, input.code);
          valid = provider.valid;
          providerStatus = provider.status;
        } catch (error) {
          // Si el proveedor falla (timeout/red/respuesta inválida), el código
          // no fue evaluado: devolvemos el intento local solo si nadie más lo
          // incrementó mientras tanto.
          await db
            .update(otpVerifications)
            .set({ attempts: sql`${otpVerifications.attempts} - 1` })
            .where(
              and(
                eq(otpVerifications.id, record.id),
                eq(otpVerifications.status, "pending"),
                eq(otpVerifications.attempts, currentAttempt),
              ),
            );
          throw error;
        }
      }

      if (!valid) {
        if (["failed", "expired", "max_attempts", "not_found"].includes(providerStatus)) {
          await db
            .update(otpVerifications)
            .set({ status: providerStatus === "max_attempts" ? "failed" : providerStatus })
            .where(
              and(
                eq(otpVerifications.id, record.id),
                eq(otpVerifications.status, "pending"),
              ),
            );
        }
        const remaining = Math.max(0, 3 - currentAttempt);
        throw new TRPCError({
          code: "BAD_REQUEST",
          message:
            remaining > 0
              ? `Código incorrecto. Te quedan ${remaining} intento${remaining === 1 ? "" : "s"}.`
              : "Código incorrecto. Pide uno nuevo.",
        });
      }

      const [consumed] = await db
        .update(otpVerifications)
        .set({ status: "verified", consumedAt: new Date() })
        .where(and(eq(otpVerifications.id, record.id), eq(otpVerifications.status, "pending"),
          sql`${otpVerifications.expiresAt} > now()`))
        .returning({ id: otpVerifications.id });
      if (!consumed) throw new TRPCError({
        code: "BAD_REQUEST", message: "El código expiró o ya se usó. Pide uno nuevo.",
      });

      const customer = await findCustomerByPhone(phone);

      if (customer) {
        await setCustomerCookies(
          ctx.resHeaders,
          ctx.req.headers,
          customer.id,
          customer.sessionVersion ?? 0,
        );
        return {
          success: true,
          isNew: false as const,
          customer: safeCustomer(customer),
        };
      }

      const registrationToken = await signRegistrationToken(phone);
      return {
        success: true,
        isNew: true as const,
        registrationToken,
        phone,
      };
    }),

  /** @deprecated El acceso es por OTP de WhatsApp. Se mantiene para dar un error claro. */
  login: publicQuery
    .input(z.object({ phone: z.string() }))
    .mutation(async () => {
      throw new TRPCError({
        code: "PRECONDITION_FAILED",
        message: "Por seguridad, ahora debes verificar tu número con un código de WhatsApp.",
      });
    }),

  register: publicQuery
    .input(
      z.object({
        firstName: z.string().trim().min(1).max(100),
        lastName: z.string().trim().min(1).max(100),
        phone: z.string().min(6).max(30),
        address: z.string().trim().min(3).max(500),
        registrationToken: z.string().min(10),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const phone = normalizePhone(input.phone);
      const tokenPhone = await verifyRegistrationToken(input.registrationToken);
      if (!tokenPhone || tokenPhone !== phone) {
        throw new TRPCError({
          code: "UNAUTHORIZED",
          message: "La verificación del teléfono expiró. Vuelve a pedir el código.",
        });
      }

      const db = getDb();
      const customer = await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"register:" + phone}))`);
        const existing = await findCustomerByPhone(phone, tx);
        if (existing) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "Ya existe una cuenta con este número. Inicia sesión con tu código de WhatsApp.",
          });
        }
        const inserted = await tx
          .insert(customers)
          .values({
            firstName: input.firstName,
            lastName: input.lastName,
            phone,
            address: input.address,
          })
          .returning();
        return inserted[0];
      });

      await setCustomerCookies(
        ctx.resHeaders,
        ctx.req.headers,
        customer.id,
        customer.sessionVersion ?? 0,
      );
      return { success: true, customer: safeCustomer(customer) };
    }),

  checkAuth: publicQuery.query(async ({ ctx }) => {
    return { customer: ctx.customer ? safeCustomer(ctx.customer) : null };
  }),

  refresh: publicQuery.mutation(async ({ ctx }) => {
    const cookies = cookie.parse(ctx.req.headers.get("cookie") || "");
    const refreshToken = cookies["refresh_token"];
    if (!refreshToken) return { success: false, customer: null };

    const payload = await verifyRefreshTokenPayload(refreshToken);
    if (!payload) {
      clearCustomerCookies(ctx.resHeaders, ctx.req.headers);
      return { success: false, customer: null };
    }

    const db = getDb();
    const result = await db.select().from(customers).where(eq(customers.id, payload.customerId));
    const customer = result[0];
    if (
      !customer ||
      customer.deletedAt ||
      (customer.sessionVersion ?? 0) !== payload.sessionVersion
    ) {
      clearCustomerCookies(ctx.resHeaders, ctx.req.headers);
      return { success: false, customer: null };
    }

    const session = await setCustomerCookies(
      ctx.resHeaders,
      ctx.req.headers,
      customer.id,
      payload.sessionVersion,
    );
    if (!session) {
      clearCustomerCookies(ctx.resHeaders, ctx.req.headers);
      return { success: false, customer: null };
    }
    return { success: true, customer: safeCustomer(customer) };
  }),

  logout: publicQuery.mutation(async ({ ctx }) => {
    if (ctx.customer) {
      const db = getDb();
      await db
        .update(customers)
        .set({
          fcmToken: null,
          sessionVersion: sql`coalesce(${customers.sessionVersion}, 0) + 1`,
        })
        .where(eq(customers.id, ctx.customer.id));
    }
    clearCustomerCookies(ctx.resHeaders, ctx.req.headers);
    return { success: true };
  }),

  getById: adminQuery
    .input(z.object({ id: z.number().int().positive() }))
    .query(async ({ input }) => {
      const db = getDb();
      const result = await db.select().from(customers).where(eq(customers.id, input.id));
      return result[0] ? safeCustomer(result[0]) : null;
    }),

  update: customerQuery
    .input(
      z.object({
        firstName: z.string().trim().min(1).max(100).optional(),
        lastName: z.string().trim().min(1).max(100).optional(),
        address: z.string().trim().min(3).max(500).optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const db = getDb();
      const customerId = ctx.customer!.id;
      const data: Record<string, string> = {};
      if (input.firstName !== undefined) data.firstName = input.firstName;
      if (input.lastName !== undefined) data.lastName = input.lastName;
      if (input.address !== undefined) data.address = input.address;

      if (Object.keys(data).length > 0) {
        await db.update(customers).set(data).where(eq(customers.id, customerId));
      }
      const result = await db.select().from(customers).where(eq(customers.id, customerId));
      return safeCustomer(result[0]);
    }),

  list: adminQuery.query(async () => {
    const db = getDb();
    const rows = await db.select().from(customers).orderBy(desc(customers.createdAt)).limit(500);
    return rows.map(safeCustomer);
  }),

  registerDeviceToken: customerQuery
    .input(z.object({ token: z.string().min(10).max(4096), alertChannelV2: z.boolean().default(false) }))
    .mutation(async ({ input, ctx }) => {
      const db = getDb();
      await db
        .update(customers)
        .set({ fcmToken: storePushToken(input.token, input.alertChannelV2) })
        .where(eq(customers.id, ctx.customer!.id));
      return { success: true };
    }),

  unregisterDeviceToken: customerQuery.mutation(async ({ ctx }) => {
    const db = getDb();
    await db.update(customers).set({ fcmToken: null }).where(eq(customers.id, ctx.customer!.id));
    return { success: true };
  }),

  /** Baja autenticada: anonimiza PII y revoca todas las sesiones. */
  deleteAccount: customerQuery.mutation(async ({ ctx }) => {
    const db = getDb();
    const customerId = ctx.customer!.id;
    const anonymizedPhone = `del_${customerId.toString(36)}_${crypto.randomUUID().slice(0, 8)}`;

    await db
      .update(customers)
      .set({
        firstName: "Cuenta",
        lastName: "Eliminada",
        phone: anonymizedPhone,
        address: "",
        fcmToken: null,
        deletedAt: new Date(),
        sessionVersion: sql`coalesce(${customers.sessionVersion}, 0) + 1`,
      })
      .where(eq(customers.id, customerId));

    clearCustomerCookies(ctx.resHeaders, ctx.req.headers);
    return { success: true };
  }),

  /** Solicitud pública para usuarios que ya no pueden iniciar sesión. */
  requestDeletion: publicQuery
    .input(
      z.object({
        phone: z.string().min(6).max(30),
        fullName: z.string().trim().min(2).max(200),
        role: z.enum(["customer", "driver", "merchant"]).default("customer"),
        reason: z.string().trim().max(1000).optional(),
      }),
    )
    .mutation(async ({ input, ctx }) => {
      const phone = normalizePhone(input.phone);
      const db = getDb();
      const ip = clientIp(ctx.req);
      const since = new Date(Date.now() - 60 * 60_000);
      const ticket = await db.transaction(async (tx) => {
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"deletion-phone:" + phone}))`);
        if (ip) {
          await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${"deletion-ip:" + ip}))`);
        }
        const recent = await tx
          .select({ id: accountDeletionRequests.id })
          .from(accountDeletionRequests)
          .where(
            and(
              eq(accountDeletionRequests.phone, phone),
              gte(accountDeletionRequests.createdAt, since),
            ),
          )
          .limit(3);
        if (recent.length >= 3) {
          throw new TRPCError({
            code: "TOO_MANY_REQUESTS",
            message: "Ya recibimos tu solicitud. Te contactaremos pronto.",
          });
        }
        if (ip) {
          const [ipCount] = await tx
            .select({ total: sql<number>`count(*)::int` })
            .from(accountDeletionRequests)
            .where(and(eq(accountDeletionRequests.ip, ip), gte(accountDeletionRequests.createdAt, since)));
          if ((ipCount?.total ?? 0) >= 10) {
            throw new TRPCError({
              code: "TOO_MANY_REQUESTS",
              message: "Demasiadas solicitudes desde esta conexión. Intenta más tarde.",
            });
          }
        }
        const [inserted] = await tx.insert(accountDeletionRequests).values({
          ticketId: `BAJA-EC-${guayaquilDateKey().slice(0, 4)}-${crypto.randomInt(100000, 999999)}`,
          phone,
          fullName: input.fullName,
          role: input.role,
          reason: input.reason,
          ip,
        }).returning({ ticketId: accountDeletionRequests.ticketId, requestedAt: accountDeletionRequests.createdAt });
        return inserted;
      });
      if (!ticket) throw new TRPCError({
        code: "INTERNAL_SERVER_ERROR", message: "No pudimos confirmar el registro de la solicitud.",
      });
      return { success: true, ...ticket };
    }),
});