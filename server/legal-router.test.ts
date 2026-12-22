import { afterAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { accountDeletionRequests, legalRequests, users } from "@db/schema";
import { legalRouter } from "./legal-router";
import { closeDb, getDb } from "./queries/connection";
import type { TrpcContext } from "./context";

const context = { req: new Request("http://127.0.0.1", { headers: { "x-real-ip": "127.0.0.1" } }), resHeaders: new Headers() };
const publicCaller = legalRouter.createCaller(context);

describe("legal request validation without DB", () => {
  it("rejects invalid identity numbers before touching the database", async () => {
    await expect(publicCaller.createClaim({
      fullName: "Persona Prueba",
      idNumber: "123",
      phone: "0991234567",
      incidentType: "Demora",
      details: "Descripción suficientemente larga para el reclamo.",
    })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("rejects invalid email addresses before touching the database", async () => {
    await expect(publicCaller.createClaim({
      fullName: "Persona Prueba",
      idNumber: "1712345678",
      phone: "0991234567",
      email: "no-es-un-correo",
      incidentType: "Demora",
      details: "Descripción suficientemente larga para el reclamo.",
    })).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});

describe.skipIf(process.env.RAPIDY_LEGAL_LOCAL_TEST !== "1")("isolated RAPIDY legal request persistence", () => {
  afterAll(closeDb);

  it("persists claims/regrets, rate-limits, encrypts IDs and resolves queues once", async () => {
    const url = new URL(process.env.DATABASE_URL || "");
    expect(url.hostname).toBe("127.0.0.1");
    expect(url.pathname).toBe("/rapidy_legal_test");
    vi.stubEnv("APP_SECRET", "0123456789abcdef0123456789abcdef");

    const db = getDb();
    await db.delete(legalRequests);
    await db.delete(accountDeletionRequests);
    const [admin] = await db.insert(users).values({
      unionId: `qa-legal-admin-${Date.now()}`,
      name: "Admin Legal QA",
      role: "admin",
    }).returning();
    const adminCaller = legalRouter.createCaller({
      ...context,
      admin: { id: admin.id, role: "admin" } as TrpcContext["admin"],
    });

    await expect(legalRouter.createCaller(context).queue({})).rejects.toMatchObject({ code: "UNAUTHORIZED" });

    const claimInput = {
      fullName: "Ana Pérez",
      idNumber: "1712345678",
      phone: "0991112233",
      email: "ana@example.test",
      orderReference: "Pedido #42",
      incidentType: "Alimentos en mal estado o vencidos",
      details: "El producto llegó en mal estado y necesito revisión del caso.",
    };
    const claim = await publicCaller.createClaim(claimInput);
    expect(claim.success).toBe(true);
    expect(claim.ticketId).toMatch(/^REC-EC-\d{4}-\d{6}$/);

    const stored = await db.select().from(accountDeletionRequests); // keep db reference alive
    expect(Array.isArray(stored)).toBe(true);
    const [queueItem] = await adminCaller.queue({ kind: "claim", status: "pending" });
    expect(queueItem).toMatchObject({ ticketId: claim.ticketId, fullName: "Ana Pérez", idNumberLast4: "5678" });
    expect(JSON.stringify(queueItem)).not.toContain("1712345678");

    const detail = await adminCaller.detail({ id: queueItem.id });
    expect(detail.idNumber).toBe("1712345678");

    const inReview = await adminCaller.update({ id: queueItem.id, status: "in_review" });
    expect(inReview.request.status).toBe("in_review");
    await expect(adminCaller.update({ id: queueItem.id, status: "resolved" })).rejects.toMatchObject({ code: "BAD_REQUEST" });
    const resolved = await adminCaller.update({ id: queueItem.id, status: "resolved", reply: "Caso revisado y respondido por soporte." });
    expect(resolved.request.status).toBe("resolved");
    await expect(adminCaller.update({ id: queueItem.id, status: "rejected", reply: "No procede." })).rejects.toMatchObject({ code: "CONFLICT" });

    await publicCaller.createClaim({ ...claimInput, orderReference: "Pedido #43" });
    await publicCaller.createClaim({ ...claimInput, orderReference: "Pedido #44" });
    await expect(publicCaller.createClaim(claimInput)).rejects.toMatchObject({ code: "TOO_MANY_REQUESTS" });

    const regret = await publicCaller.createRegret({
      fullName: "Luis Gómez",
      idNumber: "1798765432",
      phone: "+593 98 765 4321",
      orderReference: "#77",
      reason: "Pedido duplicado por error involuntario del usuario",
      details: "Dos pedidos iguales enviados por error.",
    });
    expect(regret.ticketId).toMatch(/^ARR-EC-\d{4}-\d{6}$/);
    const [regretRow] = await adminCaller.queue({ kind: "regret" });
    expect(regretRow).toMatchObject({ ticketId: regret.ticketId, reason: "Pedido duplicado por error involuntario del usuario" });

    const deletionTicket = `BAJA-EC-2026-${Math.floor(100000 + Math.random() * 899999)}`;
    await db.insert(accountDeletionRequests).values({
      ticketId: deletionTicket,
      phone: "593991112233",
      fullName: "Ana Pérez",
      role: "customer",
      reason: "Solicitud de baja de prueba",
    });
    const deletionQueue = await adminCaller.deletionQueue({ status: "pending" });
    const deletion = deletionQueue.find((row) => row.ticketId === deletionTicket);
    expect(deletion).toBeTruthy();
    const rejected = await adminCaller.resolveDeletion({ id: deletion!.id, status: "rejected", note: "No se pudo verificar identidad." });
    expect(rejected.request.status).toBe("rejected");
    await expect(adminCaller.resolveDeletion({ id: deletion!.id, status: "processed", note: "Repetido." })).rejects.toMatchObject({ code: "CONFLICT" });
    const [processedRow] = await db.select().from(accountDeletionRequests).where(eq(accountDeletionRequests.id, deletion!.id));
    expect(processedRow).toMatchObject({ status: "rejected", adminNote: "No se pudo verificar identidad.", processedBy: admin.id });
    expect(processedRow.processedAt).toBeInstanceOf(Date);
  });
});
