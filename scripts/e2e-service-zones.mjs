import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const origin = new URL(process.env.E2E_BASE_URL || "http://127.0.0.1:4187");
assert.equal(origin.hostname, "127.0.0.1");
assert(process.env.CHROME_PATH);
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH, args: ["--no-sandbox"] });
try {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, serviceWorkers: "block" });
  let zones = [];
  await ctx.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin.origin) return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    const name = url.pathname.split("/api/trpc/")[1];
    const user = { id: 2, name: "QA", role: "admin" };
    const fixture = {
      "login.checkAuth": { authenticated: true, user, role: "admin" },
      "admin.serviceZones": zones,
      "admin.webPushConfig": { publicKey: null },
    };
    if (name === "admin.saveServiceZone") {
      const { zone } = route.request().postDataJSON().json;
      assert(zone.southWest.lat < zone.northEast.lat && zone.southWest.lng < zone.northEast.lng);
      assert.equal(zone.opensAt, "07:00");
      assert.equal(zone.closesAt, "17:00");
      assert.equal(zone.enabled, true);
      assert.equal(zone.weatherUntil, "2099-12-16T18:00:00.000Z");
      assert.equal(zone.weatherReason, "Lluvia fuerte");
      zones = [{ ...zone, id: "9abef071-0f5f-4e2f-a598-bdc7af04cbe0" }];
      fixture[name] = { id: zones[0].id };
    }
    return route.fulfill({ json: { result: { data: { json: fixture[name] ?? [] } } } });
  });
  const page = await ctx.newPage();
  await page.goto(new URL("/admin/service-zones", origin).href);
  await page.getByRole("button", { name: "Nuevo sector" }).click();
  await page.getByLabel("Nombre del sector").fill("Sector de prueba");
  const map = page.locator(".leaflet-container");
  await map.click({ position: { x: 90, y: 76 } });
  await map.click({ position: { x: 151, y: 148 } });
  await page.getByLabel("Cierre temporal hasta").fill("2099-12-16T13:00");
  await page.getByLabel("Motivo del cierre").fill("Lluvia fuerte");
  await page.getByLabel("Aplicar restricciones").check();
  await page.getByRole("button", { name: "Guardar sector" }).click();
  await page.getByRole("button", { name: /Sector de prueba.*Cierre temporal/ }).waitFor();
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  console.log("PASS Admin móvil: dos esquinas, horario, cierre por clima y relectura de sector.");
} finally { await browser.close(); }
