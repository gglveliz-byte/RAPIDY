import { handle } from "hono/vercel";
import app from "../server/boot";
import { startWalletReminders } from "../server/lib/wallet-reminders";
import { recordWhatsAppAccepted } from "../server/lib/wallet-whatsapp-status";

// server/boot.ts only starts background jobs when not running on Vercel.
// Start wallet reminders per warm serverless instance; vercel.json schedules
// /api/cron/maintenance hourly for partner cleanup. Reliable scheduled delivery
// on Vercel still requires a single-pass export from server/lib/wallet-reminders.ts.
startWalletReminders({ recordAccepted: recordWhatsAppAccepted });

export default handle(app);
