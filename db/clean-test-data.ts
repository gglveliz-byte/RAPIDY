import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { sql } from "drizzle-orm";
import { assertDestructiveDbAllowed } from "./safety";

const connectionString = assertDestructiveDbAllowed("db/clean-test-data.ts");
const pool = new pg.Pool({ connectionString });
const db = drizzle(pool);

async function clean() {
  console.log("Limpiando datos de prueba (manteniendo admin y categorias)...");

  await db.execute(sql`DELETE FROM chat_media`);
  await db.execute(sql`DELETE FROM chat_messages`);
  await db.execute(sql`DELETE FROM wallet_debt_notices`);
  await db.execute(sql`DELETE FROM wallet_requests`);
  await db.execute(sql`DELETE FROM wallet_entries`);
  await db.execute(sql`DELETE FROM wallet_bank_accounts`);
  await db.execute(sql`DELETE FROM delivery_campaigns`);
  await db.execute(sql`DELETE FROM support_tickets`);
  await db.execute(sql`DELETE FROM admin_web_push_subscriptions`);
  await db.execute(sql`DELETE FROM partner_documents`);
  await db.execute(sql`DELETE FROM partner_applications`);
  await db.execute(sql`DELETE FROM otp_verifications`);
  await db.execute(sql`DELETE FROM legal_requests`);
  await db.execute(sql`DELETE FROM account_deletion_requests`);
  await db.execute(sql`DELETE FROM driver_earnings`);
  await db.execute(sql`DELETE FROM order_status_history`);
  await db.execute(sql`DELETE FROM order_commerce_status`);
  await db.execute(sql`DELETE FROM order_items`);
  await db.execute(sql`DELETE FROM orders`);
  await db.execute(sql`DELETE FROM products`);
  await db.execute(sql`DELETE FROM customers`);
  await db.execute(sql`DELETE FROM drivers`);
  await db.execute(sql`DELETE FROM commerces`);

  // Opcional: reiniciar secuencias
  await db.execute(sql`SELECT setval('commerces_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('products_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('drivers_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('customers_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('orders_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('order_items_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('driver_earnings_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('order_status_history_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('order_commerce_status_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('chat_messages_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('delivery_campaigns_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('support_tickets_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('otp_verifications_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('account_deletion_requests_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('legal_requests_id_seq', 1, false)`);

  console.log("¡Datos de prueba eliminados!");
}

clean()
  .then(async () => {
    await pool.end();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error(err);
    await pool.end().catch(() => {});
    process.exit(1);
  });
