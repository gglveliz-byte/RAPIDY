import "dotenv/config";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

// Compatible migration runner for PostgreSQL < 18.
// Drizzle's migrator wraps EVERY pending migration in a single transaction;
// migration 0008 adds enum values and uses them in the same file, which fails
// with PostgreSQL error 55P04 on PG 16/17. This runner keeps the exact same
// drizzle.__drizzle_migrations history format (sha256 + journal timestamp) but
// commits ALTER TYPE ... ADD VALUE statements before the transactional DDL.

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const migrationsDir = path.join(repoRoot, "db", "migrations");
const journalPath = path.join(migrationsDir, "meta", "_journal.json");
const ENUM_ADD = /^ALTER\s+TYPE\s+.+\s+ADD\s+VALUE\s+/i;

function fail(message) {
  console.error(`[db-migrate] ${message}`);
  process.exitCode = 1;
}

async function loadPlan() {
  const journal = JSON.parse(await readFile(journalPath, "utf8"));
  if (!Array.isArray(journal.entries)) throw new Error("Journal de migraciones inválido");
  return Promise.all(
    journal.entries.map(async (entry, index) => {
      if (entry.idx !== index || !/^\d{4}_[a-z0-9_]+$/.test(entry.tag) || !Number.isSafeInteger(entry.when)) {
        throw new Error(`Entrada de journal inválida en posición ${index}`);
      }
      const sql = await readFile(path.join(migrationsDir, `${entry.tag}.sql`), "utf8");
      const hash = createHash("sha256").update(sql).digest("hex");
      const statements = sql
        .split("--> statement-breakpoint")
        .map((statement) => statement.trim())
        .filter(Boolean);
      return { tag: entry.tag, when: entry.when, hash, statements };
    }),
  );
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error("DATABASE_URL es obligatorio para db:migrate");

  const plan = await loadPlan();
  const client = new pg.Client({ connectionString, connectionTimeoutMillis: 10_000 });
  await client.connect();
  try {
    await client.query("SET search_path TO public");
    await client.query("SELECT pg_advisory_lock(624793118, 1)");
    await client.query("CREATE SCHEMA IF NOT EXISTS drizzle");
    await client.query(`CREATE TABLE IF NOT EXISTS drizzle.__drizzle_migrations (
      id SERIAL PRIMARY KEY,
      hash text NOT NULL,
      created_at bigint
    )`);

    const applied = (await client.query(
      "SELECT hash, created_at FROM drizzle.__drizzle_migrations ORDER BY created_at",
    )).rows;
    if (applied.length > plan.length) {
      throw new Error("El historial de migraciones tiene más entradas que el journal");
    }
    applied.forEach((row, index) => {
      if (row.hash !== plan[index].hash || Number(row.created_at) !== plan[index].when) {
        throw new Error(`Historial de migraciones no coincide en ${plan[index].tag}`);
      }
    });

    const pending = plan.slice(applied.length);
    for (const migration of pending) {
      const enumStatements = migration.statements.filter((statement) => ENUM_ADD.test(statement));
      const transactional = migration.statements.filter((statement) => !ENUM_ADD.test(statement));

      // ALTER TYPE ... ADD VALUE cannot be used later in the same transaction
      // before PostgreSQL 18; apply those statements autocommitted and
      // idempotently so a retry after a partial failure can continue.
      for (const statement of enumStatements) {
        const idempotent = statement.replace(
          /^ALTER\s+TYPE\s+(.+?)\s+ADD\s+VALUE\s+(?!IF\s+NOT\s+EXISTS)/i,
          "ALTER TYPE $1 ADD VALUE IF NOT EXISTS ",
        );
        await client.query(idempotent);
      }

      await client.query("BEGIN");
      try {
        for (const statement of transactional) {
          await client.query(statement);
        }
        await client.query(
          "INSERT INTO drizzle.__drizzle_migrations (hash, created_at) VALUES ($1, $2)",
          [migration.hash, migration.when],
        );
        await client.query("COMMIT");
      } catch (error) {
        await client.query("ROLLBACK").catch(() => {});
        throw new Error(`Fallo aplicando ${migration.tag}: ${error.message}`);
      }
      console.log(`[db-migrate] aplicada ${migration.tag}`);
    }
    console.log(`[db-migrate] listo; migraciones aplicadas: ${pending.length}; total: ${plan.length}`);
  } finally {
    await client.query("SELECT pg_advisory_unlock(624793118, 1)").catch(() => {});
    await client.end().catch(() => {});
  }
}

main().catch((error) => {
  fail(error instanceof Error ? error.message : String(error));
});
