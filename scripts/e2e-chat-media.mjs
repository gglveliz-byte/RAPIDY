import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = new URL(process.env.E2E_BASE_URL || "http://127.0.0.1:4181");
assert.equal(base.hostname, "127.0.0.1");
assert(process.env.CHROME_PATH);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const audio = Buffer.from("RIFF0000WAVEfmt ");
const photo = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aZ3sAAAAASUVORK5CYII=", "base64");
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
        assert.equal(send.attachment.base64, (role === "customer" ? photo : audio).toString("base64"));
        saved.push(send);
      }
      if (api === "chat.getByOrder") json = saved.map((send, i) => ({ id: i + 1, senderType: send.as, message: "Archivo adjunto", attachmentMime: send.attachment.mime, createdAt: new Date().toISOString() }));
      if (api === "chat.getAttachment") { reads++; json = saved[JSON.parse(url.searchParams.get("input")).json.messageId - 1].attachment; }
      return route.fulfill({json:{result:{data:{json}}}});
    });
    const page = await context.newPage();
    await page.goto(new URL(role === "customer" ? "/chat/2" : "/driver/chat/2", base).href, {waitUntil:"domcontentloaded",timeout:10000});
    if (role === "driver") {
      await page.getByRole("button",{name:"Abrir foto"}).click();
      await page.getByRole("img",{name:"Foto adjunta"}).waitFor();
    }
    await page.locator('input[type="file"]').setInputFiles(role === "customer"
      ? {name:"prueba.png",mimeType:"image/png",buffer:photo}
      : {name:"prueba.wav",mimeType:"audio/wav",buffer:audio});
    await page.getByRole("button",{name:"Enviar archivo"}).click();
    const name = role === "customer" ? "Abrir foto" : "Abrir audio";
    await page.getByRole("button",{name,exact:true}).click();
    await page.locator(role === "customer" ? 'img[alt="Foto adjunta"]' : 'audio[aria-label="Audio adjunto"]').waitFor();
    await context.close();
  }
  assert.equal(reads, 3);
  console.log("2 rutas móviles: seleccionar, enviar y abrir foto/audio con API simulada");
} finally { await browser.close(); }
