import { afterAll, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import { createWalletWhatsAppWebhook, recordWhatsAppAccepted } from "./lib/wallet-whatsapp-status";
import { sql } from "drizzle-orm";
import { adminWaTemplatesRouter } from "./admin/wa-templates-router";
import { startWalletReminders } from "./lib/wallet-reminders";
import { sendWalletWhatsApp } from "./lib/wallet-whatsapp";
import { walletRouter } from "./wallet-router";
import { accrueDeliveryWallet, assertWalletCanAccept } from "./lib/driver-wallet";
import { closeDb, getDb } from "./queries/connection";
import type { orders } from "@db/schema";
import type { TrpcContext } from "./context";

const context = { req: new Request("http://127.0.0.1"), resHeaders: new Headers() };
describe.skipIf(process.env.RAPIDY_WALLET_LOCAL_TEST !== "1")("loopback RAPIDY wallet audit", () => {
  afterAll(closeDb);
  it("reserves once, separates debts, resolves with proof and blocks only borrower", async () => {
    const url = new URL(process.env.DATABASE_URL ?? "");
    expect(url.hostname).toBe("127.0.0.1");
    expect(url.pathname).toBe("/rapidy_wallet_test_1");
    expect(process.env.RAPIDY_WALLET_ENABLED).toBe("true");
    const db = getDb();
    await db.execute(sql`create table users (id integer primary key);
      create table orders (id bigint primary key);
      create table drivers (id integer primary key, name varchar not null, phone varchar, fcm_token varchar);
      create table driver_earnings (order_id bigint, driver_id bigint, amount numeric, type text);
      create table app_settings (id serial primary key, key text not null unique, value text, updated_by integer, updated_at timestamp default now());
      insert into users values (9), (11);
      insert into orders values (21), (22);
      insert into drivers values (8, 'QA Rider', '12025550123', null), (10,'Other','12025550124',null);
      insert into driver_earnings values (21,8,2.37,'delivery_fee'),(22,8,1.88,'delivery_fee');
      insert into app_settings (key,value) values ('wallet_debt_threshold_cents','60'), ('wallet_debt_grace_hours','0'),
        ('wallet_debt_bank_details','Cuenta ficticia');`);
    const path = process.env.RAPIDY_WALLET_LOCAL_MIGRATION!;
    if (!/^db\/migrations\/\d{4}_[\w-]+\.sql$/.test(path)) throw new Error("Usar migración local explícita");
    await db.execute(sql.raw(readFileSync(path,"utf8")));
    await db.transaction(async tx => {
      await accrueDeliveryWallet(tx, {id:21, paymentMethod:"transfer", deliveryFee:"3.15"} as typeof orders.$inferSelect, 8, new Date());
      await accrueDeliveryWallet(tx, {id:21, paymentMethod:"transfer", deliveryFee:"3.15"} as typeof orders.$inferSelect, 8, new Date());
    });
    const rider = walletRouter.createCaller({ ...context, driver: { id: 8, name: "QA Rider" } as TrpcContext["driver"] });
    const other = walletRouter.createCaller({ ...context, driver: { id: 10, name: "Other" } as TrpcContext["driver"] });
    const admin = walletRouter.createCaller({ ...context, admin: { id: 9, role: "admin" } as TrpcContext["admin"] });
    await expect(rider.adminList({})).rejects.toMatchObject({ code:"UNAUTHORIZED" });
    await rider.saveBankAccount({ bank:"Banco QA", holderName:"Persona Ficticia", accountType:"checking", accountNumber:"0011223344" });
    const start = Promise.allSettled([
      rider.requestWithdrawal({ amountCents:200, idempotencyKey:"withdrawal-1" }),
      rider.requestWithdrawal({ amountCents:200, idempotencyKey:"withdrawal-2" }),
    ]);
    const results = await start;
    expect(results.map(x=>x.status).sort()).toEqual(["fulfilled","rejected"]);
    const { requests } = await rider.getMine();
    const request = requests[0];
    await expect(rider.getMine()).resolves.toMatchObject({ availableCents:37, reservedCents:200 });
    const anotherAdmin = walletRouter.createCaller({ ...context, admin: { id: 11, role: "admin" } as TrpcContext["admin"] });
    await expect(admin.adminList({})).resolves.toMatchObject({ requests: [{ claim: "unclaimed", bankAccount: null }] });
    await admin.claimWithdrawal({ id: request.id, action: "claim" });
    await expect(anotherAdmin.claimWithdrawal({ id: request.id, action: "claim" })).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(anotherAdmin.adminList({})).resolves.toMatchObject({ requests: [{ claim: "other", bankAccount: null }] });
    await expect(admin.adminList({})).resolves.toMatchObject({ requests: [{ claim: "mine", bankAccount: { accountNumber: "0011223344" } }] });
    const proof = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jD7sAAAAASUVORK5CYII=";
    await Promise.all([admin.resolve({ id:request.id, action:"confirm", reference:"QA-0001", proof }),
      admin.resolve({ id:request.id, action:"confirm", reference:"QA-0001", proof })]);
    await expect(rider.getMine()).resolves.toMatchObject({ availableCents:37, reservedCents:0, paidCents:200 });
    await expect(admin.getProof({id:request.id, as:"admin"})).resolves.toEqual({proof});
    await expect(other.getProof({id:request.id})).resolves.toEqual({proof:null});
    await expect(rider.getProof({id:request.id})).resolves.toEqual({proof});
    await db.transaction(tx => accrueDeliveryWallet(tx, {id:22, paymentMethod:"cash", deliveryFee:"2.50"} as typeof orders.$inferSelect, 8, new Date()));
    await expect(rider.getMine()).resolves.toMatchObject({ debtCents:62, availableCents:37, ordersBlocked:true, withdrawalFrozen:true });
    await expect(db.transaction(tx => assertWalletCanAccept(tx, 8))).rejects.toMatchObject({ code:"PRECONDITION_FAILED" });
    await db.execute(sql.raw(readFileSync("db/migrations/0018_wallet_whatsapp_notices.sql", "utf8")));
    await db.execute(sql.raw(readFileSync("db/migrations/0019_wallet_whatsapp_status.sql", "utf8")));
    const fakeProvider = vi.fn(async () => Response.json({ success: true, data: {message_id:"wamid.QA",status:"sent"} }));
    const adapter: typeof sendWalletWhatsApp = (options, phone) => sendWalletWhatsApp(options, phone, fakeProvider);
    const vars: Record<string, string> = {
      RAPIDY_WALLET_WHATSAPP_ENABLED: "true",
      RAPIDY_WALLET_WHATSAPP_API_KEY: "qa-key",
      RAPIDY_WALLET_WHATSAPP_PHONE_NUMBER_ID: "999",
      RAPIDY_WALLET_WHATSAPP_OPT_INS: "8:+12025550123,10:+12025550124",
      RAPIDY_WALLET_PUSH_ENABLED: "false",
    };
    for (const [key,value] of Object.entries(vars)) vi.stubEnv(key,value);
    const adminSettings = adminWaTemplatesRouter.createCaller({ ...context, admin: { id: 9, role: "admin" } as TrpcContext["admin"] });
    const anonSettings = adminWaTemplatesRouter.createCaller(context);
    const listed = {name:"recordatorio_qa",language:"es",status:"APPROVED" as const,category:"UTILITY" as const};
    const fakeCatalog = vi.fn(async () => Response.json({ success: true, data: {
      templates: [{...listed, components: [{type:"BODY",text:"Revisa tu billetera."}]}],
    } }));
    vi.stubGlobal("fetch", fakeCatalog);
    try {
      await expect(anonSettings.list()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
      await expect(adminSettings.list()).resolves.toEqual({templates:[listed]});
      await expect(adminSettings.save({name:"otro_template",language:"es"})).rejects.toMatchObject({ code: "BAD_REQUEST" });
      await expect(adminSettings.save({name:listed.name,language:listed.language})).resolves.toEqual({success:true});
      await expect(adminSettings.get()).resolves.toMatchObject({templateName:listed.name,language:"es"});
      expect(fakeProvider).not.toHaveBeenCalled();
    } finally { vi.unstubAllGlobals(); }
    const listTemplates: typeof import("./lib/wallet-whatsapp").listWalletWhatsAppTemplates = async () => [listed];
    const recordAccepted = vi.fn(recordWhatsAppAccepted);
    const stop1 = startWalletReminders({ sendWhatsApp: adapter, listTemplates, recordAccepted });
    const stop2 = startWalletReminders({ sendWhatsApp: adapter, listTemplates, recordAccepted });
    try {
      await vi.waitFor(() => expect(fakeProvider).toHaveBeenCalledTimes(1));
      await vi.waitFor(() => expect(recordAccepted).toHaveBeenCalledTimes(1));
      expect(fakeProvider).toHaveBeenCalledWith(expect.stringContaining("/neuroapi/messaging/send"), expect.objectContaining({
        method: "POST", body: JSON.stringify({ from_phone_number_id: "999", to: "12025550123", type: "template",
          template: { name: "recordatorio_qa", language: { code: "es" } } }),
      }));
      await vi.waitFor(async () => {
        const accepted = await db.execute(sql`select provider_status, provider_accepted_at from wallet_debt_notices where provider_message_id = 'wamid.QA'`);
        expect(accepted.rows).toMatchObject([{ provider_status: null, provider_accepted_at: expect.anything() }]);
      });
      const secret = "rapidy-loopback-webhook-fixture-only";
      vi.stubEnv("RAPIDY_WALLET_WHATSAPP_WEBHOOK_SECRET", secret);
      const app = createWalletWhatsAppWebhook();
      const callback = async (status: string, phone: string, ts: number) => {
        const body = JSON.stringify({entry:[{changes:[{value:{metadata:{phone_number_id:phone},
          statuses:[{id:"wamid.QA",status,timestamp:String(ts)}]}}]}]});
        return app.request("/", { method: "POST", body, headers: {
          "content-type":"application/json",
          "x-hub-signature-256":"sha256="+createHmac("sha256",secret).update(body).digest("hex"),
        }});
      };
      expect((await callback("read","100",1797455000)).status).toBe(204);
      expect((await callback("delivered","999",1797455000)).status).toBe(204);
      expect((await callback("sent","999",1797455001)).status).toBe(204);
      const delivered = await db.execute(sql`select provider_status from wallet_debt_notices where provider_message_id = 'wamid.QA'`);
      expect(delivered.rows).toEqual([{provider_status:"delivered"}]);
    } finally { stop1(); stop2(); vi.unstubAllEnvs(); }
    const payment = await rider.reportDebtPayment({ amountCents:62, idempotencyKey:"debt-test-1", reference:"QA-0002", proof });
    await expect(rider.reportDebtPayment({ amountCents:62, idempotencyKey:"debt-test-1", reference:"QA-0002", proof }))
      .resolves.toMatchObject({ id: payment.id });
    const otherProofBytes = Buffer.from(proof.split(",")[1], "base64");
    otherProofBytes[otherProofBytes.length - 1] ^= 1;
    const otherProof = "data:image/png;base64," + otherProofBytes.toString("base64");
    await expect(rider.reportDebtPayment({ amountCents:62, idempotencyKey:"debt-test-1", reference:"QA-0002", proof: otherProof }))
      .rejects.toMatchObject({ code: "CONFLICT" });
    await expect(rider.getMine()).resolves.toMatchObject({ debtCents:62, pendingDebtCents:62 });
    await admin.resolve({ id:payment.id, action:"confirm" });
    await expect(rider.getMine()).resolves.toMatchObject({ debtCents:0, availableCents:37, ordersBlocked:false });
    await expect(db.transaction(tx => assertWalletCanAccept(tx, 8))).resolves.toBeUndefined();
  });
});
