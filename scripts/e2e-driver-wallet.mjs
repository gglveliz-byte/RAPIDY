import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const target = new URL(process.env.E2E_BASE_URL || "http://127.0.0.1:4274");
assert.equal(target.hostname, "127.0.0.1");
const base = target.origin;
assert(process.env.CHROME_PATH);
const image = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+j6e0AAAAASUVORK5CYII=";
const browser = await chromium.launch({ executablePath:process.env.CHROME_PATH, args:["--no-sandbox", "--disable-dev-shm-usage"] });
try {
  const ctx = await browser.newContext({viewport:{width:320,height:640},serviceWorkers:"block"});
  const driver = { id:23, name:"Rider QA", role:"driver" };
  await ctx.addInitScript(user=>localStorage.setItem("driver_user",JSON.stringify(user)),driver);
  const wallet = {enabled:true,availableCents:4800,reservedCents:0, paidCents:0,debtCents:0,pendingDebtCents:0,withdrawalFrozen:false,ordersBlocked:false,platformBankDetails:"QA banco ficticio",bankAccount:null,requests:[]};
  let errorLoading = true;
  const withdrawals = [];
  const received = [];
  await ctx.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (url.origin !== base) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    const proc = url.pathname.split("/api/trpc/")[1];
    let json={ok:true};
    if (proc === "login.checkAuth") json={authenticated:true,role:"driver",user:driver};
    if (proc === "driver.getEarnings") json=[];
    if (proc === "wallet.getMine") {
      if (errorLoading) return route.fulfill({status:503,json:{error:{json:{message:"QA no disponible",code:-32603,data:{code:"SERVICE_UNAVAILABLE"}}}}});
      json=wallet;
    }
    if (proc === "wallet.saveBankAccount") wallet.bankAccount=route.request().postDataJSON().json;
    if (proc === "wallet.requestWithdrawal") {
      const payload=route.request().postDataJSON().json;
      withdrawals.push(payload);
      if (withdrawals.length === 1) return route.fulfill({status:503,json:{error:{json:{message:"Conexión interrumpida",code:-32603,data:{code:"SERVICE_UNAVAILABLE"}}}}});
      wallet.requests.push({id:"21212121-2121-4212-8121-212121212121",kind:"withdrawal",status:"pending",amountCents:payload.amountCents,createdAt:"2026-12-01T00:00:00Z",hasProof:false});
      wallet.availableCents-=payload.amountCents;
      wallet.reservedCents+=payload.amountCents;wallet.debtCents=1050;wallet.withdrawalFrozen=true;
    }
    if (proc === "wallet.reportDebtPayment") {
      const payload=route.request().postDataJSON().json;
      received.push(payload);
      wallet.requests.push({id:"22222222-2222-4222-8222-222222222222",kind:"debt_payment",status:"pending",reference:payload.reference,amountCents:payload.amountCents,createdAt:"2026-12-01T00:00:00Z",hasProof:true});
    }
    if (proc === "wallet.getProof") json={proof:"data:image/png;base64,"+image};
    return route.fulfill({json:{result:{data:{json}}}});
  });
  const page=await ctx.newPage();
  const pageErrors=[];
  page.on("pageerror", e=>pageErrors.push(e.message));
  await page.goto(base+"/driver/earnings",{waitUntil:"domcontentloaded"});
  await page.getByRole("link",{name:"Billetera: retiros y pagos"}).click();
  await page.getByText("No pudimos cargar la billetera.").waitFor();
  errorLoading=false;
  await page.getByRole("button",{name:"Reintentar",exact:true}).click();
  await page.getByRole("button",{name:"Agregar cuenta"}).click();
  await page.getByLabel("Banco o cooperativa").fill("Banco Guayaquil");
  await page.getByLabel("Número de cuenta").fill("01234567890");
  await page.getByLabel("Titular").fill("Nombre QA");
  await page.getByRole("button",{name:"Guardar cuenta"}).click();
  await page.getByText("Banco Guayaquil · ••••7890").waitFor();
  await page.getByLabel("Importe del retiro").fill("10,35");
  await page.getByRole("button",{name:"Solicitar retiro",exact:true}).click();
  await page.getByText("Conexión interrumpida").waitFor();
  await page.getByRole("button",{name:"Solicitar retiro",exact:true}).click();
  await page.getByText("Retiro #21212121").waitFor();
  assert.equal(withdrawals[0].amountCents,1035);
  assert.equal(withdrawals[0].idempotencyKey,withdrawals[1].idempotencyKey);
  await page.getByText("Pagar ahora",{exact:true}).click();
  await page.getByLabel("Importe transferido").fill("10,50");
  await page.getByLabel("Referencia bancaria").fill("QA-001");
  await page.getByLabel("Imagen del comprobante").setInputFiles({name:"qa.png",mimeType:"image/png",buffer:Buffer.from(image,"base64")});
  await page.getByRole("button",{name:"Enviar comprobante"}).click();
  await page.getByText("Pago de deuda #22222222").waitFor();
  await page.getByRole("button",{name:"Ver comprobante"}).click();
  await page.getByAltText("Comprobante de solicitud #22222222").waitFor();
  assert.deepEqual(received.map(p=>[p.amountCents,p.reference,p.proof.startsWith("data:image/png;base64,")]),[[1050,"QA-001",true]]);
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),320);
  assert.deepEqual(pageErrors,[]);
  console.log("PASS 320×640 Ganancias → Billetera; retry load; bank; withdrawal retry same key; debt proof+history");
} finally { await browser.close(); }
