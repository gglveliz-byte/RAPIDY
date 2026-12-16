import assert from "node:assert/strict";
import { chromium } from "playwright-core";
const origin = new URL(process.env.E2E_BASE_URL || "http://127.0.0.1:4195");
assert.equal(origin.hostname, "127.0.0.1");
assert(process.env.CHROME_PATH, "Set executable CHROME_PATH");
const browser = await chromium.launch({executablePath: process.env.CHROME_PATH, args: ["--no-sandbox", "--disable-dev-shm-usage"]});
try {
  const context = await browser.newContext({viewport:{width:360,height:740}, serviceWorkers:"block"});
  const zoneId = "25bd900c-1127-4453-982f-e6d65aea87ad";
  const campaigns = [];
  const errors = [];
  await context.route("**/*", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin.origin) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    const proc = url.pathname.split("/api/trpc/")[1];
    if (!proc) return route.fulfill({contentType:"text/event-stream",body:""});
    let json = [];
    if (proc === "login.checkAuth") json = {authenticated:true,role:"admin",user:{id:2,role:"admin"}};
    if (proc === "campaign.list") json = {walletEnabled:true,campaigns};
    if (proc === "admin.serviceZones") json = [{id:zoneId,name:"Sector ficticio"}];
    if (proc === "campaign.create") {
      const data = request.postDataJSON().json;
      assert.deepEqual(data, {name:"Lluvia QA",amountCents:275,startsAt:"2099-02-01T12:00:00.000Z",endsAt:"2099-02-01T22:30:00.000Z",zoneId});
      campaigns.push({...data,id:1,zone:{name:"Sector ficticio"}});
      json = {id:1};
    }
    if (proc === "campaign.stop") {
      assert.equal(request.postDataJSON().json.id, 1);
      campaigns[0].stoppedAt = new Date().toISOString();
      json = {id:1};
    }
    return route.fulfill({json:{result:{data:{json}}}});
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(new URL("/admin/campanas",origin).href);
  await page.getByRole("heading",{name:"Campañas para repartidores"}).waitFor();
  await page.getByLabel("Nombre",{exact:true}).fill("Lluvia QA");
  await page.getByLabel("Bono por entrega (USD)").fill("2.75");
  await page.getByLabel("Sector del destino").selectOption(zoneId);
  await page.getByLabel("Inicio (hora Ecuador)").fill("2099-02-01T07:00");
  await page.getByLabel("Fin (hora Ecuador)").fill("2099-02-01T17:30");
  await page.getByRole("button",{name:"Programar campaña"}).click();
  await page.getByText("Campaña #1 guardada.").waitFor();
  await page.getByText("Programada · Sector ficticio").waitFor();
  await page.getByRole("button",{name:"Detener campaña"}).click();
  await page.getByRole("button",{name:"Confirmar detener"}).click();
  await page.getByText("Detenida · Sector ficticio").waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors, []);
  console.log("PASS campaign admin mobile: create in Ecuador timezone and stop");
} finally { await browser.close(); }
