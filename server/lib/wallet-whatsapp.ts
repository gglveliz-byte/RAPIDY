const endpoint = "https://api.neurochat.com.ec/api/v1/neuroapi/messaging/send";
const e164 = /^\+[1-9]\d{7,14}$/;

export function walletWhatsAppOptions(env = process.env) {
  if (env.RAPIDY_WALLET_WHATSAPP_ENABLED !== "true") return null;
  const apiKey = env.RAPIDY_WALLET_WHATSAPP_API_KEY?.trim();
  const template = env.RAPIDY_WALLET_WHATSAPP_TEMPLATE?.trim();
  const language = env.RAPIDY_WALLET_WHATSAPP_LANGUAGE?.trim();
  const sender = env.RAPIDY_WALLET_WHATSAPP_PHONE_NUMBER_ID?.trim();
  if (!apiKey || !template || !/^[a-z][a-z0-9_]*$/.test(template) ||
      !language || !/^[a-z]{2,3}(?:_[A-Z]{2})?$/.test(language) ||
      !sender || !/^\d+$/.test(sender)) throw new Error("Invalid WhatsApp reminder config");

  // Only explicit opt-ins, bound to both driver account and canonical number.
  const recipients = new Map<number, string>();
  for (const record of (env.RAPIDY_WALLET_WHATSAPP_OPT_INS ?? "").split(",").filter(Boolean)) {
    const [id, phone, extra] = record.trim().split(":");
    if (extra !== undefined || !/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)) ||
        !e164.test(phone ?? "") || recipients.has(Number(id)) ||
        [...recipients.values()].includes(phone)) throw new Error("Invalid WhatsApp opt-ins");
    recipients.set(Number(id), phone);
  }
  return { apiKey, template, language, sender, recipients };
}

export type WalletWhatsAppOptions = NonNullable<ReturnType<typeof walletWhatsAppOptions>>;

export async function sendWalletWhatsApp(options: WalletWhatsAppOptions, phone: string, send = fetch) {
  if (!e164.test(phone)) return false;
  const response = await send(endpoint, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(8000),
    headers: { "x-api-key": options.apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      phone_number_id: options.sender,
      to: phone.slice(1),
      type: "template",
      template: { name: options.template, language: { code: options.language } },
    }),
  });
  const body = await response.json().catch(() => null);
  if (!response.ok || !body || typeof body !== "object" ||
      ("error" in body && body.error) || ("success" in body && body.success === false)) return false;
  if ("success" in body && body.success === true) return true;
  return "messages" in body && Array.isArray(body.messages) &&
    body.messages.some((message: unknown) => typeof message === "object" && message !== null &&
      "id" in message && typeof message.id === "string" && message.id.trim().length > 0);
}
