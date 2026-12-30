import { describe, expect, it, vi } from "vitest";
import { listWalletWhatsAppTemplates, sendWalletWhatsApp, walletWhatsAppConnection, walletWhatsAppOptions } from "./wallet-whatsapp";

const options = { apiKey: "qa", sender: "452" };
const template = { name: "mora", language: "es", status: "APPROVED", category: "UTILITY",
  components: [{ type: "BODY", text: "Revisa tu billetera en RAPIDY." }] };
describe("NeuroAPI contract for wallet notices", () => {
  it("requests the configured sender catalog and excludes unapproved or non-static templates", async () => {
    const send = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => Response.json({ success: true,
      data: { templates: [template, {...template,status:"PENDING"}, {...template,category:"MARKETING"},
        {...template,components:[{type:"BODY",text:"{{1}}"}]}, {...template,components:[...template.components,{type:"BUTTONS"}]},
        {...template,components:undefined}] }}));
    await expect(listWalletWhatsAppTemplates(options,send)).resolves.toEqual([
      {name:"mora",language:"es",status:"APPROVED",category:"UTILITY",body:"Revisa tu billetera en RAPIDY.",variables:0,eligible:true},
    ]);
    const [url,req] = send.mock.calls[0];
    expect(new URL(String(url)).searchParams.get("from_phone_number_id")).toBe(options.sender);
    expect(req?.headers).toEqual({"x-api-key":"qa","x-phone-number-id":options.sender});
  });

  it("requires the documented acceptance ID and never mistakes arbitrary success for delivery", async () => {
    const send = vi.fn()
      .mockResolvedValueOnce(Response.json({success:true}))
      .mockResolvedValueOnce(Response.json({success:true,data:{message_id:"wamid.QA",status:"sent"}}));
    const selected = {...options,name:"mora",language:"es"};
    await expect(sendWalletWhatsApp(selected,"+12025550123",send)).resolves.toBeNull();
    await expect(sendWalletWhatsApp(selected,"+12025550123",send)).resolves.toBe("wamid.QA");
    expect(JSON.parse(send.mock.calls[1][1].body)).toEqual({
      from_phone_number_id:"452",to:"12025550123",type:"template",
      template:{name:"mora",language:{code:"es"}},
    });
  });

  it("parses opt-ins strictly and rejects ambiguous or duplicate recipients", () => {
    expect(walletWhatsAppOptions({})).toBeNull();
    expect(walletWhatsAppConnection({ RAPIDY_WALLET_WHATSAPP_API_KEY: "  ", RAPIDY_WALLET_WHATSAPP_PHONE_NUMBER_ID: "452" })).toBeNull();
    expect(walletWhatsAppConnection({ RAPIDY_WALLET_WHATSAPP_API_KEY: " key ", RAPIDY_WALLET_WHATSAPP_PHONE_NUMBER_ID: "452 " }))
      .toEqual({ apiKey: "key", sender: "452" });
    const base = {
      RAPIDY_WALLET_WHATSAPP_ENABLED: "true",
      RAPIDY_WALLET_WHATSAPP_API_KEY: "qa",
      RAPIDY_WALLET_WHATSAPP_PHONE_NUMBER_ID: "452",
    };
    const parsed = walletWhatsAppOptions({ ...base, RAPIDY_WALLET_WHATSAPP_OPT_INS: " 8:+12025550123 , 9:+12025550124, " });
    expect(parsed?.recipients).toEqual(new Map([[8, "+12025550123"], [9, "+12025550124"]]));
    for (const optIns of [
      "8:+12025550123,8:+12025550124",
      "8:+12025550123,9:+12025550123",
      "8:12025550123",
      "0:+12025550123",
      "8:+12025550123:extra",
      "abc:+12025550123",
    ]) {
      expect(() => walletWhatsAppOptions({ ...base, RAPIDY_WALLET_WHATSAPP_OPT_INS: optIns })).toThrow("Invalid WhatsApp opt-ins");
    }
    expect(() => walletWhatsAppOptions({ ...base, RAPIDY_WALLET_WHATSAPP_OPT_INS: "8:+12025550123" })).not.toThrow();
    expect(() => walletWhatsAppOptions({
      RAPIDY_WALLET_WHATSAPP_ENABLED: "true",
      RAPIDY_WALLET_WHATSAPP_OPT_INS: "8:+12025550123",
    })).toThrow("Invalid WhatsApp reminder config");
  });

  it("does not call the provider for invalid recipients/templates or non-2xx responses", async () => {
    const selected = { ...options, name: "mora", language: "es" };
    const send = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => new Response(null));
    await expect(sendWalletWhatsApp(selected, "12025550123", send)).resolves.toBeNull();
    await expect(sendWalletWhatsApp(selected, "+123", send)).resolves.toBeNull();
    await expect(sendWalletWhatsApp({ ...selected, name: "Bad Name" }, "+12025550123", send)).resolves.toBeNull();
    expect(send).not.toHaveBeenCalled();

    const failed = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      new Response("<html>error</html>", { status: 503 }));
    await expect(sendWalletWhatsApp(selected, "+12025550123", failed)).resolves.toBeNull();
    expect(failed.mock.calls[0][1]).toMatchObject({ redirect: "error" });
    expect(failed.mock.calls[0][1]?.signal).toBeInstanceOf(AbortSignal);

    const unavailable = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) =>
      new Response("not json", { status: 200 }));
    await expect(listWalletWhatsAppTemplates(options, unavailable)).rejects.toThrow("WhatsApp catalog unavailable");
    expect(unavailable.mock.calls[0][1]).toMatchObject({ redirect: "error" });
    const rejected = vi.fn(async (_url: string | URL | Request, _init?: RequestInit): Promise<Response> => {
      throw new DOMException("timed out", "TimeoutError");
    });
    await expect(sendWalletWhatsApp(selected, "+12025550123", rejected)).rejects.toMatchObject({ name: "TimeoutError" });
  });
});
