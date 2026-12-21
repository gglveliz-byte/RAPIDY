import "dotenv/config";
import assert from "node:assert/strict";

const base = (process.env.E2E_BASE_URL || "http://localhost:3000").replace(/\/+$/, "");
const origin = new URL(base).origin;
const email = process.env.ADMIN_EMAIL;
const password = process.env.ADMIN_PASSWORD;
assert(email && password, "Faltan ADMIN_EMAIL / ADMIN_PASSWORD en el entorno.");
const signal = AbortSignal.timeout(20_000);

const login = await fetch(`${base}/api/trpc/login.login`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Origin: origin },
  body: JSON.stringify({ json: { email, password } }),
  signal,
});
const loginJson = await login.json();
const cookies = login.headers.getSetCookie?.() ?? [];
console.log("SET-COOKIE COUNT:", cookies.length);
const cookieMap = new Map();
for (const setCookie of cookies) {
  const pair = setCookie.split(";")[0];
  const separator = pair.indexOf("=");
  const name = pair.slice(0, separator).trim();
  const value = pair.slice(separator + 1).trim();
  if (value) cookieMap.set(name, value);
  else cookieMap.delete(name);
}
console.log("ACTIVE COOKIES:", [...cookieMap.keys()]);
const cookieHeader = [...cookieMap.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
const loginData = loginJson?.result?.data?.json;
const role = loginData?.role;
console.log("ADMIN LOGIN:", login.status, role);
assert.equal(login.status, 200, "Login admin falló");
assert.equal(role, "admin", "El usuario autenticado no es admin");
assert(cookieHeader.length > 0, "Login admin no emitió cookies");

const query = encodeURIComponent(JSON.stringify({ json: {} }));
const driverList = await fetch(`${base}/api/trpc/driver.list?input=${query}`, {
  headers: { cookie: cookieHeader },
  signal,
});
console.log("ADMIN driver.list:", driverList.status);
assert.equal(driverList.status, 200, "driver.list autenticado falló");

const anonDriverList = await fetch(`${base}/api/trpc/driver.list?input=${query}`, { signal });
console.log("ANON driver.list:", anonDriverList.status);
assert.equal(anonDriverList.status, 401, "driver.list anónimo debería devolver 401");