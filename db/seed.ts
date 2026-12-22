/**
 * @archivo db/seed.ts
 * @modulo 00-database (Semillero de Datos Oficial Rapidy)
 * @proposito
 *   Poblar la base de datos Neon PostgreSQL con datos iniciales coherentes:
 *   categorías, comercios, catálogo de productos con precios realistas en Dólares ($ USD),
 *   configuración de la plataforma, usuarios administradores, clientes de prueba
 *   y pedidos demostrativos para alimentar el historial y el banner de productos más pedidos.
 *
 * @resumen_contenido
 *   - Limpieza y reinicio de secuencias auto-incrementales.
 *   - Inserción de categorías y 5 comercios representativos.
 *   - Inserción de 20 productos con precios realistas en USD ($1.00 - $14.00).
 *   - Configuración global de la app con delivery_fee ($2.50) y min_order ($5.00).
 *   - Creación de usuario administrador y perfiles de cliente (Lautaro Ezequiel).
 *   - Creación de órdenes de prueba en USD para alimentar estadísticas y tops.
 *
 * @dependencias_internas
 *   - `getDb` (@/server/queries/connection)
 *   - `schema` (@/db/schema)
 *
 * @dependencias_externas
 *   - `dotenv/config`
 *   - `drizzle-orm` (`sql`)
 *   - `bcryptjs`
 *
 * @tablas_bd_o_redis
 *   - PostgreSQL (Neon): categories, commerces, products, app_settings, users, customers, orders, order_items
 */

import "dotenv/config";
import { getDb } from "../server/queries/connection";
import {
  categories,
  commerces,
  products,
  appSettings,
  users,
  customers,
  orders,
  orderItems,
  orderStatusHistory,
} from "../db/schema";
import type { InsertCommerce, InsertProduct } from "../db/schema";
import { sql } from "drizzle-orm";
import bcrypt from "bcryptjs";
import { assertDestructiveDbAllowed } from "./safety";
import {
  COMPANY_LEGAL_NAME,
  COMPANY_RUC,
  LEGAL_CONTACT_PHONE_DISPLAY,
} from "../contracts/privacy-contacts";

async function seed() {
  assertDestructiveDbAllowed("db/seed.ts");
  const db = getDb();

  console.log("Limpiando tablas existentes...");
  await db.execute(sql`DELETE FROM chat_media`);
  await db.execute(sql`DELETE FROM chat_messages`);
  await db.execute(sql`DELETE FROM order_status_history`);
  await db.execute(sql`DELETE FROM order_commerce_status`);
  await db.execute(sql`DELETE FROM driver_earnings`);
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
  await db.execute(sql`DELETE FROM order_items`);
  await db.execute(sql`DELETE FROM orders`);
  await db.execute(sql`DELETE FROM products`);
  await db.execute(sql`DELETE FROM commerces`);
  await db.execute(sql`DELETE FROM categories`);
  await db.execute(sql`DELETE FROM customers`);
  await db.execute(sql`DELETE FROM drivers`);
  await db.execute(sql`DELETE FROM users`);
  await db.execute(sql`DELETE FROM app_settings`);

  // Reiniciar secuencias de ID
  await db.execute(sql`SELECT setval('categories_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('commerces_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('products_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('drivers_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('customers_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('orders_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('order_items_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('order_status_history_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('order_commerce_status_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('chat_messages_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('driver_earnings_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('users_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('app_settings_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('delivery_campaigns_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('support_tickets_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('otp_verifications_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('account_deletion_requests_id_seq', 1, false)`);
  await db.execute(sql`SELECT setval('legal_requests_id_seq', 1, false)`);

  console.log("Insertando categorías...");
  await db.insert(categories).values([
    { name: "Comidas", icon: "UtensilsCrossed", color: "#E65100", sortOrder: 1 },
    { name: "Panaderías", icon: "Croissant", color: "#F9A825", sortOrder: 2 },
    { name: "Supermercados", icon: "ShoppingCart", color: "#2E7D32", sortOrder: 3 },
    { name: "Farmacias", icon: "Pill", color: "#1565C0", sortOrder: 4 },
    { name: "Heladerías", icon: "IceCreamCone", color: "#AD1457", sortOrder: 5 },
    { name: "Bebidas", icon: "Coffee", color: "#6A1B9A", sortOrder: 6 },
    { name: "Mascotas", icon: "Dog", color: "#5D4037", sortOrder: 7 },
    { name: "Otros", icon: "MoreHorizontal", color: "#757575", sortOrder: 8 },
  ]);

  console.log("Insertando comercios con valores mínimos en USD...");
  const commercesData = await db.insert(commerces).values([
    {
      name: "La Esquina del Sabor",
      description: "Comida casera y abundante",
      logo: "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=200&h=200&fit=crop&auto=format",
      coverImage: "https://images.unsplash.com/photo-1555396273-367ea4eb4db5?w=800&h=400&fit=crop&auto=format",
      categoryId: 1,
      address: "Av. Amazonas y Naciones Unidas, Quito",
      phone: "+593 99 456 7890",
      email: "laesquina@email.com",
      minOrder: "5.00",
      deliveryTime: "35-45 min",
      rating: "4.5",
      status: "active" as const,
      isOpen: "open" as const,
      openHours: '{"mon-fri": "11:00-23:00", "sat-sun": "12:00-23:30"}',
      commissionRate: "12.00",
      lat: "-0.1807",
      lng: "-78.4678",
    },
    {
      name: "Panadería El Horno",
      description: "Pan fresco y facturas artesanales",
      logo: "https://images.unsplash.com/photo-1509440159596-0249088772ff?w=200&h=200&fit=crop&auto=format",
      coverImage: "https://images.unsplash.com/photo-1509440159596-0249088772ff?w=800&h=400&fit=crop&auto=format",
      categoryId: 2,
      address: "Av. de los Shyris y Portugal, Quito",
      phone: "+593 99 234 5678",
      email: "elhornopan@email.com",
      minOrder: "3.50",
      deliveryTime: "20-30 min",
      rating: "4.8",
      status: "active" as const,
      isOpen: "open" as const,
      openHours: '{"mon-sat": "07:00-20:00", "sun": "08:00-13:00"}',
      commissionRate: "10.00",
      lat: "-0.1785",
      lng: "-78.4812",
    },
    {
      name: "Supermercado Día a Día",
      description: "Todo lo que necesitas a un click",
      logo: "https://images.unsplash.com/photo-1542838132-92c53300491e?w=200&h=200&fit=crop&auto=format",
      coverImage: "https://images.unsplash.com/photo-1542838132-92c53300491e?w=800&h=400&fit=crop&auto=format",
      categoryId: 3,
      address: "Av. 6 de Diciembre y Eloy Alfaro, Quito",
      phone: "+593 98 345 6789",
      email: "diadia@super.com",
      minOrder: "6.00",
      deliveryTime: "40-50 min",
      rating: "4.2",
      status: "active" as const,
      isOpen: "open" as const,
      openHours: '{"mon-sun": "08:00-22:00"}',
      commissionRate: "8.00",
      lat: "-0.1852",
      lng: "-78.4790",
    },
    {
      name: "Farmacia Central",
      description: "Medicamentos y perfumería 24hs",
      logo: "https://images.unsplash.com/photo-1587395878062-8e3e5f8b8f4d?w=200&h=200&fit=crop&auto=format",
      coverImage: "https://images.unsplash.com/photo-1587395878062-8e3e5f8b8f4d?w=800&h=400&fit=crop&auto=format",
      categoryId: 4,
      address: "Av. 10 de Agosto y Colón, Quito",
      phone: "+593 97 456 1234",
      email: "central@farmacia.com",
      minOrder: "3.00",
      deliveryTime: "15-25 min",
      rating: "4.6",
      status: "active" as const,
      isOpen: "open" as const,
      openHours: '{"mon-sun": "00:00-23:59"}',
      commissionRate: "15.00",
      lat: "-0.1982",
      lng: "-78.4925",
    },
    {
      name: "Heladería Dulce Frío",
      description: "Helados artesanales y postres",
      logo: "https://images.unsplash.com/photo-1563805042-7684c019e1cb?w=200&h=200&fit=crop&auto=format",
      coverImage: "https://images.unsplash.com/photo-1563805042-7684c019e1cb?w=800&h=400&fit=crop&auto=format",
      categoryId: 5,
      address: "Av. González Suárez y Coruña, Quito",
      phone: "+593 96 567 8901",
      email: "dulcefrio@helados.com",
      minOrder: "4.00",
      deliveryTime: "25-35 min",
      rating: "4.9",
      status: "active" as const,
      isOpen: "open" as const,
      openHours: '{"mon-thu": "12:00-00:00", "fri-sat": "12:00-01:00", "sun": "14:00-23:00"}',
      commissionRate: "12.00",
      lat: "-0.2015",
      lng: "-78.4760",
    },
  ] as InsertCommerce[]).returning({ id: commerces.id });

  const commerceIds = commercesData.map(c => c.id);

  console.log("Insertando productos con precios realistas en Dólares ($ USD)...");
  const productsData: InsertProduct[] = [
    // La Esquina del Sabor (Comidas)
    { commerceId: commerceIds[0], name: "Milanesa con papas fritas", description: "Milanesa de carne o pollo con papas fritas caseras", price: "7.50", image: "https://upload.wikimedia.org/wikipedia/commons/9/96/Milanesa_napolitana_con_papas_fritas_rodajas_de_tomate_y_or%C3%A9gano.jpg", category: "Principales", unitType: "unit", isFeatured: "yes" as const, isAvailable: "yes" as const, preparationTime: 25 },
    { commerceId: commerceIds[0], name: "Hamburguesa completa", description: "Hamburguesa con lechuga, tomate, queso, huevo y papas", price: "6.50", image: "https://images.unsplash.com/photo-1666304927476-065fd6a18b21?w=600&h=400&fit=crop&auto=format", category: "Principales", unitType: "unit", isFeatured: "yes" as const, isAvailable: "yes" as const, preparationTime: 20 },
    { commerceId: commerceIds[0], name: "Papas fritas grandes", description: "Porción grande de papas fritas caseras", price: "2.75", image: "https://images.unsplash.com/photo-1685712612098-f1461c9d2d85?w=600&h=400&fit=crop&auto=format", category: "Guarniciones", unitType: "unit", isFeatured: "no" as const, isAvailable: "yes" as const, preparationTime: 15 },
    { commerceId: commerceIds[0], name: "Ensalada mixta", description: "Lechuga, tomate, cebolla, zanahoria y huevo", price: "3.50", image: "https://images.unsplash.com/photo-1569246294372-ed319c674f14?w=600&h=400&fit=crop&auto=format", category: "Entradas", unitType: "unit", isFeatured: "no" as const, isAvailable: "yes" as const, preparationTime: 10 },

    // Panadería El Horno
    { commerceId: commerceIds[1], name: "Docena de facturas surtidas", description: "Facturas de manteca, grasa, crema y dulce de leche", price: "4.50", image: "https://images.unsplash.com/photo-1509440159596-0249088772ff?w=600&h=400&fit=crop&auto=format", category: "Facturas", unitType: "docena", isFeatured: "yes" as const, isAvailable: "yes" as const, preparationTime: 5 },
    { commerceId: commerceIds[1], name: "Pan flauta x2", description: "Dos panes flauta recién horneados", price: "1.00", image: "https://images.unsplash.com/photo-1586511926871-deb1aca37f38?w=600&h=400&fit=crop&auto=format", category: "Pan", unitType: "pack", isFeatured: "no" as const, isAvailable: "yes" as const, preparationTime: 5 },
    { commerceId: commerceIds[1], name: "Medialunas de manteca x6", description: "Media docena de medialunas de manteca", price: "2.50", image: "https://images.unsplash.com/photo-1509440159596-0249088772ff?w=600&h=400&fit=crop&auto=format", category: "Facturas", unitType: "pack", isFeatured: "yes" as const, isAvailable: "yes" as const, preparationTime: 5 },
    { commerceId: commerceIds[1], name: "Torta de cumpleaños (1kg)", description: "Torta de chocolate o vainilla con crema y dulce de leche", price: "14.00", image: "https://images.unsplash.com/photo-1763634708683-b9c5307dcaa0?w=600&h=400&fit=crop&auto=format", category: "Tortas", unitType: "unit", isFeatured: "no" as const, isAvailable: "yes" as const, preparationTime: 120 },

    // Supermercado Día a Día
    { commerceId: commerceIds[2], name: "Leche entera 1L", description: "Leche entera larga vida 1 litro", price: "1.25", image: "https://images.unsplash.com/photo-1553301803-768cd4a59b9c?w=600&h=400&fit=crop&auto=format", category: "Lácteos", unitType: "unit", isFeatured: "no" as const, isAvailable: "yes" as const, preparationTime: 2 },
    { commerceId: commerceIds[2], name: "Pan lactal blanco", description: "Pan de molde blanco 500g", price: "1.80", image: "https://images.unsplash.com/photo-1586511926871-deb1aca37f38?w=600&h=400&fit=crop&auto=format", category: "Panadería", unitType: "unit", isFeatured: "no" as const, isAvailable: "yes" as const, preparationTime: 2 },
    { commerceId: commerceIds[2], name: "Arroz 1kg", description: "Arroz blanco largo fino 1kg", price: "1.40", image: "https://images.unsplash.com/photo-1641568159866-2321c4a8fe59?w=600&h=400&fit=crop&auto=format", category: "Despensa", unitType: "unit", isFeatured: "no" as const, isAvailable: "yes" as const, preparationTime: 2 },
    { commerceId: commerceIds[2], name: "Fideos tirabuzón 500g", description: "Fideos tirabuzón marca favorita 500g", price: "1.15", image: "https://images.unsplash.com/photo-1633614201174-a5172e93c21e?w=600&h=400&fit=crop&auto=format", category: "Despensa", unitType: "unit", isFeatured: "no" as const, isAvailable: "yes" as const, preparationTime: 2 },

    // Farmacia Central
    { commerceId: commerceIds[3], name: "Ibuprofeno 400mg x20", description: "Anti-inflamatorio 20 comprimidos", price: "2.50", image: "https://images.unsplash.com/photo-1550572017-4fcdbb59cc32?w=600&h=400&fit=crop&auto=format", category: "Medicamentos", unitType: "caja", isFeatured: "yes" as const, isAvailable: "yes" as const, preparationTime: 3 },
    { commerceId: commerceIds[3], name: "Paracetamol 500mg x20", description: "Analgésico/antipirético 20 comprimidos", price: "1.75", image: "https://images.unsplash.com/photo-1588718889344-f7bd7a565d20?w=600&h=400&fit=crop&auto=format", category: "Medicamentos", unitType: "caja", isFeatured: "yes" as const, isAvailable: "yes" as const, preparationTime: 3 },
    { commerceId: commerceIds[3], name: "Alcohol en gel 500ml", description: "Alcohol en gel antibacterial 70%", price: "2.25", image: "https://images.unsplash.com/photo-1581579897037-92e05ce7d4b5?w=600&h=400&fit=crop&auto=format", category: "Primeros auxilios", unitType: "unit", isFeatured: "no" as const, isAvailable: "yes" as const, preparationTime: 2 },
    { commerceId: commerceIds[3], name: "Vitamina C 1g x30", description: "Vitamina C efervescente 30 comprimidos", price: "4.50", image: "https://plus.unsplash.com/premium_photo-1732104312846-d4feffdc5ba2?w=600&h=400&fit=crop&auto=format", category: "Suplementos", unitType: "caja", isFeatured: "no" as const, isAvailable: "yes" as const, preparationTime: 3 },

    // Heladería Dulce Frío
    { commerceId: commerceIds[4], name: "Helado 1kg (2 sabores)", description: "Helado artesanal 1 kilo - 2 sabores a elección", price: "8.00", image: "https://images.unsplash.com/photo-1629385701021-fcd568a743e8?w=600&h=400&fit=crop&auto=format", category: "Helados", unitType: "unit", isFeatured: "yes" as const, isAvailable: "yes" as const, preparationTime: 10 },
    { commerceId: commerceIds[4], name: "Helado 1/4kg (1 sabor)", description: "Helado artesanal 250g - 1 sabor a elección", price: "2.50", image: "https://images.unsplash.com/photo-1629385701021-fcd568a743e8?w=600&h=400&fit=crop&auto=format", category: "Helados", unitType: "unit", isFeatured: "no" as const, isAvailable: "yes" as const, preparationTime: 5 },
    { commerceId: commerceIds[4], name: "Banana split", description: "Banana con 3 bolas de helado, crema, chocolate y nueces", price: "4.00", image: "https://images.unsplash.com/photo-1488900128323-21503983a07e?w=600&h=400&fit=crop&auto=format", category: "Postres", unitType: "unit", isFeatured: "yes" as const, isAvailable: "yes" as const, preparationTime: 8 },
    { commerceId: commerceIds[4], name: "Vaso de helado 2 bolas", description: "Vaso con 2 bolas de helado a elección", price: "2.00", image: "https://images.unsplash.com/photo-1559703248-dcaaec9fab78?w=600&h=400&fit=crop&auto=format", category: "Helados", unitType: "unit", isFeatured: "no" as const, isAvailable: "yes" as const, preparationTime: 5 },
  ];

  const insertedProducts = await db.insert(products).values(productsData).returning({ id: products.id, name: products.name, price: products.price, commerceId: products.commerceId });

  // Configuración global de la aplicación
  console.log("Insertando configuración de la app en USD...");
  await db.insert(appSettings).values([
    { key: "app_name", value: "RAPIDY" },
    { key: "support_phone", value: LEGAL_CONTACT_PHONE_DISPLAY },
    { key: "delivery_fee", value: "2.50" },
    { key: "commission_rate", value: "8.00" },
    { key: "min_order_amount", value: "5.00" },
    {
      key: "bank_transfer_info",
      value: `Datos bancarios de demostración — configúralos en Admin > Configuración.\nTitular: ${COMPANY_LEGAL_NAME}\nRUC: ${COMPANY_RUC}`,
    },
  ]);

  // Usuario administrador
  console.log("Insertando usuario administrador...");
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (
    !adminPassword ||
    adminPassword.length < 12 ||
    /^(admin|password|changeme|change_me|rapidy|quickgo)/i.test(adminPassword)
  ) {
    throw new Error(
      "db/seed.ts: define ADMIN_PASSWORD (mínimo 12 caracteres, sin prefijos predecibles) para crear el admin.",
    );
  }
  const adminHash = await bcrypt.hash(adminPassword, 10);
  await db.insert(users).values([
    {
      unionId: "admin-local",
      email: (process.env.ADMIN_EMAIL || "admin@admin.com").trim().toLowerCase(),
      name: process.env.ADMIN_NAME || "Administrador",
      passwordHash: adminHash,
      role: "admin",
    },
  ]);

  // Clientes de prueba
  console.log("Insertando clientes de prueba...");
  const customersData = await db.insert(customers).values([
    {
      firstName: "Lautaro",
      lastName: "Ezequiel",
      phone: "+593 99 123 4567",
      address: "Av. Amazonas y Naciones Unidas, Quito",
    },
    {
      firstName: "Cliente",
      lastName: "Rapidy",
      phone: "+593 98 123 4567",
      address: "Av. República de El Salvador 890, Quito",
    },
  ]).returning({ id: customers.id });

  const lautaroId = customersData[0].id;

  // Órdenes de prueba con productos para alimentar estadísticas, ranking y perfil de Lautaro
  console.log("Insertando pedidos de prueba en USD para alimentar el ranking dinámico...");
  const sampleOrders = await db.insert(orders).values([
    {
      customerId: lautaroId,
      status: "delivered",
      subtotal: "15.75",
      deliveryFee: "2.50",
      commission: "1.26",
      total: "18.25",
      paymentMethod: "cash",
      deliveryAddress: "Av. Amazonas y Naciones Unidas, Quito",
      customerPhone: "+593 99 123 4567",
      notes: "Por favor tocar el timbre del departamento 4B",
    },
    {
      customerId: lautaroId,
      status: "delivered",
      subtotal: "10.00",
      deliveryFee: "2.50",
      commission: "0.80",
      total: "12.50",
      paymentMethod: "cash",
      deliveryAddress: "Av. Amazonas y Naciones Unidas, Quito",
      customerPhone: "+593 99 123 4567",
      notes: "Dejar en recepción si no contesto",
    },
  ]).returning({ id: orders.id });

  // Ítems de las órdenes para posicionar Hamburguesa (TOP 1) y Milanesa (TOP 2)
  const pBurger = insertedProducts.find(p => p.name === "Hamburguesa completa")!;
  const pMilanesa = insertedProducts.find(p => p.name === "Milanesa con papas fritas")!;
  const pFritas = insertedProducts.find(p => p.name === "Papas fritas grandes")!;
  const pMedialunas = insertedProducts.find(p => p.name === "Medialunas de manteca x6")!;

  await db.insert(orderItems).values([
    // Pedido 1
    {
      orderId: sampleOrders[0].id,
      productId: pBurger.id,
      commerceId: pBurger.commerceId,
      productName: pBurger.name,
      quantity: "2",
      unitPrice: pBurger.price,
      total: "13.00",
    },
    {
      orderId: sampleOrders[0].id,
      productId: pFritas.id,
      commerceId: pFritas.commerceId,
      productName: pFritas.name,
      quantity: "1",
      unitPrice: pFritas.price,
      total: "2.75",
    },
    // Pedido 2
    {
      orderId: sampleOrders[1].id,
      productId: pMilanesa.id,
      commerceId: pMilanesa.commerceId,
      productName: pMilanesa.name,
      quantity: "1",
      unitPrice: pMilanesa.price,
      total: "7.50",
    },
    {
      orderId: sampleOrders[1].id,
      productId: pMedialunas.id,
      commerceId: pMedialunas.commerceId,
      productName: pMedialunas.name,
      quantity: "1",
      unitPrice: pMedialunas.price,
      total: "2.50",
    },
  ]);

  await db.insert(orderStatusHistory).values([
    { orderId: sampleOrders[0].id, status: "delivered", notes: "Entregado con éxito" },
    { orderId: sampleOrders[1].id, status: "delivered", notes: "Entregado con éxito" },
  ]);

  console.log("¡Seed completado con éxito! Precios y pedidos configurados en Dólares ($ USD).");
  process.exit(0);
}

seed().catch(err => {
  console.error("Error durante el seed:", err);
  process.exit(1);
});
