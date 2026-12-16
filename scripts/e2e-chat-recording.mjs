import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = new URL(process.env.E2E_BASE_URL || "http://127.0.0.1:4181");
assert.equal(base.hostname, "127.0.0.1");
assert(process.env.CHROME_PATH);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ["--no-sandbox", "--disable-dev-shm-usage", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"] });
const saved = [];
let reads = 0;
try {
  for (const role of ["customer", "driver"]) {
    const context = await browser.newContext({ viewport: {width: 360,height: 740}, serviceWorkers: "block" });
    await context.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin !== base.origin) return route.abort();
      if (!url.pathname.startsWith("/api/")) return route.continue();
      const api = url.pathname.split("/api/trpc/")[1];
      if (!api) return route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: "" });
      let json = [];
      if (api === "customer.checkAuth") json = { customer: role === "customer" ? { id: 1, firstName: "QA", lastName: "Demo" } : null };
      if (api === "login.checkAuth") json = { authenticated: true, role, user: { id: 2, name: "QA", role } };
      if (api === "chat.send") {
        const send = route.request().postDataJSON().json;
        assert.equal(send.as, role);
        assert.equal(send.attachment.mime, "audio/webm");
        assert.equal(Buffer.from(send.attachment.base64, "base64").subarray(0, 4).toString("hex"), "1a45dfa3");
        saved.push(send);
      }
      if (api === "chat.getByOrder") json = saved.map((send, i) => ({ id: i + 1, senderType: send.as, message: "Archivo adjunto", attachmentMime: send.attachment.mime, createdAt: new Date().toISOString() }));
      if (api === "chat.getAttachment") { reads++; json = saved[JSON.parse(url.searchParams.get("input")).json.messageId - 1].attachment; }
      return route.fulfill({json:{result:{data:{json}}}});
    });
    const page = await context.newPage();
    await page.goto(new URL(role === "customer" ? "/chat/2" : "/driver/chat/2", base).href, {waitUntil:"domcontentloaded",timeout:10000});
    await page.getByRole("button",{name:"Grabar audio"}).click();
    await page.getByRole("button",{name:"Cancelar grabación"}).click();
    assert.equal(saved.length, role === "customer" ? 0 : 1);
    await page.getByRole("button",{name:"Grabar audio"}).click();
    await page.getByRole("button",{name:"Detener grabación"}).waitFor();
    await page.waitForTimeout(550);
    await page.getByRole("button",{name:"Detener grabación"}).click();
    await page.getByLabel("Escuchar audio antes de enviar").waitFor();
    await page.getByRole("button",{name:"Enviar archivo"}).click();
    await page.getByRole("button",{name:"Abrir audio",exact:true}).last().click();
    await page.locator('audio[aria-label="Audio adjunto"]').waitFor();
    await context.close();
  }
  assert.equal(reads, 2);
  console.log("2 rutas móviles: grabar, cancelar, previsualizar, enviar y abrir notas de voz con API simulada");
} finally { await browser.close(); }
