import { createHmac, randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { and, count, desc, eq, gte, lt, sql } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { categories, commerces, drivers, partnerApplications as applications, partnerDocuments, users } from "@db/schema";
import { normalizePhone } from "./lib/otp";
import { env } from "./lib/env";
import { getDb } from "./queries/connection";
import { adminQuery, createRouter, publicQuery } from "./middleware";
import { emit } from "./events";
import { encryptPartnerDocument, readPartnerDocument } from "./lib/partner-documents";
import { isPartnerPoint } from "@contracts/partner-location";
import { getClientIp } from "./lib/client-ip";

const textField = (min: number, max: number) => z.string().trim().min(min).max(max);
const applicant = z.object({
  name: textField(2, 200), phone: textField(6, 40), zone: textField(2, 120),
  password: z.string().min(10, "Usa al menos 10 caracteres.").refine(value => Buffer.byteLength(value, "utf8") <= 72, "La contraseña es demasiado larga."),
  accepted: z.literal(true),
});
const photo = z.string().min(24).max(934000);
const pin = z.object({ lat: z.number(), lng: z.number() }).refine(v => isPartnerPoint(v.lat, v.lng), "Coordenadas inválidas.");
const licenseType = z.enum(["A", "A1", "B", "C", "C1", "D", "D1", "E", "E1", "F", "G", "Otra"]);
const submitSchema = z.discriminatedUnion("kind", [
  applicant.extend({ kind: z.literal("merchant"), email: z.string().trim().email().max(200),
    businessName: textField(2, 200), categoryId: z.number().int().positive(), address: textField(5, 400), pin: pin.optional(), photo }).strict(),
  applicant.extend({ kind: z.literal("driver"), vehicle: z.enum(["Moto", "Bicicleta", "Auto"]),
    plate: z.string().trim().regex(/^[A-Za-z0-9 -]{3,12}$/, "Revisa la placa.").optional(),
    licenseType: licenseType.optional(), photo: photo.optional() }).strict(),
]).superRefine((v, ctx) => {
  if (v.kind === "driver" && v.vehicle !== "Bicicleta" && !v.plate) {
    ctx.addIssue({ code: "custom", path: ["plate"], message: "Indica la placa del vehículo." });
  }
  if (v.kind === "driver" && v.vehicle !== "Bicicleta" && (!v.licenseType || !v.photo)) {
    ctx.addIssue({ code: "custom", path: ["photo"], message: "Indica el tipo y adjunta una foto de tu licencia." });
  }
  if (v.kind === "driver" && v.vehicle === "Bicicleta" && (v.photo || v.licenseType || v.plate)) {
    ctx.addIssue({ code: "custom", path: ["photo"], message: "No adjuntes una licencia ni una placa para bicicleta." });
  }
});
const state = z.enum(["pending", "approved", "rejected", "withdrawn"]);
const limited = () => new TRPCError({ code: "TOO_MANY_REQUESTS", message: "Se alcanzó el límite de solicitudes. Intenta más tarde." });
const conflict = () => new TRPCError({ code: "CONFLICT", message: "Ya existe una solicitud en revisión o un registro con esos datos. Si necesitas ayuda, contacta a RAPIDY." });
const digest = (scope: string, value: string) => createHmac("sha256", env.appSecret).update(scope + ":" + value).digest("hex");
const noStore = (headers: Headers) => headers.set("Cache-Control", "private, no-store");

export async function purgeClosedPartnerApplications() {
  // Applies only to the original application; independent partner accounts are not linked by cascade.
  await getDb().delete(applications).where(and(
    sql`${applications.state} in ('approved','rejected','withdrawn')`,
    lt(applications.reviewedAt, sql`now() - interval '30 days'`),
  ));
}

function sameDriverPhone(phone: string) {
  const aliases = phone.startsWith("593") ? [phone, phone.slice(3), "0" + phone.slice(3)] : [phone];
  return sql`regexp_replace(${drivers.phone}, '[^0-9]', '', 'g') IN (${sql.join(aliases.map(p => sql`${p}`), sql`, `)})`;
}

export const partnerRouter = createRouter({
  submit: publicQuery.input(submitSchema).mutation(async ({ input, ctx }) => {
    noStore(ctx.resHeaders);
    const phone = normalizePhone(input.phone);
    const email = input.kind === "merchant" ? input.email.toLowerCase() : null;
    const identityDigest = digest("partner-identity", email ?? phone);
    const source = getClientIp(ctx.req) ?? "unknown";
    const networkDigest = digest("partner-network", source);
    const db = getDb();
    try {
      const reference = await db.transaction(async tx => {
        // Serialize the brief rate/duplicate decision so simultaneous submits count.
        await tx.execute(sql`SELECT pg_advisory_xact_lock(624793118,1)`);
        const since = new Date(Date.now() - 3_600_000);
        const [[global], [network]] = await Promise.all([
          tx.select({ n: count() }).from(applications).where(gte(applications.createdAt, since)),
          tx.select({ n: count() }).from(applications).where(and(gte(applications.createdAt, since), eq(applications.networkDigest, networkDigest))),
        ]);
        if (global.n >= 120 || network.n >= 8) throw limited();
        const [pending] = await tx.select({ id: applications.id }).from(applications).where(and(
          eq(applications.identityDigest, identityDigest), eq(applications.kind, input.kind),
          eq(applications.state, "pending"),
        )).limit(1);
        if (pending) throw conflict();
        if (input.kind === "merchant") {
          const [category] = await tx.select({ id: categories.id }).from(categories).where(eq(categories.id, input.categoryId)).limit(1);
          if (!category) throw new TRPCError({ code: "BAD_REQUEST", message: "Elige una categoría vigente." });
          const [existing] = await tx.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${email}`).limit(1);
          if (existing) throw conflict();
        } else {
          const [existing] = await tx.select({ id: drivers.id }).from(drivers).where(sameDriverPhone(phone)).limit(1);
          if (existing) throw conflict();
        }
        const id = randomUUID();
        const encrypted = input.photo ? encryptPartnerDocument(id, input.photo) : null;
        await tx.insert(applications).values({
          id, kind: input.kind, identityDigest, networkDigest, name: input.name, phone, email, zone: input.zone,
          passwordHash: await bcrypt.hash(input.password, 10),
          ...(input.kind === "merchant" ? { businessName: input.businessName, categoryId: input.categoryId, address: input.address,
                latitude: input.pin?.lat.toFixed(8), longitude: input.pin?.lng.toFixed(8) }
            : { vehicle: input.vehicle, plate: input.plate?.toUpperCase(), licenseType: input.licenseType }),
        });
        if (encrypted) await tx.insert(partnerDocuments).values({ applicationId: id, mimeType: "image/jpeg", encrypted });
        return id;
      });
      return { reference };
    } catch (e) {
      if (e instanceof TRPCError) throw e;
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "No pudimos guardar la solicitud. Inténtalo más tarde." });
    }
  }),

  status: publicQuery.input(z.object({ reference: z.string().uuid() })).query(async ({ ctx, input }) => {
    noStore(ctx.resHeaders);
    const [row] = await getDb().select({ state: applications.state }).from(applications)
      .where(eq(applications.id, input.reference.toLowerCase())).limit(1);
    return row ? state.parse(row.state) : null;
  }),

  document: adminQuery.input(z.object({ id: z.string().uuid() })).query(async ({ ctx, input }) => {
    noStore(ctx.resHeaders);
    const [doc] = await getDb().select({ encrypted: partnerDocuments.encrypted })
      .from(partnerDocuments).innerJoin(applications, eq(applications.id, partnerDocuments.applicationId))
      .where(and(eq(partnerDocuments.applicationId, input.id), eq(applications.state, "pending"))).limit(1);
    if (!doc) return null;
    try { return readPartnerDocument(input.id, doc.encrypted); }
    catch { throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "No se pudo abrir la foto." }); }
  }),

  list: adminQuery.input(z.object({ state, kind:z.enum(["merchant","driver"]).optional(), page: z.number().int().min(0).max(100).default(0) })).query(async ({ ctx, input }) => {
    noStore(ctx.resHeaders);
    const rows = await getDb().select({
      id: applications.id, name: applications.name, kind: applications.kind, state: applications.state,
      phone: applications.phone, email: applications.email, zone: applications.zone, businessName: applications.businessName,
      category: categories.name, address: applications.address, plate: applications.plate, vehicle: applications.vehicle,
      createdAt: applications.createdAt, reviewedAt: applications.reviewedAt,
      latitude: applications.latitude, longitude: applications.longitude, licenseType: applications.licenseType,
      hasPhoto: sql<boolean>`exists (select 1 from ${partnerDocuments} where ${partnerDocuments.applicationId} = ${applications.id})`,
    }).from(applications).leftJoin(categories, eq(applications.categoryId, categories.id))
      .where(and(eq(applications.state,input.state),input.kind ? eq(applications.kind,input.kind) : undefined)).orderBy(desc(applications.createdAt), desc(applications.id))
      .limit(26).offset(input.page * 25);
    return { rows: rows.slice(0, 25), more: rows.length > 25 };
  }),

  review: adminQuery.input(z.discriminatedUnion("decision", [
    z.object({ id: z.string().uuid(), decision: z.literal("approve"), contactConfirmed: z.literal(true) }),
    z.object({ id: z.string().uuid(), decision: z.literal("reject") }),
    z.object({ id: z.string().uuid(), decision: z.literal("withdraw"), contactConfirmed: z.literal(true) }),
  ])).mutation(async ({ ctx, input }) => {
    noStore(ctx.resHeaders);
    try {
      const result = await getDb().transaction(async tx => {
        const [row] = await tx.select().from(applications).where(eq(applications.id, input.id)).for("update");
        if (!row || row.state !== "pending" || !row.passwordHash) {
          throw new TRPCError({ code: "CONFLICT", message: "Esta solicitud ya fue procesada o no está disponible." });
        }
        if (input.decision === "approve") {
          if (row.kind === "driver") {
            const [existing] = await tx.select({ id: drivers.id }).from(drivers).where(sameDriverPhone(row.phone)).limit(1);
            if (existing) throw conflict();
            await tx.insert(drivers).values({ name: row.name, phone: row.phone, vehicle: row.vehicle,
              licensePlate: row.plate, passwordHash: row.passwordHash, status: "offline" });
          } else {
            if (!row.categoryId || !row.email || !row.businessName || !row.address) {
              throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Revisa los datos o la categoría del negocio." });
            }
            const [existing] = await tx.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${row.email}`).limit(1);
            if (existing) throw conflict();
            const [merchant] = await tx.insert(users).values({ unionId: "partner-" + row.id, name: row.name,
              email: row.email, role: "merchant", passwordHash: row.passwordHash }).returning({ id: users.id });
            await tx.insert(commerces).values({ name: row.businessName, email: row.email, phone: row.phone,
              address: row.address, lat: row.latitude, lng: row.longitude, categoryId: row.categoryId,
              merchantUserId: merchant.id, status: "pending", isOpen: "closed" });
          }
        }
        const finalState = input.decision === "approve" ? "approved" : input.decision === "withdraw" ? "withdrawn" : "rejected";
        // A review photo has served its purpose; do not carry it into the professional account.
        await tx.delete(partnerDocuments).where(eq(partnerDocuments.applicationId, row.id));
        await tx.update(applications).set({ state: finalState, passwordHash: null, reviewedBy: ctx.admin.id,
          reviewedAt: new Date() }).where(eq(applications.id, row.id));
        return { state: finalState };
      });
      if (result.state === "approved") emit("admin:dashboard", { type: "dashboard_update" });
      return result;
    } catch (e) {
      if (e instanceof TRPCError) throw e;
      const pg = e as { code?: string; cause?: { code?: string } };
      if (pg.code === "23505" || pg.cause?.code === "23505") throw conflict();
      throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "No se pudo completar la revisión. Intenta más tarde." });
    }
  }),
});
