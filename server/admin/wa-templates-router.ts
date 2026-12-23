import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { desc, eq } from "drizzle-orm";
import { appSettings, walletDebtNotices } from "@db/schema";
import { adminQuery, createRouter } from "../middleware";
import { getDb } from "../queries/connection";
import { walletEnabled } from "../lib/driver-wallet";
import { activeWalletWaConnection, listWalletWhatsAppTemplates, readWalletWhatsAppSelection,
  walletWhatsAppSetting, walletWhatsAppSelection, walletWhatsAppOptions, walletVariables } from "../lib/wallet-whatsapp";
import { beginWaSignup, WaProviderError, canCreateForWaba, onboardingConfig, readWaSetting, verifiedWaSender, verifyWaSender, waKey,
  waMode, waNumbers, waRequest, waSenderId, waSenderSetting, waSendingSetting, waWebhookProofSetting } from "../lib/wallet-whatsapp-onboarding";

export function createAdminWaTemplatesRouter(send: typeof fetch = (...args) => fetch(...args)) {
  async function list(catalog = false) {
    const db = getDb();
    const connection = await activeWalletWaConnection(db);
    const verified = await verifiedWaSender(db);
    if (!connection || verified?.sender !== connection.sender) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Conecta y verifica el remitente de WhatsApp." });
    return { sender: connection.sender, templates: await provider(() => listWalletWhatsAppTemplates(connection, send, catalog)) };
  }
  function providerKey() {
    const apiKey = waKey();
    if (!apiKey) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Configura la clave de mensajería de RAPIDY en el servidor." });
    return apiKey;
  }
  async function provider<T>(call: () => Promise<T>) {
    try { return await call(); }
    catch (error) {
      if (error instanceof WaProviderError) {
        if (error.unauthorized) throw new TRPCError({code:"PRECONDITION_FAILED",
          message:"Revisa que la clave de NeuroAPI tenga el permiso whatsapp_cloud_api. " + error.diagnostic});
        throw new TRPCError({code:"BAD_GATEWAY",message:"NeuroAPI no confirmó la operación. " + error.diagnostic});
      }
      if (error instanceof Error && error.message === "WA_AUTH") throw new TRPCError({
        code: "PRECONDITION_FAILED", message: "Revisa que la clave de NeuroAPI tenga el permiso whatsapp_cloud_api.",
      });
      throw new TRPCError({ code: "BAD_GATEWAY", message: "NeuroAPI no confirmó la operación. Revisa el estado antes de repetir." });
    }
  }
  const record = (key: string, value: string, admin: number) => ({key, value, updatedBy: admin, updatedAt: new Date()});
  async function saveSetting(key: string, value: string, admin: number) {
    const values = record(key, value, admin);
    await getDb().insert(appSettings).values(values).onConflictDoUpdate({ target: appSettings.key, set: values });
  }

  return createRouter({
    get: adminQuery.query(async () => {
      const db = getDb();
      const [stored, connection, verified, rawEnabled, proof] = await Promise.all([
        readWalletWhatsAppSelection(db), activeWalletWaConnection(db), verifiedWaSender(db), readWaSetting(db, waSendingSetting), readWaSetting(db,waWebhookProofSetting),
      ]);
      const selected = stored && stored.sender === connection?.sender ? stored : null;
      let optedIn = false;
      try { optedIn = !!walletWhatsAppOptions({...process.env,RAPIDY_WALLET_WHATSAPP_ENABLED:"true"}, connection?.sender)?.recipients.size; }
      catch { optedIn = false; }
      const sendingAllowed = walletEnabled() && process.env.RAPIDY_WALLET_WHATSAPP_ENABLED === "true";
      const sendingEnabled = rawEnabled === "true";
      const webhookVerified = !!connection && proof === connection.sender;
      return { configured: !!connection && verified?.sender === connection.sender, enabled: !!selected && optedIn && sendingAllowed && sendingEnabled && webhookVerified,
        templateName: selected?.name ?? null, language: selected?.language ?? null, sender: connection?.sender ?? null,
        displayNumber: webhookVerified ? verified?.display ?? null : null, canConnect: !!onboardingConfig(), optedIn, sendingAllowed, sendingEnabled, webhookVerified };
    }),
    connect: adminQuery.input(z.object({ mode: waMode })).mutation(async ({input}) => {
      const config = onboardingConfig();
      if (!config) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Configura la URL pública, el secreto webhook y la clave de WhatsApp de RAPIDY." });
      // Connect Sessions enforces whatsapp_cloud_api before provisioning a session.
      // A template catalog requires an existing sender and cannot preflight first-time onboarding.
      return provider(() => beginWaSignup(config, input.mode, send));
    }),
    numbers: adminQuery.query(async () => {
      const apiKey = providerKey();
      // The documented numbers endpoint authenticates the API key. Mask all unrelated
      // candidates; the scoped limits call verifies the selected line before any template query.
      const rows = await provider(() => waNumbers(apiKey, send));
      const db = getDb();
      const connection = await activeWalletWaConnection(db);
      const proof = await readWaSetting(db,waWebhookProofSetting);
      return {
        canCreateTemplates: !!connection && canCreateForWaba(rows,connection.sender),
        numbers: rows.map(({sender,display}) => ({
          sender, display: sender === connection?.sender && sender === proof ? display :
            "Línea terminada en " + (display.replace(/\D/g,"").slice(-4) || "••••"),
        })),
      };
    }),
    verifySender: adminQuery.input(z.object({ sender: waSenderId })).mutation(async ({ctx,input}) => {
      const apiKey = providerKey();
      if (!onboardingConfig()) throw new TRPCError({code:"PRECONDITION_FAILED",message:"Configura URL pública y secreto webhook para verificar un número nuevo."});
      const number = await provider(() => verifyWaSender(apiKey,input.sender,send));
      if (!number) throw new TRPCError({ code: "BAD_REQUEST", message: "NeuroAPI no confirmó ese remitente como conectado y operativo." });
      await getDb().transaction(async tx => {
        const values = record(waSenderSetting,JSON.stringify(number),ctx.admin.id);
        await tx.insert(appSettings).values(values).onConflictDoUpdate({target:appSettings.key,set:values});
        const cleared = record(waWebhookProofSetting,"",ctx.admin.id);
        await tx.insert(appSettings).values(cleared).onConflictDoUpdate({target:appSettings.key,set:cleared});
        const disabled = record(waSendingSetting,"false",ctx.admin.id);
        await tx.insert(appSettings).values(disabled).onConflictDoUpdate({target:appSettings.key,set:disabled});
      });
      return { success:true as const, sender:number.sender };
    }),
    recent: adminQuery.query(async () => {
      const rows = await getDb().select({
        driverId: walletDebtNotices.driverId, deadline: walletDebtNotices.deadline, attemptedAt: walletDebtNotices.createdAt,
        acceptedAt: walletDebtNotices.providerAcceptedAt, status: walletDebtNotices.providerStatus, statusAt: walletDebtNotices.providerStatusAt,
      }).from(walletDebtNotices).where(eq(walletDebtNotices.stage,"whatsapp_overdue"))
        .orderBy(desc(walletDebtNotices.createdAt)).limit(20);
      return { notices: rows.map(row => ({...row, deadline: row.deadline.toISOString(),
        attemptedAt: row.attemptedAt.toISOString(), acceptedAt: row.acceptedAt?.toISOString() ?? null, statusAt: row.statusAt?.toISOString() ?? null })) };
    }),
    list: adminQuery.query(async () => ({ templates: (await list(true)).templates })),
    create: adminQuery.input(walletWhatsAppSelection.extend({body:z.string().trim().min(5).max(1024)
      .refine(body=>walletVariables(body)>=0,"Usa un cuerpo fijo o {{1}} para monto y {{2}} para fecha, en ese orden.")}))
      .mutation(async ({input}) => {
        const connection = await activeWalletWaConnection(getDb());
        if (!connection) throw new TRPCError({code:"PRECONDITION_FAILED",message:"Verifica el remitente antes de crear plantillas."});
        if (await readWaSetting(getDb(),waWebhookProofSetting)!==connection.sender) throw new TRPCError({
          code:"PRECONDITION_FAILED",message:"Verifica primero el webhook entrante firmado de este número de RAPIDY.",
        });
        const numbers = await provider(()=>waNumbers(connection.apiKey,send));
        if (!canCreateForWaba(numbers,connection.sender)) throw new TRPCError({
          code:"PRECONDITION_FAILED",message:"La clave incluye varias cuentas de WhatsApp. Usa una clave limitada a la WABA de RAPIDY para crear plantillas aquí.",
        });
        await provider(()=>verifyWaSender(connection.apiKey,connection.sender,send)).then(number=>{
          if (!number) throw new TRPCError({code:"PRECONDITION_FAILED",message:"NeuroAPI no confirmó el remitente de RAPIDY."});
        });
        const query = new URLSearchParams({from_phone_number_id:connection.sender});
        const example = walletVariables(input.body)===2 ? { example:{body_text:[["US$ 12,50","23/12/2026 16:00"]]} } : {};
        await provider(()=>waRequest("/messaging/templates?"+query.toString(),connection.apiKey,{
          name:input.name,language:input.language,category:"UTILITY",components:[{type:"BODY",text:input.body,...example}],
        },send,connection.sender));
        return {success:true as const};
      }),
    save: adminQuery.input(walletWhatsAppSelection).mutation(async ({ ctx, input }) => {
      const { sender, templates } = await list();
      if (!templates.some(row => row.name === input.name && row.language === input.language)) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Elige una plantilla de utilidad aprobada y compatible." });
      }
      await getDb().transaction(async tx=>{
        const values = record(walletWhatsAppSetting,JSON.stringify({...input,sender}),ctx.admin.id);
        await tx.insert(appSettings).values(values).onConflictDoUpdate({target:appSettings.key,set:values});
        const disabled = record(waSendingSetting,"false",ctx.admin.id);
        await tx.insert(appSettings).values(disabled).onConflictDoUpdate({target:appSettings.key,set:disabled});
      });
      return { success: true as const };
    }),
    setSending: adminQuery.input(z.object({enabled:z.boolean()})).mutation(async ({ctx,input})=>{
      if (input.enabled) {
        const confirmed = await readWaSetting(getDb(),waWebhookProofSetting);
        const connection = await activeWalletWaConnection(getDb());
        if (!confirmed || confirmed !== connection?.sender) throw new TRPCError({code:"PRECONDITION_FAILED",
          message:"Envía un WhatsApp entrante de prueba al número RAPIDY y verifica que aparezca el webhook firmado antes de activar."});
        const selected = await readWalletWhatsAppSelection(getDb());
        const {sender,templates} = await list();
        let hasOptIns = false;
        try { hasOptIns = !!walletWhatsAppOptions(process.env,sender)?.recipients.size; } catch {}
        if (!walletEnabled() || !hasOptIns || !selected || selected.sender!==sender ||
            !templates.some(t=>t.name===selected.name && t.language===selected.language))
          throw new TRPCError({code:"PRECONDITION_FAILED",message:"Verifica billetera, consentimiento, remitente y plantilla aprobada antes de activar."});
      }
      await saveSetting(waSendingSetting,input.enabled?"true":"false",ctx.admin.id);
      return {success:true as const};
    }),
  });
}
export const adminWaTemplatesRouter = createAdminWaTemplatesRouter();
