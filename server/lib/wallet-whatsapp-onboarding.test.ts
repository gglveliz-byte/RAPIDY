import { describe, expect, it, vi } from "vitest";
import { beginWaSignup, canCreateForWaba, checkSharedWhatsAppScope, parseWaNumbers, waNumbers, verifyWaSender } from "./wallet-whatsapp-onboarding";
const config = { apiKey:"mock", secret:"not-a-real-secret-use-fixture-only", origin:"https://rapidy.example" };
describe("NeuroAPI RAPIDY onboarding",()=>{
  it("uses documented payload and never returns a signup URL on a foreign host",async()=>{
    const fake = vi.fn(async (_url: string | URL | Request, _init?: RequestInit) => Response.json({success:true,
      data:{session_id:"QA",url:"https://neurochat.com.ec/connect/session?id=QA&token=fixture"}}));
    await expect(beginWaSignup(config,"coexistence",fake)).resolves.toEqual({url:"https://neurochat.com.ec/connect/session?id=QA&token=fixture"});
    expect(JSON.parse(String(fake.mock.calls[0][1]?.body))).toEqual({
      service_type:"whatsapp_cloud_api",connection_mode:"coexistence",
      return_url:config.origin+"/admin/settings?whatsapp=return",webhook_url:config.origin+"/api/webhooks/neuroapi/whatsapp",
      webhook_secret:config.secret,
    });
    fake.mockResolvedValueOnce(Response.json({success:true,data:{session_id:"QA",url:"https://neurochat.com.ec.other.example/connect/session?id=QA&token=fixture"}}));
    await expect(beginWaSignup(config,"coexistence",fake)).rejects.toThrow("WA_URL");
  });
  it("checks shared OTP key scope without creating an onboarding session",async()=>{
    vi.stubEnv("RAPIDY_WALLET_WHATSAPP_API_KEY","");
    vi.stubEnv("NEUROCHAT_API_KEY","otp-fixture-only");
    const fake = vi.fn()
      .mockResolvedValueOnce(Response.json({success:false,code:"NEUROAPI_SCOPE_DENIED"},{status:403}))
      .mockResolvedValueOnce(Response.json({success:false,error:{code:"NEUROAPI_PHONE_NOT_FOUND"}},{status:404}));
    try {
      await expect(checkSharedWhatsAppScope("otp-fixture-only",fake)).rejects.toMatchObject({unauthorized:true,stage:"scope",status:403,code:"NEUROAPI_SCOPE_DENIED"});
      await expect(checkSharedWhatsAppScope("otp-fixture-only",fake)).resolves.toBeUndefined();
      expect(fake.mock.calls.every(([url,req])=>url.includes("/messaging/templates?limit=1") && req.method === "GET")).toBe(true);
    } finally { vi.unstubAllEnvs(); }
  });
  it("does not create templates when provider selection could target another WABA",()=>{
    const first = {id:"a",sender:"123456",display:"+12025550123",waba:"999999"};
    const second = {id:"b",sender:"234567",display:"+12025550124",waba:"111111"};
    expect(canCreateForWaba([first],"123456")).toBe(true);
    expect(canCreateForWaba([first,second],"123456")).toBe(false);
    expect(canCreateForWaba([first,{...second,waba:null}],"123456")).toBe(false);
    expect(canCreateForWaba([first,{...second,waba:first.waba}],"123456")).toBe(true);
  });
  it("accepts only documented aliases and list wrappers, preserving all WABAs",async()=>{
    const row = {otp_phone_number_id:"2d219d91-d8ee-4360-977a-e4842368f336",phone_number:"+12025550123",
      phone_number_id:"123456",waba_id:"999999"};
    const expected = [{id:row.otp_phone_number_id,sender:"123456",display:row.phone_number,waba:row.waba_id}];
    expect(parseWaNumbers([row])).toEqual(expected);
    expect(parseWaNumbers({numbers:[row]})).toEqual(expected);
    expect(parseWaNumbers({items:[row]})).toEqual(expected);
    expect(()=>parseWaNumbers([{...row,id:"3d219d91-d8ee-4360-977a-e4842368f338"}])).toThrow();
    expect(()=>parseWaNumbers([row,{phone_number_id:"123456"}])).toThrow();
    const failure = vi.fn().mockResolvedValueOnce(Response.json({success:true,data:{unexpected:"private-token-value"}}))
      .mockResolvedValueOnce(Response.json({success:false,code:"META_ACCOUNT_RESTRICTED",error:"private-number"},{status:403}))
      .mockResolvedValueOnce(new Response("<html>secret-page</html>",{status:200}));
    await expect(waNumbers("mock",failure)).rejects.toMatchObject({diagnostic:"[numbers HTTP 200 schema obj(,otros)]"});
    await expect(waNumbers("mock",failure)).rejects.toMatchObject({diagnostic:"[numbers HTTP 403 http META_ACCOUNT_RESTRICTED obj(code,error,success)]"});
    await expect(waNumbers("mock",failure)).rejects.toMatchObject({diagnostic:"[numbers HTTP 200 json]"});
  });
  it("checks account membership and live status using scoped endpoint",async()=>{
    const fake = vi.fn().mockResolvedValueOnce(Response.json({success:true,data:[{id:"2d219d91-d8ee-4360-977a-e4842368f336",phone_number_id:"123456",display_phone_number:"+12025550123"}]}))
      .mockResolvedValueOnce(Response.json({success:true,data:{status:"CONNECTED",hasPaymentIssue:false}}));
    await expect(verifyWaSender("mock","123456",fake)).resolves.toEqual({sender:"123456",display:"+12025550123"});
    expect(fake.mock.calls[1][0]).toContain("/messaging/numbers/2d219d91-d8ee-4360-977a-e4842368f336/limits");
  });
});
