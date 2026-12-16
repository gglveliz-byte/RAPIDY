import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const base = new URL(process.env.E2E_BASE_URL || "http://127.0.0.1:4285");
assert.equal(base.hostname,"127.0.0.1");
assert(process.env.CHROME_PATH);
const proofBase64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jD7sAAAAASUVORK5CYII=";
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args:["--no-sandbox","--disable-dev-shm-usage"] });
try {
  const ctx = await browser.newContext({viewport: {width: 360, height: 740}, serviceWorkers: "block"});
  const admin = { id: 9, name: "QA", role: "admin" };
  const transfer = {id:"11111111-1111-4111-8111-111111111111",driverId:8,driverName:"Mario QA",status:"pending",kind:"withdrawal",amountCents:1000,createdAt:"2026-12-16T18:00:00Z",reference:null,reason:null,hasProof:false,claim:"unclaimed",bankAccount:null};
  const debt = {...transfer,id:"22222222-2222-4222-8222-222222222222",driverId:10,driverName:"Diana QA",kind:"debt_payment",amountCents:375,hasProof:true,reference:"DEP-111"};
  let saved = false;
  await ctx.route("**/*", route => {
    const request = route.request(), url = new URL(request.url());
    if (url.origin !== base.origin) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    const proc = url.pathname.split("/api/trpc/")[1];
    if (!proc) return route.fulfill({ contentType:"text/event-stream", body:"" });
    const input = request.method()==="POST" ? request.postDataJSON().json : JSON.parse(url.searchParams.get("input") || "{}").json;
    const responders = {
      "login.checkAuth": {authenticated:true,user:admin,role:"admin"},
      "admin.webPushConfig": {publicKey:null},
      "wallet.adminList": {enabled:true,requests:[transfer,debt].filter(row=>row.status===(input?.status??"pending"))},
      "admin.settings": [],
    };
    if (proc === "wallet.claimWithdrawal") {
      assert.equal(input.id,transfer.id); assert.equal(input.action,"claim");
      transfer.claim = "mine"; transfer.bankAccount={bank:"Banco QA",accountType:"savings",accountNumber:"2101000000",holderName:"Mario QA"};
      responders[proc]={success:true};
    }
    if (proc === "wallet.getProof") {
      assert.equal(input.id,debt.id); assert.equal(input.as,"admin");
      responders[proc]={proof:"data:image/png;base64,"+proofBase64};
    }
    if (proc === "wallet.resolve") {
      assert.equal(input.action,"confirm");
      if (input.id===transfer.id) {assert.equal(input.reference,"PAGO-111"); assert(input.proof.startsWith("data:image/png;base64,")); transfer.status="confirmed";}
      else {assert.equal(input.id,debt.id); assert.equal(input.proof,undefined); debt.status="confirmed";}
      responders[proc]={success:true};
    }
    if (proc === "admin.updateSettingsBulk") {
      assert.deepEqual(Object.fromEntries(input.settings.map(x=>[x.key,x.value])),{
        wallet_debt_daily:"true",wallet_debt_threshold_cents:"1000",wallet_debt_grace_hours:"24",wallet_debt_bank_details:"Cuenta QA no real",
      });
      saved = true;
      responders[proc]={success:true};
    }
    return route.fulfill({ json:{result:{data:{json:responders[proc]??null}}} });
  });
  const page = await ctx.newPage();
  await page.goto(new URL("/admin/wallet",base).href);
  await page.getByRole("button",{name:/Retiro.*Mario QA/}).click();
  assert.equal(await page.getByText("2101000000",{exact:false}).count(),0);
  await page.getByRole("button",{name:"Tomar retiro"}).click();
  await page.getByText("2101000000 (ahorros)").waitFor();
  await page.getByLabel("Referencia bancaria").fill("PAGO-111");
  await page.getByLabel("Subir comprobante").setInputFiles({name:"qa.png",mimeType:"image/png",buffer:Buffer.from(proofBase64,"base64")});
  await page.getByLabel(/Ya hice la transferencia/).check();
  await page.getByRole("button",{name:"Confirmar registro"}).click();
  await page.getByRole("button",{name:/Retiro.*Mario QA/}).waitFor({state:"hidden"});
  await page.getByRole("button",{name:/Depósito por deuda.*Diana QA/}).click();
  await page.getByRole("button",{name:"Ver comprobante"}).click();
  await page.getByRole("img",{name:/Comprobante bancario/}).waitFor();
  await page.getByLabel(/Verifiqué en el banco/).check();
  await page.getByRole("button",{name:"Confirmar registro"}).click();
  await page.getByText("No hay solicitudes en este estado.").waitFor();
  await page.getByLabel(/Corte diario/).check();
  await page.getByLabel(/Umbral de deuda/).fill("10,00");
  await page.getByLabel(/Cuenta RAPIDY/).fill("Cuenta QA no real");
  await page.getByRole("button",{name:"Guardar reglas"}).click();
  await page.getByText("Reglas de cobranza guardadas.").waitFor();
  assert(saved);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  console.log("PASS Admin móvil: reclamo exclusivo, comprobante de retiro, abono y reglas de cobranza.");
} finally { await browser.close(); }
