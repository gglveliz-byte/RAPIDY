#!/usr/bin/env node
// Run against a disposable, production-mode instance bound to loopback.
// No external providers, new orders, real credentials or money.
import assert from "node:assert/strict";

const url = new URL(process.env.PILOT_BASE_URL ?? "http://127.0.0.1:4219");
assert(["127.0.0.1", "[::1]"].includes(url.hostname), "El piloto se limita a loopback");
assert.equal(url.protocol, "http:");
assert.equal(url.pathname, "/");
assert.equal(url.username + url.password + url.search + url.hash, "");
const host = url.origin;
const email = process.env.PILOT_ADMIN_EMAIL;
const password = process.env.PILOT_ADMIN_PASSWORD;
assert(email?.endsWith("@rapidy.invalid") && password, "Usa credenciales ficticias del dominio rapidy.invalid");
const opts = { redirect: "error", signal: AbortSignal.timeout(8000) };
const health = await fetch(host + "/api/health", opts);
assert.equal(health.status, 200);
assert.equal((await health.json()).status, "ok");

for (const path of ["/", "/login", "/admin/settings"]) {
  const response = await fetch(host + path, opts);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /<html/i);
}

const listUrl = host + "/api/trpc/wallet.adminList?input=" +
  encodeURIComponent(JSON.stringify({ json: {} }));
const unauthenticated = await fetch(listUrl, opts);
assert.equal(unauthenticated.status, 401);
const login = await fetch(host + "/api/trpc/login.login", {
  ...opts,
  method: "POST",
  headers: { "content-type": "application/json", origin: host },
  body: JSON.stringify({ json: { email, password } }),
});
assert.equal(login.status, 200);
const user = (await login.json()).result?.data?.json;
assert(user?.success && user.role === "admin", "No se autenticó el admin ficticio");
const cookie = login.headers.getSetCookie().map((value) => value.split(";")[0]).join("; ");
assert(cookie.length > 0, "No se emitió sesión");
const authenticated = await fetch(listUrl, { ...opts, headers: { cookie } });
assert.equal(authenticated.status, 200);
assert.deepEqual((await authenticated.json()).result?.data?.json, {
  enabled: false,
  requests: [],
});
console.log("PASS: inicio y salud, sesión admin ficticia, acceso anónimo bloqueado y billetera apagada.");
