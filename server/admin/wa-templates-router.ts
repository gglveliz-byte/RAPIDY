import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";
import { appSettings, walletDebtNotices } from "@db/schema";
import { adminQuery, createRouter } from "../middleware";
import { getDb } from "../queries/connection";
import { walletEnabled } from "../lib/driver-wallet";
import { activeWalletWaConnection, listWalletWhatsAppTemplates, readWalletWhatsAppSelection,
  walletWhatsAppSetting, walletWhatsAppSelection, walletWhatsAppOptions, walletVariables } from "../lib/wallet-whatsapp";
import { checkRapidyLine, beginWaSignup, WaProviderError, sessionSecret, onboardingConfig, readWaSetting, verifiedWaSender,
  waRequest, waSenderSetting, waSendingSetting, waWebhookProofSetting } from "../lib/wallet-whatsapp-onboarding";

export function createAdminWaTemplatesRouter(send: typeof fetch = (...args) => fetch(...args)) {
  async function list(catalog = false) {
    const db = getDb();
    const connection = await activeWalletWaConnection(db);
    const verified = await verifiedWaSender(db);
    if (!connection || verified?.sender !== connection.sender || await readWaSetting(db,waWebhookProofSetting)!==connection.sender) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Conecta y verifica el remitente de WhatsApp." });
    return { sender: connection.sender, templates: await provider(() => listWalletWhatsAppTemplates(connection, send, catalog)) };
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
        displayNumber: verified?.display ?? null, canConnect: !!onboardingConfig(), optedIn, sendingAllowed, sendingEnabled, webhookVerified };
    }),
    connect: adminQuery.input(z.object({ phone: z.string().regex(/^\+[1-9]\d{7,14}$/) })).mutation(async ({input,ctx}) => {
      const config = onboardingConfig();
      if (!config) throw new TRPCError({code:"PRECONDITION_FAILED",message:"Revisa la configuración de WhatsApp de RAPIDY."});
      const nonce = randomUUID();
      const session = await provider(() => beginWaSignup({...config,secret:sessionSecret(config.secret,nonce)}, "coexistence",send,nonce));
      await getDb().transaction(async tx => {
        for (const [key,value] of [
          [waSenderSetting,JSON.stringify({nonce,display:input.phone,expires:Date.now()+15*60_000})],
          [waWebhookProofSetting,""],[waSendingSetting,"false"],[walletWhatsAppSetting,""]
        ]) {
          const values=record(key,value,ctx.admin.id);
          await tx.insert(appSettings).values(values).onConflictDoUpdate({target:appSettings.key,set:values});
        }
      });
      return session;
    }),
    checkConnection: adminQuery.mutation(async () => {
      const db=getDb();
      const config=onboardingConfig();
      const raw=await readWaSetting(db,waSenderSetting);
      if(!config || !raw) return {status:"start"} as const;
      const pending=z.object({nonce:z.string().uuid(),display:z.string().regex(/^\+[1-9]\d{7,14}$/),expires:z.number().optional(),sender:z.string().optional()}).safeParse(JSON.parse(raw));
      if(!pending.success) return {status:"start"} as const;
      if(pending.data.sender) return {status:await readWaSetting(db,waWebhookProofSetting)===pending.data.sender?"verified":"linked"} as const;
      if(!pending.data.expires || pending.data.expires<Date.now())return {status:"expired"} as const;
      const result=await provider(()=>checkRapidyLine(config,pending.data,send));
      if(result.status!=="linked")return {status:result.status};
      const {nonce,display}=pending.data;
      await db.update(appSettings).set({value:JSON.stringify({nonce,display,sender:result.sender}),updatedAt:new Date()})
        .where(and(eq(appSettings.key,waSenderSetting),eq(appSettings.value,raw)));
      return {status:"linked"} as const;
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
        const existing=await provider(()=>listWalletWhatsAppTemplates(connection,send,true));
        if(existing.some(t=>t.name===input.name && t.language===input.language))
          throw new TRPCError({code:"CONFLICT",message:"Ya existe una plantilla con ese nombre e idioma. Actualiza el catálogo."});
        const query = new URLSearchParams({from_phone_number_id:connection.sender});
        const example = walletVariables(input.body)===2 ? { example:{body_text:[["US$ 12,50","23/12/2026 16:00"]]} } : {};
        await provider(()=>waRequest("/messaging/templates?"+query.toString(),connection.apiKey,{
          from_phone_number_id:connection.sender,name:input.name,language:input.language,category:"UTILITY",components:[{type:"BODY",text:input.body,...example}],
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
