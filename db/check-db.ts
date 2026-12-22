import "dotenv/config";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import { sql } from "drizzle-orm";
import { requireDatabaseUrl } from "./safety";

const pool = new pg.Pool({ connectionString: requireDatabaseUrl("db/check-db.ts") });
const db = drizzle(pool);

async function check() {
  console.log("\n═══════════════════════════════════════");
  console.log("  REVISION COMPLETA DE BD (sin PII)");
  console.log("═══════════════════════════════════════\n");

  async function count(table: string, label: string) {
    const r = await db.execute(sql`SELECT COUNT(*)::int AS count FROM ${sql.identifier(table)}`);
    console.log(`  ${label.padEnd(30)} ${r.rows[0].count} registros`);
  }
  await count("users", "Usuarios");
  await count("commerces", "Comercios");
  await count("drivers", "Repartidores");
  await count("customers", "Clientes");
  await count("products", "Productos");
  await count("orders", "Pedidos");
  await count("order_items", "Items de pedidos");
  await count("order_status_history", "Historial de estados");
  await count("order_commerce_status", "Estados por comercio");
  await count("driver_earnings", "Ganancias repartidores");
  await count("chat_messages", "Mensajes chat");
  await count("categories", "Categorias");
  await count("app_settings", "Configuracion");
  await count("partner_applications", "Solicitudes de socios");
  await count("support_tickets", "Tickets de soporte");
  await count("delivery_campaigns", "Campanas");
  await count("wallet_entries", "Movimientos billetera");
  await count("wallet_requests", "Solicitudes billetera");
  await count("legal_requests", "Solicitudes legales");
  await count("account_deletion_requests", "Solicitudes de baja");

  console.log("\n── USUARIOS ──");
  const users = await db.execute(sql`SELECT id, role FROM users ORDER BY id`);
  for (const u of users.rows) console.log(`  #${u.id} [${u.role}]`);

  console.log("\n── COMERCIOS ──");
  const comms = await db.execute(sql`SELECT id, status, commission_rate FROM commerces ORDER BY id`);
  for (const c of comms.rows) {
    console.log(`  #${c.id} | estado: ${c.status} | comision: ${c.commission_rate}%`);
  }

  console.log("\n── REPARTIDORES ──");
  const drivers = await db.execute(
    sql`SELECT d.id, d.status, d.commission_rate,
               COALESCE((SELECT SUM(e.amount) FROM driver_earnings e WHERE e.driver_id = d.id), 0) AS total_ganado
          FROM drivers d ORDER BY d.id`,
  );
  for (const d of drivers.rows) {
    console.log(
      `  #${d.id} | estado: ${d.status} | comision: ${d.commission_rate}% | total ganado: $${d.total_ganado}`,
    );
  }

  console.log("\n── PRODUCTOS ──");
  const prods = await db.execute(sql`SELECT id, name, price, commerce_id, unit_type FROM products ORDER BY commerce_id, id`);
  for (const p of prods.rows) {
    console.log(`  #${p.id} ${p.name} | $${p.price} | comercio #${p.commerce_id} | ${p.unit_type}`);
  }

  console.log("\n── CLIENTES ──");
  const custs = await db.execute(sql`SELECT id FROM customers ORDER BY id`);
  console.log(`  IDs: ${custs.rows.map((c) => `#${c.id}`).join(", ") || "(ninguno)"}`);

  console.log("\n── PEDIDOS ──");
  const orders = await db.execute(
    sql`SELECT id, status, total, delivery_fee, commission, payment_method, customer_id, driver_id, created_at FROM orders ORDER BY id`,
  );
  for (const o of orders.rows) {
    console.log(
      `  #${o.id} | ${o.status} | total: $${o.total} | envio: $${o.delivery_fee} | comision: $${o.commission} | pago: ${o.payment_method}`,
    );
    console.log(`         cliente #${o.customer_id} | driver #${o.driver_id} | ${o.created_at}`);
  }

  if (orders.rows.length > 0) {
    console.log("\n── ITEMS DE PEDIDOS ──");
    const items = await db.execute(
      sql`SELECT oi.order_id, oi.commerce_id, oi.product_id, oi.quantity, oi.total, p.name AS product_name, c.name AS commerce_name FROM order_items oi LEFT JOIN products p ON p.id = oi.product_id LEFT JOIN commerces c ON c.id = oi.commerce_id ORDER BY oi.order_id`,
    );
    for (const i of items.rows) {
      console.log(
        `  Pedido #${i.order_id} | ${i.commerce_name} | ${i.product_name} x${i.quantity} | $${i.total}`,
      );
    }
  }

  console.log("\n── GANANCIAS REPARTIDORES ──");
  const earnings = await db.execute(
    sql`SELECT driver_id, order_id, amount, type FROM driver_earnings ORDER BY driver_id`,
  );
  for (const e of earnings.rows) {
    console.log(`  driver #${e.driver_id} | pedido #${e.order_id} | $${e.amount} (${e.type})`);
  }

  console.log("\n── APP SETTINGS ──");
  const settings = await db.execute(sql`SELECT key FROM app_settings ORDER BY key`);
  for (const s of settings.rows) console.log(`  ${s.key} = <oculto>`);
}

check()
  .then(async () => {
    console.log("\n═══════════════════════════════════════\n");
    await pool.end();
    process.exit(0);
  })
  .catch(async (err) => {
    console.error(err);
    await pool.end().catch(() => {});
    process.exit(1);
  });
