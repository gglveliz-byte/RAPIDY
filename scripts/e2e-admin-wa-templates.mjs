import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const origin = new URL(process.env.E2E_BASE_URL || "http://127.0.0.1:4231");
assert.equal(origin.hostname, "127.0.0.1");
assert(process.env.CHROME_PATH, "Set executable CHROME_PATH");
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
try {
  const context = await browser.newContext({ viewport: { width: 360, height: 740 }, serviceWorkers: "block" });
  const writes = [];
  const errors = [];
  let configured = true;
  let catalogReads = 0;
  let rejected = true;
  let current = null;
  const catalog = [
    { name: "aviso_mora", language: "es", status: "APPROVED", category: "UTILITY" },
    { name: "aviso_mora", language: "es_MX", status: "APPROVED", category: "UTILITY" },
  ];
  await context.route("**/*", (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== origin.origin) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    const proc = url.pathname.split("/api/trpc/")[1];
    if (!proc) return route.fulfill({ contentType: "text/event-stream", body: "" });
    let json = [];
    if (proc === "login.checkAuth") json = { authenticated: true, role: "admin", user: { id: 2, role: "admin" } };
    if (proc === "admin.waTemplates.get") json = { configured, enabled: false, templateName: current?.name ?? null, language: current?.language ?? null };
    if (proc === "admin.waTemplates.list") {
      catalogReads++;
      json = { templates: catalog };
    }
    if (proc === "admin.waTemplates.save") {
      writes.push(request.postDataJSON().json);
      if (rejected) return route.fulfill({ status: 400, json: { error: { json: { message: "Plantilla no disponible", code: -32600, data: { code: "BAD_REQUEST", httpStatus: 400 } } } } });
      current = writes.at(-1);
      json = { success: true };
    }
    return route.fulfill({ json: { result: { data: { json } } } });
  });
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(new URL("/admin/settings", origin).href);
  await page.getByRole("heading", { name: "WhatsApp: cobranza por mora" }).waitFor();
  await page.getByText("Despacho automático: desactivado").waitFor();
  const save = page.getByRole("button", { name: "Guardar plantilla" });
  await save.waitFor();
  assert(await save.isDisabled());
  await page.getByLabel("Plantilla aprobada").selectOption({ label: "aviso_mora (es_MX)" });
  await save.click();
  await page.getByText("No se pudo guardar la plantilla.", { exact: false }).waitFor();
  rejected = false;
  await save.click();
  await page.getByText("Plantilla guardada. No se envió ningún mensaje.").waitFor();
  assert.deepEqual(writes, [{ name: "aviso_mora", language: "es_MX" }, { name: "aviso_mora", language: "es_MX" }]);
  assert(await save.isDisabled());
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.reload();
  await page.getByText("Plantilla guardada: aviso_mora (es_MX)").waitFor();
  const before = catalogReads;
  configured = false;
  await page.reload();
  await page.getByText("NeuroAPI para mensajería no está configurado en el servidor.").waitFor();
  assert.equal(catalogReads, before);
  assert.deepEqual(errors, []);
  console.log("PASS mobile Settings: approved language selection, save failure and retry, reload, and unconfigured state");
} finally {
  await browser.close();
}
