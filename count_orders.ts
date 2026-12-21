import { closeDb, getDb } from "./server/queries/connection";
import { orders } from "./db/schema";
import "dotenv/config";
import { desc, sql } from "drizzle-orm";

async function run() {
  const db = getDb();

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(orders);
  console.log(`Total orders in DB: ${count}`);

  if (count > 0) {
    const sample = await db
      .select({ id: orders.id })
      .from(orders)
      .orderBy(desc(orders.id))
      .limit(5);
    console.log("Sample order IDs:", sample.map((order) => order.id));
  } else {
    const res = await db.execute(sql`SELECT count(*)::int AS count FROM orders`);
    console.log("Raw count from table:", res.rows[0]);
  }
}

run()
  .then(async () => {
    await closeDb();
    process.exit(0);
  })
  .catch(async (error) => {
    console.error(error);
    await closeDb().catch(() => {});
    process.exit(1);
  });
