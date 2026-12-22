import { handle } from "hono/vercel";
import app from "../server/boot";
import { startWalletReminders } from "../server/lib/wallet-reminders";
import { recordWhatsAppAccepted } from "../server/lib/wallet-whatsapp-status";

// server/boot.ts only starts background jobs when not running on Vercel.
// Start wallet reminders per warm serverless instance as best-effort; vercel.json
// schedules /api/cron/maintenance hourly, which runs partner cleanup and a
// single-pass wallet reminder check via runWalletRemindersOnce (deduplicated in DB).
startWalletReminders({ recordAccepted: recordWhatsAppAccepted });

export default handle(app);
