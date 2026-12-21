import "dotenv/config";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright-core";
import { setCustomerCookies } from "../server/customer-auth";

const BASE = (process.env.E2E_BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
const baseUrl = new URL(BASE);
assert(
  baseUrl.protocol === "http:" || baseUrl.protocol === "https:",
  "E2E_BASE_URL debe usar http:// o https://",
);

const rawCustomerId = process.argv[2] ?? process.env.E2E_CUSTOMER_ID;
assert(
  rawCustomerId,
  "Define E2E_CUSTOMER_ID o pasa el ID del cliente como argumento: npx tsx scripts/redirect-smoke.ts <customerId>",
);
const customerId = Number(rawCustomerId);
assert(
  Number.isInteger(customerId) && customerId > 0,
  "El ID del cliente debe ser un entero positivo.",
);

function resolveChrome(): string {
  const candidates = [
    process.env.CHROME_PATH,
    `${process.env.LOCALAPPDATA}\\ms-playwright\\chromium-1248\\chrome-win64\\chrome.exe`,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean) as string[];

  const root = process.env.LOCALAPPDATA
    ? path.join(process.env.LOCALAPPDATA, "ms-playwright")
    : null;
  if (root && fs.existsSync(root)) {
    const dirs = fs
      .readdirSync(root)
      .filter((name) => /^chromium-\d+$/.test(name))
      .sort()
      .reverse();
    for (const dir of dirs) {
      candidates.push(path.join(root, dir, "chrome-win64", "chrome.exe"));
    }
  }
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error(
      "No encontré Chrome/Chromium. Define CHROME_PATH o instala un navegador compatible.",
    );
  }
  return found;
}

async function main() {
  const reqHeaders = new Headers({
    host: baseUrl.host,
    ...(baseUrl.protocol === "https:" ? { "x-forwarded-proto": "https" } : {}),
  });
  const resHeaders = new Headers();
  const customer = await setCustomerCookies(resHeaders, reqHeaders, customerId);
  assert(customer, `No se encontró un cliente activo con id=${customerId}.`);
  const cookiePairs = resHeaders
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .filter((pair) => !pair.endsWith("="))
    .map((pair) => {
      const index = pair.indexOf("=");
      return { name: pair.slice(0, index), value: pair.slice(index + 1) };
    });
  assert(cookiePairs.length > 0, "No se generaron cookies de sesión de cliente.");

  const browser = await chromium.launch({
    executablePath: resolveChrome(),
    headless: true,
  });
  try {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    await context.addCookies(
      cookiePairs.map(({ name, value }) => ({
        name,
        value,
        url: baseUrl.origin,
        httpOnly: true,
        sameSite: "Lax" as const,
      })),
    );
    const page = await context.newPage();
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));

    await page.goto(`${baseUrl.origin}/home`, { waitUntil: "domcontentloaded" });
    await page.getByText("Todos los Comercios").first().waitFor({ timeout: 15000 });
    console.log("HOME OK");

    // Simula el tap del logo de marca dentro de Home.
    const emblem = page.locator('img[alt="Rapidy Emblem"]').last();
    assert((await emblem.count()) > 0, "No se encontró el logo Rapidy Emblem en /home.");
    await emblem.click({ force: true });
    await page.waitForTimeout(600);
    const logoPath = new URL(page.url()).pathname;
    console.log("LOGO URL:", logoPath);
    assert.equal(logoPath, "/home", "El logo no debe sacar al cliente de /home.");
    const stillHome = await page.getByText("Todos los Comercios").first().isVisible();
    console.log("SESSION STILL HOME:", stillHome);
    assert(stillHome, "La sesión de cliente se perdió al pulsar el logo.");

    // Landing pública con sesión activa.
    await page.goto(`${baseUrl.origin}/`, { waitUntil: "domcontentloaded" });
    await page.waitForURL("**/home", { timeout: 10000 });
    const landingPath = new URL(page.url()).pathname;
    console.log("LANDING REDIRECT:", landingPath);
    assert.equal(landingPath, "/home", "La landing no redirigió a /home con sesión activa.");

    // Login con sesión activa.
    await page.goto(`${baseUrl.origin}/customer-login`, { waitUntil: "domcontentloaded" });
    await page.waitForURL("**/home", { timeout: 10000 });
    await page.getByText("Todos los Comercios").first().waitFor({ timeout: 10000 });
    const loginPath = new URL(page.url()).pathname;
    console.log("LOGIN REDIRECT:", loginPath);
    const survived = await page.getByText("Todos los Comercios").first().isVisible();
    console.log("SESSION SURVIVED:", survived);
    console.log("PAGE ERRORS:", errors.length);
    assert.equal(loginPath, "/home", "El login no redirigió a /home con sesión activa.");
    assert(survived, "La sesión no sobrevivió al redirect del login.");
    assert.deepEqual(errors, [], `Errores de página: ${errors.join(" | ")}`);
    console.log(`PASS redirect-smoke (customerId=${customerId})`);
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
