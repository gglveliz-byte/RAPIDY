import { and, asc, eq, gt, inArray, isNotNull, or, sql } from "drizzle-orm";
import { drivers, walletEntries, walletRequests, walletDebtNotices } from "@db/schema";
import { getDb } from "../queries/connection";
import { walletDebtStatus, walletEnabled } from "./driver-wallet";
import { sendPushNotification } from "./firebase";
import { walletReminderStage } from "./wallet-reminder-stage";

import { sendWalletWhatsApp, walletWhatsAppOptions, listWalletWhatsAppTemplates, readWalletWhatsAppSelection, type WalletWhatsAppOptions } from "./wallet-whatsapp";

import { readWaSetting, verifiedWaSender, waSendingSetting, waWebhookProofSetting } from "./wallet-whatsapp-onboarding";

type RecordAccepted = (db: ReturnType<typeof getDb>, result: { driverId: number; deadline: Date; messageId: string }) => Promise<unknown>;

export interface WalletReminderDeps {
  sendWhatsApp?: typeof sendWalletWhatsApp;
  listTemplates?: typeof listWalletWhatsAppTemplates;
  sendPush?: typeof sendPushNotification;
  recordAccepted?: RecordAccepted;
}

export interface WalletReminderResult {
  enabled: boolean;
  debtorsChecked: number;
  pushSent: number;
  whatsappSent: number;
}

const EMPTY_RESULT: WalletReminderResult = { enabled: false, debtorsChecked: 0, pushSent: 0, whatsappSent: 0 };
const MAX_PAGES_PER_RUN = 100;

export async function runWalletRemindersOnce({
  sendWhatsApp = sendWalletWhatsApp,
  listTemplates = listWalletWhatsAppTemplates,
  sendPush = sendPushNotification,
  recordAccepted,
}: WalletReminderDeps = {}): Promise<WalletReminderResult> {
  if (!walletEnabled()) return { ...EMPTY_RESULT };
  const pushEnabled = process.env.RAPIDY_WALLET_PUSH_ENABLED === "true";
  const db = getDb();
  let whatsApp: WalletWhatsAppOptions | null = null;
  try {
    if (process.env.RAPIDY_WALLET_WHATSAPP_ENABLED === "true" && await readWaSetting(db, waSendingSetting) === "true") {
      const candidate = walletWhatsAppOptions(process.env, (await verifiedWaSender(db))?.sender);
      if (candidate && await readWaSetting(db, waWebhookProofSetting) === candidate.sender) whatsApp = candidate;
    }
  } catch {
    console.warn("[wallet] Cobranza WhatsApp desactivada: configuración inválida");
  }
  const whatsappIds = [...(whatsApp?.recipients.keys() ?? [])];
  if (!pushEnabled && !whatsappIds.length) return { ...EMPTY_RESULT, enabled: true };

  const result: WalletReminderResult = { enabled: true, debtorsChecked: 0, pushSent: 0, whatsappSent: 0 };
  type SelectedTemplate = NonNullable<Awaited<ReturnType<typeof readWalletWhatsAppSelection>>> & { variables:number };
  const activeTemplate = whatsApp
    ? (() => {
        let templateCheck: Promise<SelectedTemplate | null> | null = null;
        return () => {
          templateCheck ??= (async () => {
            try {
              const selected = await readWalletWhatsAppSelection(db);
              if (!selected || selected.sender !== whatsApp.sender) return null;
              const template = (await listTemplates(whatsApp)).find(t => t.name === selected.name && t.language === selected.language);
              return template && (template.variables === 0 || template.variables === 2) ? {...selected,variables:template.variables} : null;
            } catch {
              console.warn("[wallet] No se pudo verificar la plantilla de WhatsApp");
              return null;
            }
          })();
          return templateCheck;
        };
      })()
    : null;

  let cursor = 0;
  for (let page = 0; page < MAX_PAGES_PER_RUN; page++) {
    const openDebtors = await db.select({ id: drivers.id, token: drivers.fcmToken, phone: drivers.phone }).from(drivers)
      .where(and(gt(drivers.id, cursor), or(pushEnabled ? isNotNull(drivers.fcmToken) : undefined,
        whatsappIds.length ? inArray(drivers.id, whatsappIds) : undefined), sql`(
        SELECT COALESCE(SUM(e.amount_cents), 0) FROM ${walletEntries} e
        WHERE e.driver_id = ${drivers.id} AND e.bucket = 'debt'
      ) > (
        SELECT COALESCE(SUM(r.amount_cents), 0) FROM ${walletRequests} r
        WHERE r.driver_id = ${drivers.id} AND r.kind = 'debt_payment' AND r.status = 'confirmed'
      )`)).orderBy(asc(drivers.id)).limit(50);
    result.debtorsChecked += openDebtors.length;

    for (const row of openDebtors) {
      const now = new Date();
      const status = await walletDebtStatus(db, row.id, now);
      const stage = walletReminderStage(status, now);
      if (!stage || !status.debtDueAt) continue;
      const optedInPhone = whatsApp?.recipients.get(row.id);
      const candidate = whatsApp && optedInPhone && stage === "overdue" &&
        (optedInPhone === row.phone || optedInPhone.slice(1) === row.phone);
      const selected = candidate && activeTemplate ? await activeTemplate() : null;
      if (whatsApp && optedInPhone && selected) {
        const deadline = new Date(status.debtDueAt);
        const [claimed] = await db.insert(walletDebtNotices).values({
          driverId: row.id, deadline, stage: "whatsapp_overdue",
        }).onConflictDoNothing().returning({ driverId: walletDebtNotices.driverId });
        if (claimed) {
          const [current] = await db.select({ phone: drivers.phone }).from(drivers).where(eq(drivers.id, row.id));
          const latest = await walletDebtStatus(db, row.id, new Date());
          const currentTemplate = await readWalletWhatsAppSelection(db);
          if (await readWaSetting(db, waSendingSetting) === "true" && await readWaSetting(db, waWebhookProofSetting) === whatsApp.sender &&
            ((await verifiedWaSender(db))?.sender ?? process.env.RAPIDY_WALLET_WHATSAPP_PHONE_NUMBER_ID?.trim()) === whatsApp.sender &&
            currentTemplate?.sender === whatsApp.sender && currentTemplate.name === selected.name && currentTemplate.language === selected.language &&
            current?.phone === row.phone && latest.debtDueAt === status.debtDueAt &&
            walletReminderStage(latest, new Date()) === "overdue") {
            try {
              const formatDate = new Intl.DateTimeFormat("es-EC", { timeZone:"America/Guayaquil", dateStyle:"short", timeStyle:"short" });
              const values: [string, string] | undefined = selected.variables === 2
                ? ["US$ " + (latest.debtCents / 100).toFixed(2).replace(".", ","), formatDate.format(deadline) + " (Ecuador)"] : undefined;
              const messageId = await sendWhatsApp({ ...whatsApp, ...selected, values }, optedInPhone);
              if (!messageId) {
                console.warn("[wallet] NeuroAPI no aceptó un aviso WhatsApp");
              } else {
                result.whatsappSent++;
                if (recordAccepted) await recordAccepted(db, { driverId: row.id, deadline, messageId });
              }
            } catch {
              console.warn("[wallet] Resultado incierto de aviso WhatsApp; no se reintentará automáticamente");
            }
          }
        }
      }
      if (!pushEnabled || !row.token) continue;
      // Claim before provider call: replicas and restarts cannot repeat this deadline/stage.
      const [claimed] = await db.insert(walletDebtNotices).values({
        driverId: row.id, deadline: new Date(status.debtDueAt), stage,
      }).onConflictDoNothing().returning({ driverId: walletDebtNotices.driverId });
      if (!claimed) continue;
      // Recheck debt and token at dispatch: the driver may have paid or signed out
      // while a previous provider call was in flight.
      const pushNow = new Date();
      const latest = await walletDebtStatus(db, row.id, pushNow);
      if (walletReminderStage(latest, pushNow) !== stage) continue;
      const [current] = await db.select({ token: drivers.fcmToken }).from(drivers).where(eq(drivers.id, row.id));
      if (current?.token !== row.token) continue;
      try {
        const pushResult = await sendPush(row.token,
          stage === "overdue" ? "Revisa tu billetera" : "Recordatorio de billetera",
          "Abre RAPIDY para revisar tu situación y las opciones de pago.",
          { type: "wallet_reminder" });
        if (pushResult.status === "sent") result.pushSent++;
        if (pushResult.status === "invalid-token") {
          await db.update(drivers).set({ fcmToken: null }).where(and(eq(drivers.id, row.id), eq(drivers.fcmToken, row.token)));
        }
      } catch {
        console.warn("[wallet] No se pudo entregar un aviso de cobranza");
      }
    }

    if (openDebtors.length < 50) break;
    cursor = openDebtors[openDebtors.length - 1].id;
  }
  return result;
}

export function startWalletReminders(deps: WalletReminderDeps = {}) {
  if (!walletEnabled()) return () => {};
  let running = false;
  let stopped = false;
  const check = async () => {
    if (running || stopped) return;
    running = true;
    try {
      await runWalletRemindersOnce(deps);
    } catch {
      console.warn("[wallet] No se pudo revisar la cola de avisos");
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void check(), 5 * 60_000);
  timer.unref();
  void check();
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
