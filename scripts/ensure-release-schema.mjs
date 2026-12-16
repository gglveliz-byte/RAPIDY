import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import pg from "pg";

// Run only this release's additive SQL before binding a port. Leave old
// bootstrap SQL and data untouched, including legacy databases without a journal.
const firstRelease = 14;
const migrations = new URL("../db/migrations/", import.meta.url);
const canonicalLog = "drizzle.__drizzle_migrations";
const releaseLog = "public.rapidy_release_migrations";
let client;

function check(ok, code) {
  if (!ok) throw new Error(code);
}

try {
  const url = process.env.DATABASE_URL;
  check(url, "RAPIDY_DATABASE_URL_MISSING");
  const { entries } = JSON.parse(await readFile(new URL("meta/_journal.json", migrations), "utf8"));
  const plan = await Promise.all(entries.map(async ({ idx, tag, when }, index) => {
    check(idx === index && /^\d{4}_[a-z0-9_]+$/.test(tag) && Number.isSafeInteger(when) &&
      (index === 0 || when > entries[index - 1].when), "RAPIDY_INVALID_JOURNAL");
    const sql = await readFile(new URL(tag + ".sql", migrations));
    return { when, hash: createHash("sha256").update(sql).digest("hex"), sql: sql.toString("utf8") };
  }));
  check(plan.length >= firstRelease + 1, "RAPIDY_RELEASE_SQL_MISSING");

  client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 10000 });
  await client.connect();
  await client.query("BEGIN");
  await client.query("SET LOCAL search_path TO public");
  await client.query("SET LOCAL lock_timeout = '8s'");
  await client.query("SET LOCAL statement_timeout = '30s'");
  await client.query("SELECT pg_advisory_xact_lock(624793118,0)");
  const { rows: [logs] } = await client.query(`SELECT
    to_regclass('${canonicalLog}') IS NOT NULL AS canonical,
    to_regclass('${releaseLog}') IS NOT NULL AS release`);
  const readLog = async (table) => (await client.query(
    `SELECT hash, created_at FROM ${table} ORDER BY created_at`
  )).rows;
  const isPrefix = (rows, expected) => rows.length <= expected.length &&
    rows.every((row, i) => row.hash === expected[i].hash && Number(row.created_at) === expected[i].when);
  const assertPrefix = (rows, expected) => check(isPrefix(rows, expected),
    "RAPIDY_MIGRATION_HISTORY_MISMATCH");
  const canonical = logs.canonical ? await readLog(canonicalLog) : [];
  const useCanonical = canonical.length >= firstRelease && isPrefix(canonical, plan);
  const recordsRelease = canonical.some(row => Number(row.created_at) >= plan[firstRelease].when ||
    plan.slice(firstRelease).some(migration => migration.hash === row.hash));
  // Don't bypass disagreement on this release, even in a legacy database.
  check(!recordsRelease || (useCanonical && !logs.release), "RAPIDY_MIGRATION_HISTORY_MISMATCH");

  let target = canonicalLog;
  let pending = plan.slice(canonical.length);
  if (logs.release || !useCanonical) {
    target = releaseLog;
    // The existing Docker deploy brought some older tables up to date by
    // schema checks. Older hashes can differ; do not rewrite or replay them.
    // Resolve the required baseline, and let the original SQL strictly check
    // existing object collisions, reference types and constraints.
    await client.query(`SELECT orders.id, chat_messages.id, customers.id, drivers.id,
      users.id, commerces.id, partner_applications.id, partner_documents.application_id
      FROM orders, chat_messages, customers, drivers, users, commerces,
      partner_applications, partner_documents LIMIT 0`);
    await client.query(`CREATE TABLE IF NOT EXISTS ${releaseLog} (
      created_at bigint PRIMARY KEY, hash text NOT NULL
    )`);
    const legacy = await readLog(releaseLog);
    const release = plan.slice(firstRelease);
    assertPrefix(legacy, release);
    pending = release.slice(legacy.length);
  }
  for (const migration of pending) {
    for (const statement of migration.sql.split("--> statement-breakpoint")) {
      if (statement.trim()) await client.query(statement);
    }
    await client.query(`INSERT INTO ${target} (hash, created_at) VALUES ($1, $2)`,
      [migration.hash, migration.when]);
  }

  // Resolves actual relations and columns, including on a no-op rerun.
  await client.query(`SELECT support_tickets.id, admin_web_push_subscriptions.endpoint,
    chat_media.message_id, orders.delivery_lat, orders.delivery_lng, delivery_campaigns.id,
    wallet_bank_accounts.driver_id, wallet_entries.source_key, wallet_requests.id,
    wallet_debt_notices.provider_status_at
    FROM support_tickets, admin_web_push_subscriptions, chat_media, orders, delivery_campaigns,
    wallet_bank_accounts, wallet_entries, wallet_requests, wallet_debt_notices LIMIT 0`);
  await client.query("COMMIT");
  console.info("[release-schema] listo; migraciones aplicadas:", pending.length);
} catch (error) {
  if (client) await client.query("ROLLBACK").catch(() => {});
  const label = /^RAPIDY_[A-Z_]+$/.test(error?.message ?? "") ? error.message :
    (/^[A-Z0-9_]+$/.test(error?.code ?? "") ? error.code : "RAPIDY_SCHEMA_UNAVAILABLE");
  console.error("[release-schema] RAPIDY no se inició:", label);
  process.exitCode = 1;
} finally {
  if (client) await client.end().catch(() => {});
}
