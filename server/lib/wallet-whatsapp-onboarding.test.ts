import { describe, expect, it, vi } from "vitest";
import { checkRapidyLine, matchInbound, beginWaSignup } from "./wallet-whatsapp-onboarding";
const config = { apiKey:"mock", secret:"not-a-real-secret-use-fixture-only", origin:"https://rapidy.example" };
describe("NeuroAPI RAPIDY onboarding",()=>{
  it("uses documented payload and never returns a signup URL on a foreign host",async()=>{
    const fake = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => Response.json({success:true,
      data:{session_id:"QA",url:"https://neurochat.com.ec/connect/session?id=QA&token=fixture"}}));
    await expect(beginWaSignup(config,"coexistence",fake)).resolves.toEqual({url:"https://neurochat.com.ec/connect/session?id=QA&token=fixture"});
    expect(JSON.parse(String(fake.mock.calls[0][1]?.body))).toEqual({
      service_type:"whatsapp_cloud_api",connection_mode:"coexistence",
      return_url:config.origin+"/admin/whatsapp?whatsapp=return",webhook_url:config.origin+"/api/webhooks/neuroapi/whatsapp",
      webhook_secret:config.secret,
    });
    fake.mockResolvedValueOnce(Response.json({success:true,data:{session_id:"QA",url:"https://neurochat.com.ec.other.example/connect/session?id=QA&token=fixture"}}));
    await expect(beginWaSignup(config,"coexistence",fake)).rejects.toThrow("WA_URL");
  });
  it("passes only the session binding to the callback without querying other accounts",async()=>{
    const fake=vi.fn().mockResolvedValueOnce(Response.json({success:true,data:{
      url:"https://neurochat.com.ec/connect/session?id=QA&token=test",session_id:"QA"}}));
    await beginWaSignup(config,"coexistence",fake,"binding-id");
    expect(fake).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fake.mock.calls[0][1].body).webhook_url).toBe(config.origin+"/api/webhooks/neuroapi/whatsapp?binding=binding-id");
  });
  it("lets the scoped signup endpoint deny an OTP-only key before provisioning",async()=>{
    const fake = vi.fn().mockResolvedValueOnce(Response.json({success:false,code:"NEUROAPI_SCOPE_DENIED"},{status:403}));
    await expect(beginWaSignup(config,"coexistence",fake)).rejects.toMatchObject({unauthorized:true,stage:"signup",status:403,code:"NEUROAPI_SCOPE_DENIED"});
    expect(fake).toHaveBeenCalledTimes(1);
    expect(fake.mock.calls[0][0]).toContain("/connect/sessions");
  });
  it("separates the key and redacts provider errors",async()=>{
    const fake=vi.fn().mockResolvedValueOnce(Response.json({code:"META_ACCOUNT_RESTRICTED",error:"private-number"},{status:403}));
    await expect(beginWaSignup(config,"coexistence",fake)).rejects.toMatchObject({diagnostic:expect.not.stringContaining("private-number")});
  });
});

it("aísla la línea y rechaza sesiones vencidas y estados sin mensaje",()=>{
  const raw=JSON.stringify({display:"+593991234567",nonce:"abc",expires:100});
  const event={entry:[{changes:[{value:{metadata:{display_phone_number:"+593 99 123 4567",phone_number_id:"12345"},messages:[{id:"ok"}]}}]}]};
  expect(matchInbound(raw,"abc",event,99)?.sender).toBe("12345");
  expect(matchInbound(raw,"abc",event,100)).toBeNull();
  expect(matchInbound(raw,"xyz",event,99)).toBeNull();
  expect(matchInbound(raw.replace("4567","0000"),"abc",event,99)).toBeNull();
  event.entry[0].changes[0].value.messages=[];
  expect(matchInbound(raw,"abc",event,99)).toBeNull();
});

it("comprueba únicamente la línea de la sesión sin exponer el resto",async()=>{
  const line={otp_phone_number_id:"2d219d91-d8ee-4360-977a-e4842368f336",phone_number_id:"123456",phone_number:"+12025550123",
    webhook_url:config.origin+"/api/webhooks/neuroapi/whatsapp?binding=abc",webhook_is_active:true};
  const pending={display:line.phone_number,nonce:"abc"};
  const provider=(rows:unknown[])=>vi.fn().mockResolvedValueOnce(Response.json({success:true,data:rows}))
    .mockResolvedValueOnce(Response.json({success:true,data:{status:"CONNECTED",connectionMode:"coexistence"}}));
  const other={...line,phone_number:"+12025550999",phone_number_id:"666666"};
  const ok=provider([other,line]);
  expect(await checkRapidyLine(config,pending,ok)).toEqual({status:"linked",sender:"123456"});
  expect(ok).toHaveBeenCalledTimes(2);
  expect(await checkRapidyLine(config,pending,provider([other]))).toEqual({status:"missing"});
  expect(await checkRapidyLine(config,pending,provider([line,line]))).toEqual({status:"ambiguous"});
  const foreign=provider([{...line,webhook_url:"https://other.example/callback"}]);
  expect(await checkRapidyLine(config,pending,foreign)).toEqual({status:"otherWebhook"});
  expect(foreign).toHaveBeenCalledTimes(1);
});
