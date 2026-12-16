import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const origin = new URL(process.env.E2E_BASE_URL || "http://127.0.0.1:4187");
assert.equal(origin.hostname, "127.0.0.1");
assert(process.env.CHROME_PATH, "Provide CHROME_PATH to run local Chromium");
const browser = await chromium.launch({executablePath: process.env.CHROME_PATH, args: ["--no-sandbox", "--disable-dev-shm-usage"]});
const paths = { customer: "/profile/soporte", driver: "/driver/profile/soporte", merchant: "/commerce/profile/soporte", admin: "/admin/soporte" };
const submitted = [];
let queue = [{id: 1, requesterId: 2, role: "customer", subject: "Solicitud QA", message: "Un mensaje de pruebas", resolvedAt: null}];
try {
  for (const [role, path] of Object.entries(paths)) {
    const ctx = await browser.newContext({viewport: {width: 360, height: 740}, serviceWorkers: "block"});
    try {
      await ctx.route("**/*", (route) => {
        const request = route.request();
        const url = new URL(request.url());
        if (url.origin !== origin.origin) return route.abort();
        if (!url.pathname.startsWith("/api/")) return route.continue();
        const proc = url.pathname.split("/api/trpc/")[1];
        if (!proc) return route.fulfill({ contentType: "text/event-stream", body: "" });
        const roleUser = {id: 2, role, name: "QA"};
        const responses = {
          "login.checkAuth": {authenticated: true, user: roleUser, role},
          "customer.checkAuth": {customer: role === "customer" ? roleUser : null},
          "settings.getPublic": {support_phone: role === "driver" ? "555-HELP" : "+1 202 555 0195", support_email: role === "driver" ? "" : "support@example.test"},
          "support.mine": [],
          "support.queue": queue,
        };
        if (proc === "support.create") {
          submitted.push(request.postDataJSON().json);
          responses[proc] = {id: 1};
        }
        if (proc === "support.resolve") {
          const {id, reply} = request.postDataJSON().json;
          assert.equal(reply, "Respuesta de prueba");
          queue = [];
          responses[proc] = {id};
        }
        return route.fulfill({json: {result: {data: {json: responses[proc] ?? []}}}});
      });
      const page = await ctx.newPage();
      await page.goto(new URL(path, origin).href);
      if (role === "admin") {
        await page.getByRole("heading", {name: "Solicitudes de soporte"}).waitFor();
        await page.getByLabel("Respuesta", {exact: true}).fill("Respuesta de prueba");
        await page.getByRole("button", {name: "Responder y cerrar"}).click();
        await page.getByText("No hay solicitudes en esta vista.").waitFor();
      } else {
        await page.getByRole("heading", {name: "Ayuda y soporte"}).waitFor();
        await page.getByText("Aún no tienes solicitudes.").waitFor();
        if (role === "driver") {
          assert.equal(await page.getByRole("link", {name: "WhatsApp"}).count(), 0);
          assert.equal(await page.getByRole("link", {name: "Correo"}).count(), 0);
        } else {
          assert.equal(await page.getByRole("link", {name: "WhatsApp"}).getAttribute("href"), "https://wa.me/12025550195");
          assert.equal(await page.getByRole("link", {name: "Correo"}).getAttribute("href"), "mailto:support@example.test");
        }
        await page.getByLabel("Asunto").fill("Solicitud QA");
        await page.getByLabel("Mensaje").fill("Un mensaje de pruebas");
        await page.getByRole("button", {name: "Enviar solicitud"}).click();
        await page.getByText("Solicitud #1 recibida. Aquí podrás ver la respuesta.").waitFor();
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      console.log("PASS", role, path);
    } finally {
      await ctx.close();
    }
  }
  assert.deepEqual(submitted.map(({role}) => role), ["customer", "driver", "merchant"]);
} finally {
  await browser.close();
}
