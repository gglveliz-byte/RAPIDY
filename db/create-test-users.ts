import "dotenv/config";
import { getDb } from "../server/queries/connection";
import { users, commerces, drivers } from "./schema";
import { eq } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { assertDestructiveDbAllowed } from "./safety";

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`db/create-test-users.ts: falta ${name} en el entorno.`);
  }
  return value;
}

async function main() {
  assertDestructiveDbAllowed("db/create-test-users.ts", { requireConfirmation: false });

  const adminEmail = requiredEnv("ADMIN_EMAIL").toLowerCase();
  const adminPassword = requiredEnv("ADMIN_PASSWORD");
  if (adminPassword.length < 12) {
    throw new Error("db/create-test-users.ts: ADMIN_PASSWORD debe tener al menos 12 caracteres.");
  }
  const merchantEmail = requiredEnv("E2E_MERCHANT_EMAIL").toLowerCase();
  const merchantPassword = requiredEnv("E2E_MERCHANT_PASSWORD");
  const driverPhone = requiredEnv("E2E_DRIVER_PHONE");
  const driverPassword = requiredEnv("E2E_DRIVER_PASSWORD");

  const db = getDb();

  console.log("═════════════════════════════════════════════════");
  console.log("  CREANDO CREDENCIALES DE PRUEBA EN LA BD");
  console.log("═════════════════════════════════════════════════\n");

  // 1. ADMIN
  const adminHash = await bcrypt.hash(adminPassword, 10);
  const existingAdmin = await db.select().from(users).where(eq(users.email, adminEmail));
  if (existingAdmin.length === 0) {
    const [createdAdmin] = await db
      .insert(users)
      .values({
        unionId: "admin-local",
        name: "Administrador",
        email: adminEmail,
        passwordHash: adminHash,
        role: "admin",
      })
      .returning({ id: users.id });
    console.log(`Admin creado (id=${createdAdmin.id}).`);
  } else if (process.env.RAPIDY_RESET_TEST_ADMIN === "1") {
    await db
      .update(users)
      .set({
        passwordHash: adminHash,
        role: "admin",
        sessionVersion: existingAdmin[0].sessionVersion + 1,
      })
      .where(eq(users.id, existingAdmin[0].id));
    console.log(`Admin existente actualizado (id=${existingAdmin[0].id}); sesiones previas revocadas.`);
  } else {
    console.log(
      `Admin existente conservado (id=${existingAdmin[0].id}). Define RAPIDY_RESET_TEST_ADMIN=1 para actualizar su contraseña.`,
    );
  }

  // 2. NEGOCIO / COMERCIO (Merchant)
  const merchantHash = await bcrypt.hash(merchantPassword, 10);
  const existingMerchant = await db.select().from(users).where(eq(users.email, merchantEmail));
  let merchantUserId: number;
  if (existingMerchant.length === 0) {
    const [newMerchant] = await db
      .insert(users)
      .values({
        unionId: "merchant-test-1",
        name: "Encargado La Esquina",
        email: merchantEmail,
        passwordHash: merchantHash,
        role: "merchant",
      })
      .returning({ id: users.id });
    merchantUserId = newMerchant.id;
    console.log(`Usuario Comercio creado (id=${merchantUserId}).`);
  } else {
    merchantUserId = existingMerchant[0].id;
    await db
      .update(users)
      .set({ passwordHash: merchantHash, role: "merchant" })
      .where(eq(users.id, merchantUserId));
    console.log(`Usuario Comercio actualizado (id=${merchantUserId}).`);
  }

  // Vincular este usuario al primer comercio ("La Esquina del Sabor")
  const comms = await db.select().from(commerces).limit(1);
  if (comms.length > 0) {
    await db.update(commerces).set({ merchantUserId }).where(eq(commerces.id, comms[0].id));
    console.log(`Comercio #${comms[0].id} vinculado al usuario comercio #${merchantUserId}.`);
  }

  // 3. REPARTIDOR / MOTOCICLETA (Driver)
  const driverHash = await bcrypt.hash(driverPassword, 10);
  const existingDriver = await db.select().from(drivers).where(eq(drivers.phone, driverPhone));
  if (existingDriver.length === 0) {
    const [createdDriver] = await db
      .insert(drivers)
      .values({
        name: "Juan Motociclista",
        phone: driverPhone,
        passwordHash: driverHash,
        vehicle: "Motocicleta Honda GLH 150",
        licensePlate: "PCQ-1234",
        status: "online",
        currentLat: "-0.1807",
        currentLng: "-78.4678",
        rating: "4.9",
        commissionRate: "75.00",
      })
      .returning({ id: drivers.id });
    console.log(`Repartidor creado (id=${createdDriver.id}).`);
  } else {
    await db
      .update(drivers)
      .set({
        passwordHash: driverHash,
        status: "online",
        vehicle: "Motocicleta Honda GLH 150",
        currentLat: "-0.1807",
        currentLng: "-78.4678",
      })
      .where(eq(drivers.id, existingDriver[0].id));
    console.log(`Repartidor actualizado (id=${existingDriver[0].id}).`);
  }

  console.log("\n═════════════════════════════════════════════════");
  console.log("  CREDENCIALES DE PRUEBA LISTAS (valores no impresos)");
  console.log("═════════════════════════════════════════════════");

  process.exit(0);
}

main().catch(err => {
  console.error("db/create-test-users.ts falló:", err instanceof Error ? err.message : err);
  process.exit(1);
});
