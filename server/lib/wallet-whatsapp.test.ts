import { describe, expect, it, vi } from "vitest";
import { listWalletWhatsAppTemplates, sendWalletWhatsApp } from "./wallet-whatsapp";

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
      {name:"mora",language:"es",status:"APPROVED",category:"UTILITY"},
    ]);
    const [url,req] = send.mock.calls[0];
    expect(new URL(String(url)).searchParams.get("from_phone_number_id")).toBe(options.sender);
    expect(req?.headers).toEqual({"x-api-key":"qa"});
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
});
