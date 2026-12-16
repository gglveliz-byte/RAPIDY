import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const base = new URL(process.env.E2E_BASE_URL || "http://127.0.0.1:4173");
assert.equal(base.hostname, "127.0.0.1", "Run against an isolated local preview only");
assert(process.env.CHROME_PATH, "Set CHROME_PATH to a Chromium executable");

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const customer = { id: 1, firstName: "QA", lastName: "Frontend", phone: "+12025550195", address: "Calle de prueba" };
const commerce = { id: 10, name: "Local QA", isOpen: "open", isActive: "active", category: "Comida" };
const common = {
  "commerce.me": commerce,
  "commerce.getById": commerce,
  "commerce.getStats": { totalOrders: 0, totalSales: 0 },
  "product.getByCommerce": [],
  "order.getCommerceOrders": [],
  "chat.getByOrder": [],
  "driver.list": [],
};
const cases = [
  { role: "customer", path: "/store/10", procedure: "commerce.getById", failure: "No pudimos cargar el comercio", success: "Local QA" },
  { role: "customer", path: "/store/10", procedure: "product.getByCommerce", failure: "No pudimos cargar el catálogo", success: "Local QA" },
  { role: "merchant", path: "/commerce", procedure: "commerce.getStats", failure: "No se pudo cargar el resumen del comercio", success: "Ventas" },
  { role: "admin", path: "/admin/drivers", procedure: "driver.list", failure: "No se pudieron cargar los repartidores.", success: "En línea" },
  { role: "driver", path: "/driver/chat/2", procedure: "chat.getByOrder", failure: "No se pudo cargar el chat:", success: "Pedido #2" },
];

let failed = false;
try {
  for (const scenario of cases) {
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, serviceWorkers: "block" });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    let unavailable = true;
    let requests = 0;
    try {
      await context.route("**/*", async (route) => {
        const url = new URL(route.request().url());
        if (url.origin !== base.origin) return route.abort();
        if (!url.pathname.startsWith("/api/")) return route.continue();
        const procedure = url.pathname.split("/api/trpc/")[1];
        if (!procedure) return route.fulfill({ status: 200, headers: { "content-type": "text/event-stream" }, body: "" });
        if (procedure === scenario.procedure) {
          requests++;
          if (unavailable) return route.fulfill({ status: 503, json: { error: { json: { message: "Fallo QA", code: -32603, data: { code: "INTERNAL_SERVER_ERROR", httpStatus: 503 } } } } });
        }
        const login = { authenticated: true, role: scenario.role, user: { id: 2, name: "QA", role: scenario.role } };
        const json = procedure === "customer.checkAuth" ? { customer: scenario.role === "customer" ? customer : null }
          : procedure === "login.checkAuth" ? login : (common[procedure] ?? []);
        return route.fulfill({ json: { result: { data: { json } } } });
      });
      await page.goto(new URL(scenario.path, base).href, { waitUntil: "domcontentloaded" });
      const alert = page.getByText(scenario.failure, { exact: false }).first();
      await alert.waitFor({ state: "visible", timeout: 10000 });
      unavailable = false;
      await page.getByRole("button", { name: "Reintentar", exact: true }).click();
      await alert.waitFor({ state: "hidden", timeout: 10000 });
      await page.getByText(scenario.success, { exact: true }).first().waitFor({ state: "visible", timeout: 10000 });
      assert(requests >= 2, "Retry must call the failed procedure");
      assert.deepEqual(errors, []);
      console.log(`PASS ${scenario.role} ${scenario.path}: ${scenario.procedure} → error visible → recuperación`);
    } catch (err) {
      failed = true;
      console.error(`FAIL ${scenario.role} ${scenario.procedure}: ${err.message}`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
if (failed) process.exitCode = 1;
