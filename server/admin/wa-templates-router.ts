import { TRPCError } from "@trpc/server";
import { appSettings } from "@db/schema";
import { adminQuery, createRouter } from "../middleware";
import { getDb } from "../queries/connection";
import { walletEnabled } from "../lib/driver-wallet";
import { listWalletWhatsAppTemplates, readWalletWhatsAppSelection, walletWhatsAppConnection,
  walletWhatsAppSetting, walletWhatsAppSelection, walletWhatsAppOptions } from "../lib/wallet-whatsapp";

async function list() {
  const connection = walletWhatsAppConnection();
  if (!connection) throw new TRPCError({ code: "PRECONDITION_FAILED", message: "Conecta el remitente de WhatsApp en el servidor." });
  try {
    return { sender: connection.sender, templates: await listWalletWhatsAppTemplates(connection) };
  } catch {
    throw new TRPCError({ code: "BAD_GATEWAY", message: "No se pudo consultar el catálogo de WhatsApp." });
  }
}

export const adminWaTemplatesRouter = createRouter({
  get: adminQuery.query(async () => {
    const stored = await readWalletWhatsAppSelection(getDb());
    const connection = walletWhatsAppConnection();
    const configured = !!connection;
    const selected = stored && stored.sender === connection?.sender ? stored : null;
    let hasOptIns = false;
    try { hasOptIns = Boolean(walletWhatsAppOptions()?.recipients.size); } catch { hasOptIns = false; }
    return { configured, enabled: !!selected && walletEnabled() && hasOptIns,
      templateName: selected?.name ?? null, language: selected?.language ?? null };
  }),
  list: adminQuery.query(async () => ({ templates: (await list()).templates })),
  save: adminQuery.input(walletWhatsAppSelection).mutation(async ({ ctx, input }) => {
    const { sender, templates } = await list();
    if (!templates.some(row => row.name === input.name && row.language === input.language)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Elige una plantilla de utilidad aprobada y sin variables." });
    }
    const values = { value: JSON.stringify({ ...input, sender }), updatedBy: ctx.admin.id, updatedAt: new Date() };
    await getDb().insert(appSettings).values({ key: walletWhatsAppSetting, ...values })
      .onConflictDoUpdate({ target: appSettings.key, set: values });
    return { success: true as const };
  }),
});
