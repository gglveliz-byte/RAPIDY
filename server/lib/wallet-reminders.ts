import { and, asc, eq, gt, inArray, isNotNull, or, sql } from "drizzle-orm";
import { drivers, walletEntries, walletRequests, walletDebtNotices } from "@db/schema";
import { getDb } from "../queries/connection";
import { walletDebtStatus, walletEnabled } from "./driver-wallet";
import { sendPushNotification } from "./firebase";
import { walletReminderStage } from "./wallet-reminder-stage";

import { sendWalletWhatsApp, walletWhatsAppOptions, listWalletWhatsAppTemplates, readWalletWhatsAppSelection, type WalletWhatsAppOptions } from "./wallet-whatsapp";

type RecordAccepted = (db: ReturnType<typeof getDb>, result: { driverId: number; deadline: Date; messageId: string }) => Promise<unknown>;
export function startWalletReminders({ sendWhatsApp = sendWalletWhatsApp, listTemplates = listWalletWhatsAppTemplates,
  recordAccepted }: { sendWhatsApp?: typeof sendWalletWhatsApp; listTemplates?: typeof listWalletWhatsAppTemplates;
    recordAccepted?: RecordAccepted } = {}) {
  if (!walletEnabled()) return () => {};
  const push = process.env.RAPIDY_WALLET_PUSH_ENABLED === "true";
  let whatsApp: WalletWhatsAppOptions | null = null;
  try { whatsApp = walletWhatsAppOptions(); } catch {
    console.warn("[wallet] Cobranza WhatsApp desactivada: configuración inválida");
  }
  const whatsappIds = [...(whatsApp?.recipients.keys() ?? [])];
  if (!push && !whatsappIds.length) return () => {};
  let cursor = 0;
  let running = false;
  let stopped = false;
  const check = async () => {
    if (running || stopped) return;
    running = true;
    try {
      const db = getDb();
      const openDebtors = await db.select({ id: drivers.id, token: drivers.fcmToken, phone: drivers.phone }).from(drivers)
        .where(and(gt(drivers.id, cursor), or(push ? isNotNull(drivers.fcmToken) : undefined,
          whatsappIds.length ? inArray(drivers.id, whatsappIds) : undefined), sql`(
          SELECT COALESCE(SUM(e.amount_cents), 0) FROM ${walletEntries} e
          WHERE e.driver_id = ${drivers.id} AND e.bucket = 'debt'
        ) > (
          SELECT COALESCE(SUM(r.amount_cents), 0) FROM ${walletRequests} r
          WHERE r.driver_id = ${drivers.id} AND r.kind = 'debt_payment' AND r.status = 'confirmed'
        )`)).orderBy(asc(drivers.id)).limit(50);
      cursor = openDebtors.length < 50 ? 0 : openDebtors[openDebtors.length - 1].id;
      type SelectedTemplate = NonNullable<Awaited<ReturnType<typeof readWalletWhatsAppSelection>>>;
      let templateCheck: Promise<SelectedTemplate | null> | null = null;
      const activeTemplate = (): Promise<SelectedTemplate | null> => {
        if (!whatsApp) return Promise.resolve(null);
        templateCheck ??= (async () => {
          try {
            const selected = await readWalletWhatsAppSelection(db);
            return selected && selected.sender === whatsApp.sender &&
              (await listTemplates(whatsApp)).some(t => t.name === selected.name && t.language === selected.language)
              ? selected : null;
          } catch {
            console.warn("[wallet] No se pudo verificar la plantilla de WhatsApp");
            return null;
          }
        })();
        return templateCheck;
      };
      for (const row of openDebtors) {
        if (stopped) break;
        const now = new Date();
        const status = await walletDebtStatus(db, row.id, now);
        const stage = walletReminderStage(status, now);
        if (!stage || !status.debtDueAt) continue;
        const optedInPhone = whatsApp?.recipients.get(row.id);
        const candidate = whatsApp && optedInPhone && stage === "overdue" &&
            (optedInPhone === row.phone || optedInPhone.slice(1) === row.phone);
        const selected = candidate ? await activeTemplate() : null;
        if (whatsApp && optedInPhone && selected && !stopped) {
          const deadline = new Date(status.debtDueAt);
          const [claimed] = await db.insert(walletDebtNotices).values({
            driverId: row.id, deadline, stage: "whatsapp_overdue",
          }).onConflictDoNothing().returning({ driverId: walletDebtNotices.driverId });
          if (claimed && !stopped) {
            const [current] = await db.select({ phone: drivers.phone }).from(drivers).where(eq(drivers.id, row.id));
            const latest = await walletDebtStatus(db, row.id, new Date());
            const currentTemplate = await readWalletWhatsAppSelection(db);
            if (currentTemplate?.sender === whatsApp.sender && currentTemplate.name === selected.name && currentTemplate.language === selected.language &&
                current?.phone === row.phone && latest.debtDueAt === status.debtDueAt &&
                walletReminderStage(latest, new Date()) === "overdue" && !stopped) {
              try {
                const messageId = await sendWhatsApp({ ...whatsApp, ...selected }, optedInPhone);
                if (!messageId) console.warn("[wallet] NeuroAPI no aceptó un aviso WhatsApp");
                else if (recordAccepted) await recordAccepted(db, {driverId: row.id, deadline, messageId});
              } catch {
                console.warn("[wallet] Resultado incierto de aviso WhatsApp; no se reintentará automáticamente");
              }
            }
          }
        }
        if (!push || !row.token || stopped) continue;
        // Claim before provider call: replicas and restarts cannot repeat this deadline/stage.
        const [claimed] = await db.insert(walletDebtNotices).values({
          driverId: row.id, deadline: new Date(status.debtDueAt), stage,
        }).onConflictDoNothing().returning({ driverId: walletDebtNotices.driverId });
        if (!claimed || stopped) continue;
        // Recheck debt and token at dispatch: the driver may have paid or signed out
        // while a previous provider call was in flight.
        const pushNow = new Date();
        const latest = await walletDebtStatus(db, row.id, pushNow);
        if (walletReminderStage(latest, pushNow) !== stage) continue;
        const [current] = await db.select({ token: drivers.fcmToken }).from(drivers).where(eq(drivers.id, row.id));
        if (current?.token !== row.token || stopped) continue;
        try {
          const result = await sendPushNotification(row.token,
            stage === "overdue" ? "Revisa tu billetera" : "Recordatorio de billetera",
            "Abre RAPIDY para revisar tu situación y las opciones de pago.",
            { type: "wallet_reminder" });
          if (result.status === "invalid-token") {
            await db.update(drivers).set({ fcmToken: null }).where(and(eq(drivers.id, row.id), eq(drivers.fcmToken, row.token)));
          }
        } catch {
          console.warn("[wallet] No se pudo entregar un aviso de cobranza");
        }
      }
    } catch {
      console.warn("[wallet] No se pudo revisar la cola de avisos");
    } finally { running = false; }
  };
  const timer = setInterval(() => void check(), 5 * 60_000);
  timer.unref();
  void check();
  return () => { stopped = true; clearInterval(timer); };
}
