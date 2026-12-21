import { readFile } from "node:fs/promises";
import pg from "pg";

let client;
try {
  if (!process.env.DATABASE_URL) throw new Error("RAPIDY_DATABASE_URL_MISSING");
  client = new pg.Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10000 });
  await client.connect();
  await client.query("BEGIN");
  await client.query("SET LOCAL lock_timeout = '8s'");
  await client.query("SET LOCAL statement_timeout = '30s'");
  await client.query("SELECT pg_advisory_xact_lock(624793118,0)");
  const { rows: [tables] } = await client.query(`select to_regclass('public.partner_applications') is not null as applications,
    to_regclass('public.partner_documents') is not null as documents`);
  for (const [needed, file] of [[!tables.applications, "0012_partner_applications.sql"], [!tables.documents, "0013_partner_document_review.sql"]]) {
    if (!needed) continue;
    const migration = await readFile(new URL("../db/migrations/" + file, import.meta.url), "utf8");
    for (const statement of migration.split("--> statement-breakpoint")) if (statement.trim()) await client.query(statement);
  }
  const { rows: [columns] } = await client.query(`SELECT count(*)::int AS count FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'partner_applications'
      AND column_name IN ('id','kind','state','identity_digest','network_digest','name','phone','email','zone','business_name',
         'category_id','address','latitude','longitude','license_type','vehicle','plate','password_hash','reviewed_by','reviewed_at','created_at')`);
  if (columns.count !== 21) throw new Error("PARTNER_SCHEMA_INCOMPATIBLE");
  await client.query("COMMIT");
  console.info("[partner-schema] listo");
} catch (error) {
  if (client) await client.query("ROLLBACK").catch(() => {});
  const code = /^RAPIDY_[A-Z_]+$/.test(error?.message ?? "") ? error.message :
    (/^[A-Z0-9_]+$/.test(error?.code ?? "") ? error.code : "PARTNER_SCHEMA_UNAVAILABLE");
  console.error("[partner-schema] no se arrancó RAPIDY:", code);
  process.exitCode = 1;
} finally {
  if (client) await client.end().catch(() => {});
}
