import { sql } from "drizzle-orm";
import {
  pgTable,
  jsonb,
  pgEnum,
  serial,
  varchar,
  text,
  timestamp,
  numeric,
  integer,
  bigint,
  boolean,
  index,
  uniqueIndex,
  check,
} from "drizzle-orm/pg-core";

export const roleEnum = pgEnum("role", ["user", "admin", "merchant"]);
export const driverStatusEnum = pgEnum("driver_status", ["online", "busy", "offline"]);
export const commerceStatusEnum = pgEnum("commerce_status", ["active", "inactive", "suspended", "pending"]);
export const openEnum = pgEnum("open_status", ["open", "closed"]);
export const orderStatusEnum = pgEnum("order_status", [
  "pending_payment",
  "payment_rejected",
  "received",
  "accepted",
  "preparing",
  "ready_for_pickup",
  "driver_assigned",
  "picked_up",
  "on_the_way",
  "delivered",
  "cancelled",
]);

export const orderCommerceStatusEnum = pgEnum("order_commerce_status_enum", [
  "pending_payment",
  "payment_rejected",
  "received",
  "accepted",
  "preparing",
  "ready_for_pickup",
  "picked_up",
  "cancelled",
]);
export const paymentMethodEnum = pgEnum("payment_method", ["cash", "transfer"]);
export const senderTypeEnum = pgEnum("sender_type", ["customer", "commerce", "driver"]);
export const featuredEnum = pgEnum("featured_status", ["yes", "no"]);
export const availableEnum = pgEnum("available_status", ["yes", "no"]);
export const readEnum = pgEnum("read_status", ["yes", "no"]);
export const earningsTypeEnum = pgEnum("earnings_type", ["delivery_fee", "tip", "bonus"]);

// ============= USERS (OAuth admin/managers) =============
export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  unionId: varchar("unionId", { length: 255 }).notNull().unique(),
  name: varchar("name", { length: 255 }),
  email: varchar("email", { length: 320 }).unique(),
  passwordHash: varchar("password_hash", { length: 255 }),
  avatar: text("avatar"),
  role: roleEnum("role").default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt")
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
  lastSignInAt: timestamp("lastSignInAt").defaultNow().notNull(),
  fcmToken: text("fcm_token"),
  sessionVersion: integer("session_version").default(0).notNull(),
});

export type User = typeof users.$inferSelect;
export type InsertUser = typeof users.$inferInsert;

// ============= CUSTOMERS (Phone-based auth) =============
export const customers = pgTable("customers", {
  id: serial("id").primaryKey(),
  firstName: varchar("first_name", { length: 100 }).notNull(),
  lastName: varchar("last_name", { length: 100 }).notNull(),
  phone: varchar("phone", { length: 20 }).notNull().unique(),
  address: text("address").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  fcmToken: text("fcm_token"),
  deletedAt: timestamp("deleted_at", { withTimezone: true }),
  sessionVersion: integer("session_version").default(0).notNull(),
}, (table) => [
  index("customers_deleted_at_idx").on(table.deletedAt),
]);

export type Customer = typeof customers.$inferSelect;
export type InsertCustomer = typeof customers.$inferInsert;

// ============= DRIVERS =============
export const drivers = pgTable("drivers", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 200 }).notNull(),
  phone: varchar("phone", { length: 20 }).notNull().unique(),
  passwordHash: varchar("password_hash", { length: 255 }),
  vehicle: varchar("vehicle", { length: 100 }),
  licensePlate: varchar("license_plate", { length: 20 }),
  status: driverStatusEnum("status").default("offline").notNull(),
  currentLat: numeric("current_lat", { precision: 10, scale: 8 }),
  currentLng: numeric("current_lng", { precision: 11, scale: 8 }),
  rating: numeric("rating", { precision: 2, scale: 1 }).default("4.5"),
  totalEarnings: numeric("total_earnings", { precision: 10, scale: 2 }).default("0.00"),
  commissionRate: numeric("commission_rate", { precision: 5, scale: 2 }).default("75.00"),
  sessionVersion: integer("session_version").default(0).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  fcmToken: text("fcm_token"),
});

export type Driver = typeof drivers.$inferSelect;
export type InsertDriver = typeof drivers.$inferInsert;

// ============= CATEGORIES =============
export const categories = pgTable("categories", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 100 }).notNull(),
  icon: varchar("icon", { length: 100 }),
  color: varchar("color", { length: 7 }),
  sortOrder: integer("sort_order").default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type Category = typeof categories.$inferSelect;

// ============= COMMERCES =============
export const commerces = pgTable("commerces", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 200 }).notNull(),
  description: text("description"),
  logo: text("logo"),
  coverImage: text("cover_image"),
  categoryId: bigint("category_id", { mode: "number" }).notNull().references(() => categories.id),
  address: text("address").notNull(),
  phone: varchar("phone", { length: 20 }).notNull(),
  email: varchar("email", { length: 200 }),
  minOrder: numeric("min_order", { precision: 10, scale: 2 }).default("0.00"),
  deliveryTime: varchar("delivery_time", { length: 50 }),
  rating: numeric("rating", { precision: 2, scale: 1 }).default("4.0"),
  status: commerceStatusEnum("status").default("pending").notNull(),
  isOpen: openEnum("is_open").default("open").notNull(),
  openHours: text("open_hours"),
  commissionRate: numeric("commission_rate", { precision: 5, scale: 2 }).default("10.00"),
  lat: numeric("lat", { precision: 10, scale: 8 }),
  lng: numeric("lng", { precision: 11, scale: 8 }),
  merchantUserId: integer("merchant_user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  index("commerces_category_id_idx").on(table.categoryId),
  index("commerces_merchant_user_id_idx").on(table.merchantUserId),
  index("commerces_status_open_idx").on(table.status, table.isOpen),
]);

export type Commerce = typeof commerces.$inferSelect;
export type InsertCommerce = typeof commerces.$inferInsert;

// ============= PRODUCTS =============
export const products = pgTable("products", {
  id: serial("id").primaryKey(),
  commerceId: bigint("commerce_id", { mode: "number" }).notNull().references(() => commerces.id, { onDelete: "cascade" }),
  name: varchar("name", { length: 200 }).notNull(),
  description: text("description"),
  price: numeric("price", { precision: 10, scale: 2 }).notNull(),
  image: text("image"),
  category: varchar("category", { length: 100 }),
  unitType: varchar("unit_type", { length: 20 }).default("unit").notNull(),
  isFeatured: featuredEnum("is_featured").default("no").notNull(),
  isAvailable: availableEnum("is_available").default("yes").notNull(),
  adminPaused: boolean("admin_paused").default(false).notNull(),
  preparationTime: integer("preparation_time"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  index("products_commerce_id_idx").on(table.commerceId),
  index("products_available_featured_idx").on(table.isAvailable, table.isFeatured),
  index("products_name_idx").on(table.name),
  index("products_category_idx").on(table.category),
]);

export type Product = typeof products.$inferSelect;
export type InsertProduct = typeof products.$inferInsert;

// ============= ORDERS =============
export const orders = pgTable("orders", {
  id: serial("id").primaryKey(),
  customerId: bigint("customer_id", { mode: "number" }).notNull().references(() => customers.id),
  driverId: bigint("driver_id", { mode: "number" }).references(() => drivers.id, { onDelete: "set null" }),
  driverCommissionRate: numeric("driver_commission_rate", { precision: 5, scale: 2 }),
  pickedUpCommerceIds: integer("picked_up_commerce_ids").array().default([]).notNull(),
  status: orderStatusEnum("status").default("received").notNull(),
  subtotal: numeric("subtotal", { precision: 10, scale: 2 }).notNull(),
  deliveryFee: numeric("delivery_fee", { precision: 10, scale: 2 }).default("2.50"),
  commission: numeric("commission", { precision: 10, scale: 2 }).default("0.00"),
  total: numeric("total", { precision: 10, scale: 2 }).notNull(),
  paymentMethod: paymentMethodEnum("payment_method").default("cash").notNull(),
  paymentReceipt: text("payment_receipt"),
  deliveryAddress: text("delivery_address").notNull(),
  deliveryLat: numeric("delivery_lat", { precision: 10, scale: 8 }),
  deliveryLng: numeric("delivery_lng", { precision: 11, scale: 8 }),
  customerPhone: varchar("customer_phone", { length: 20 }),
  notes: text("notes"),
  commerceSettled: boolean("commerce_settled").default(false).notNull(),
  driverSettled: boolean("driver_settled").default(false).notNull(),
  idempotencyKey: varchar("idempotency_key", { length: 100 }),
  cancellationReason: text("cancellation_reason"),
  cancelledBy: varchar("cancelled_by", { length: 20 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  deliveredAt: timestamp("delivered_at", { withTimezone: true }),
}, (table) => [
  index("orders_customer_id_idx").on(table.customerId),
  index("orders_driver_id_idx").on(table.driverId),
  index("orders_driver_status_delivered_idx").on(table.driverId, table.status, table.deliveredAt),
  index("orders_status_idx").on(table.status),
  index("orders_created_at_idx").on(table.createdAt),
  index("orders_customer_created_idx").on(table.customerId, table.createdAt),
  index("orders_delivered_at_idx").on(table.deliveredAt),
  uniqueIndex("orders_idempotency_key_idx").on(table.idempotencyKey),
]);

export type Order = typeof orders.$inferSelect;
export type InsertOrder = typeof orders.$inferInsert;

// ============= ORDER ITEMS =============
export const orderItems = pgTable("order_items", {
  id: serial("id").primaryKey(),
  orderId: bigint("order_id", { mode: "number" }).notNull().references(() => orders.id, { onDelete: "cascade" }),
  productId: bigint("product_id", { mode: "number" }).notNull().references(() => products.id),
  commerceId: bigint("commerce_id", { mode: "number" }).notNull().references(() => commerces.id),
  productName: varchar("product_name", { length: 200 }).notNull(),
  quantity: numeric("quantity", { precision: 10, scale: 3 }).notNull(),
  unitPrice: numeric("unit_price", { precision: 10, scale: 2 }).notNull(),
  total: numeric("total", { precision: 10, scale: 2 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  index("order_items_order_id_idx").on(table.orderId),
  index("order_items_commerce_id_idx").on(table.commerceId),
  index("order_items_commerce_order_idx").on(table.commerceId, table.orderId),
  index("order_items_product_id_idx").on(table.productId),
]);

export type OrderItem = typeof orderItems.$inferSelect;

export type OrderCommerceStatus = typeof orderCommerceStatus.$inferSelect;
export type InsertOrderCommerceStatus = typeof orderCommerceStatus.$inferInsert;

// ============= ORDER STATUS HISTORY =============
export const orderStatusHistory = pgTable("order_status_history", {
  id: serial("id").primaryKey(),
  orderId: bigint("order_id", { mode: "number" }).notNull().references(() => orders.id, { onDelete: "cascade" }),
  status: varchar("status", { length: 50 }).notNull(),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  index("order_status_history_order_id_idx").on(table.orderId),
  index("order_status_history_created_at_idx").on(table.createdAt),
]);

// ============= ORDER COMMERCE STATUS =============
export const orderCommerceStatus = pgTable("order_commerce_status", {
  id: serial("id").primaryKey(),
  orderId: bigint("order_id", { mode: "number" }).notNull().references(() => orders.id, { onDelete: "cascade" }),
  commerceId: bigint("commerce_id", { mode: "number" }).notNull().references(() => commerces.id, { onDelete: "cascade" }),
  status: orderCommerceStatusEnum("status").default("received").notNull(),
  commissionAmount: numeric("commission_amount", { precision: 10, scale: 2 }),
  settledAt: timestamp("settled_at", { withTimezone: true }),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [
  uniqueIndex("order_commerce_status_order_commerce_idx").on(table.orderId, table.commerceId),
  index("order_commerce_status_commerce_id_idx").on(table.commerceId),
]);

// ============= CHAT MESSAGES =============
export const chatMessages = pgTable("chat_messages", {
  id: serial("id").primaryKey(),
  orderId: bigint("order_id", { mode: "number" }).notNull().references(() => orders.id, { onDelete: "cascade" }),
  senderType: senderTypeEnum("sender_type").notNull(),
  senderId: bigint("sender_id", { mode: "number" }).notNull(),
  senderName: varchar("sender_name", { length: 200 }),
  message: text("message").notNull(),
  isRead: readEnum("is_read").default("no").notNull(),
  readByCustomer: readEnum("read_by_customer").default("no").notNull(),
  readByDriver: readEnum("read_by_driver").default("no").notNull(),
  readByCommerce: readEnum("read_by_commerce").default("no").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  index("chat_messages_order_created_idx").on(table.orderId, table.createdAt),
  index("chat_messages_read_idx").on(table.isRead),
]);

export type ChatMessage = typeof chatMessages.$inferSelect;

// ============= DRIVER EARNINGS =============
export const driverEarnings = pgTable("driver_earnings", {
  id: serial("id").primaryKey(),
  driverId: bigint("driver_id", { mode: "number" }).notNull().references(() => drivers.id, { onDelete: "cascade" }),
  orderId: bigint("order_id", { mode: "number" }).notNull().references(() => orders.id),
  amount: numeric("amount", { precision: 10, scale: 2 }).notNull(),
  type: earningsTypeEnum("type").default("delivery_fee").notNull(),
  date: varchar("date", { length: 10 }).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  uniqueIndex("driver_earnings_order_type_idx").on(table.orderId, table.type),
  index("driver_earnings_driver_id_idx").on(table.driverId),
]);

// ============= OTP VERIFICATIONS (WhatsApp / NeuroChat) =============
export const otpVerifications = pgTable("otp_verifications", {
  id: serial("id").primaryKey(),
  phone: varchar("phone", { length: 20 }).notNull(),
  otpId: varchar("otp_id", { length: 120 }),
  codeHash: varchar("code_hash", { length: 255 }),
  provider: varchar("provider", { length: 30 }).default("neurochat").notNull(),
  purpose: varchar("purpose", { length: 30 }).default("login").notNull(),
  status: varchar("status", { length: 20 }).default("pending").notNull(),
  attempts: integer("attempts").default(0).notNull(),
  ip: varchar("ip", { length: 64 }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  consumedAt: timestamp("consumed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("otp_verifications_phone_created_idx").on(table.phone, table.createdAt),
  index("otp_verifications_otp_id_idx").on(table.otpId),
  index("otp_verifications_status_expires_idx").on(table.status, table.expiresAt),
]);

export type OtpVerification = typeof otpVerifications.$inferSelect;

// ============= ACCOUNT DELETION REQUESTS (LOPDP / Ley 25.326) =============
export const accountDeletionRequests = pgTable("account_deletion_requests", {
  id: serial("id").primaryKey(),
  ticketId: varchar("ticket_id", { length: 40 }).notNull().unique(),
  phone: varchar("phone", { length: 20 }).notNull(),
  fullName: varchar("full_name", { length: 200 }).notNull(),
  role: varchar("role", { length: 20 }).default("customer").notNull(),
  reason: text("reason"),
  status: varchar("status", { length: 20 }).default("pending").notNull(),
  adminNote: text("admin_note"),
  processedBy: integer("processed_by").references(() => users.id, { onDelete: "set null" }),
  ip: varchar("ip", { length: 64 }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  processedAt: timestamp("processed_at", { withTimezone: true }),
}, (table) => [
  index("account_deletion_requests_phone_idx").on(table.phone),
  index("account_deletion_requests_status_idx").on(table.status),
]);

// ============= LEGAL REQUESTS (consumer claims & withdrawal/regret) =============
export const legalRequests = pgTable("legal_requests", {
  id: serial("id").primaryKey(),
  ticketId: varchar("ticket_id", { length: 40 }).notNull().unique(),
  kind: varchar("kind", { length: 16 }).notNull(),
  fullName: varchar("full_name", { length: 200 }).notNull(),
  idNumberEncrypted: text("id_number_encrypted").notNull(),
  idNumberLast4: varchar("id_number_last4", { length: 4 }).notNull(),
  phone: varchar("phone", { length: 30 }).notNull(),
  email: varchar("email", { length: 254 }),
  orderReference: varchar("order_reference", { length: 160 }),
  incidentType: varchar("incident_type", { length: 160 }),
  reason: varchar("reason", { length: 200 }),
  details: text("details").notNull(),
  status: varchar("status", { length: 20 }).default("pending").notNull(),
  adminReply: text("admin_reply"),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  resolvedBy: integer("resolved_by").references(() => users.id, { onDelete: "set null" }),
  ip: varchar("ip", { length: 64 }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  check("legal_requests_kind_check", sql`${table.kind} in ('claim', 'regret')`),
  check("legal_requests_status_check", sql`${table.status} in ('pending', 'in_review', 'resolved', 'rejected')`),
  index("legal_requests_kind_status_idx").on(table.kind, table.status),
  index("legal_requests_phone_idx").on(table.phone),
  index("legal_requests_created_at_idx").on(table.createdAt),
]);

// ============= APP SETTINGS =============
export const appSettings = pgTable("app_settings", {
  id: serial("id").primaryKey(),
  key: varchar("key", { length: 100 }).notNull().unique(),
  value: text("value"),
  updatedBy: integer("updated_by").references(() => users.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Public applications never create a professional account until approval.
export const partnerApplications = pgTable("partner_applications", {
  id: varchar("id", { length: 36 }).primaryKey(),
  kind: varchar("kind", { length: 16 }).notNull(),
  state: varchar("state", { length: 16 }).default("pending").notNull(),
  identityDigest: varchar("identity_digest", { length: 64 }).notNull(),
  networkDigest: varchar("network_digest", { length: 64 }).notNull(),
  name: varchar("name", { length: 200 }).notNull(),
  phone: varchar("phone", { length: 20 }).notNull(),
  email: varchar("email", { length: 200 }),
  zone: varchar("zone", { length: 120 }).notNull(),
  businessName: varchar("business_name", { length: 200 }),
  categoryId: bigint("category_id", { mode: "number" }).references(() => categories.id, { onDelete: "set null" }),
  address: text("address"),
  latitude: numeric("latitude", { precision: 10, scale: 8 }),
  longitude: numeric("longitude", { precision: 11, scale: 8 }),
  licenseType: varchar("license_type", { length: 20 }),
  vehicle: varchar("vehicle", { length: 100 }),
  plate: varchar("plate", { length: 20 }),
  passwordHash: varchar("password_hash", { length: 255 }),
  reviewedBy: integer("reviewed_by").references(() => users.id, { onDelete: "set null" }),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, (table) => [
  index("partner_applications_state_created_idx").on(table.state, table.createdAt),
  index("partner_applications_identity_idx").on(table.kind, table.identityDigest),
  index("partner_applications_network_created_idx").on(table.networkDigest, table.createdAt),
  index("partner_applications_created_idx").on(table.createdAt),
  index("partner_applications_reviewed_idx").on(table.reviewedAt),
]);


// Encrypted attachment, separate from rows used for public folios and Admin lists.
export const partnerDocuments = pgTable("partner_documents", {
  applicationId: varchar("application_id", { length: 36 }).primaryKey().references(() => partnerApplications.id, { onDelete: "cascade" }),
  mimeType: varchar("mime_type", { length: 32 }).notNull(),
  encrypted: text("encrypted").notNull(),
});

export const supportTickets = pgTable("support_tickets", {
  id: serial("id").primaryKey(),
  role: varchar("role", { length: 10 }).$type<"customer" | "driver" | "merchant">().notNull(),
  requesterId: integer("requester_id").notNull(),
  subject: varchar("subject", { length: 120 }).notNull(),
  message: text("message").notNull(),
  reply: text("reply"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
}, (table) => [
  index("support_requester_idx").on(table.role, table.requesterId, table.id),
  index("support_queue_idx").on(table.resolvedAt, table.id),
]);

export const adminWebPushSubscriptions = pgTable("admin_web_push_subscriptions", {
  endpoint: text("endpoint").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  sessionVersion: integer("session_version").notNull(),
  auth: text("auth").notNull(),
  p256dh: text("p256dh").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const chatMedia = pgTable("chat_media", {
  messageId: integer("message_id").primaryKey().references(() => chatMessages.id, { onDelete: "cascade" }),
  driverId: bigint("driver_id", { mode: "number" }).notNull(),
  mime: varchar("mime", { length: 16 }).notNull(),
  base64: text("base64").notNull(),
}, t => [check("chat_media_payload_limit", sql`length(${t.base64}) <= 4194304`)]);

export const deliveryCampaigns = pgTable("delivery_campaigns", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 80 }).notNull(),
  amountCents: integer("amount_cents").notNull(),
  startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
  endsAt: timestamp("ends_at", { withTimezone: true }).notNull(),
  zone: jsonb("zone").$type<{
    id: string; name: string;
    southWest: { lat: number; lng: number };
    northEast: { lat: number; lng: number };
  }>(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  createdBy: integer("created_by").references(() => users.id, { onDelete: "set null" }),
  stoppedAt: timestamp("stopped_at", { withTimezone: true }),
}, (table) => [
  index("delivery_campaign_window_idx").on(table.endsAt, table.startsAt),
  check("delivery_campaign_amount_check", sql`${table.amountCents} BETWEEN 1 AND 100000`),
  check("delivery_campaign_window_check", sql`${table.startsAt} < ${table.endsAt}`),
]);

// Separate append-only sources for payable earnings and cash receivables.
export const walletEntries = pgTable("wallet_entries", {
  sourceKey: varchar("source_key", { length: 160 }).primaryKey(),
  orderId: bigint("order_id", { mode: "number" }).notNull().references(() => orders.id),
  driverId: bigint("driver_id", { mode: "number" }).notNull().references(() => drivers.id),
  bucket: varchar("bucket", { length: 16 }).$type<"earnings" | "debt">().notNull(),
  amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
}, t => [
  index("wallet_entries_driver_date_idx").on(t.driverId, t.createdAt),
  index("wallet_entries_order_idx").on(t.orderId),
  check("wallet_entries_cents_check", sql`${t.amountCents} > 0`),
  check("wallet_entries_bucket_check", sql`${t.bucket} in ('earnings', 'debt')`),
]);

export const walletBankAccounts = pgTable("wallet_bank_accounts", {
  driverId: bigint("driver_id", { mode: "number" }).primaryKey().references(() => drivers.id),
  encrypted: text("encrypted").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const walletRequests = pgTable("wallet_requests", {
  id: varchar("id", { length: 36 }).primaryKey(),
  driverId: bigint("driver_id", { mode: "number" }).notNull().references(() => drivers.id),
  kind: varchar("kind", { length: 16 }).$type<"withdrawal" | "debt_payment">().notNull(),
  status: varchar("status", { length: 16 }).$type<"pending" | "confirmed" | "rejected">().notNull().default("pending"),
  amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
  idempotencyKey: varchar("idempotency_key", { length: 100 }).notNull(),
  reference: varchar("reference", { length: 80 }),
  proofEncrypted: text("proof_encrypted"),
  bankSnapshot: text("bank_snapshot"),
  claimedBy: integer("claimed_by").references(() => users.id),
  claimedAt: timestamp("claimed_at", { withTimezone: true }),
  reason: varchar("reason", { length: 300 }),
  resolvedBy: integer("resolved_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  resolvedAt: timestamp("resolved_at", { withTimezone: true }),
}, t => [
  uniqueIndex("wallet_request_driver_idempotency_idx").on(t.driverId, t.idempotencyKey),
  uniqueIndex("wallet_request_confirmed_reference_idx").on(t.kind, t.reference).where(sql`${t.status} = 'confirmed'`),
  index("wallet_requests_driver_status_idx").on(t.driverId, t.status),
  check("wallet_request_cents_check", sql`${t.amountCents} > 0`),
  check("wallet_request_kind_check", sql`${t.kind} in ('withdrawal', 'debt_payment')`),
  check("wallet_request_status_check", sql`${t.status} in ('pending', 'confirmed', 'rejected')`),
]);

export const walletDebtNotices = pgTable("wallet_debt_notices", {
  driverId: bigint("driver_id", { mode: "number" }).notNull().references(() => drivers.id, { onDelete: "cascade" }),
  deadline: timestamp("deadline", { withTimezone: true }).notNull(),
  stage: varchar("stage", { length: 16 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  providerMessageId: varchar("provider_message_id", { length: 486 }),
  providerAcceptedAt: timestamp("provider_accepted_at", { withTimezone: true }),
  providerStatus: varchar("provider_status", { length: 12 }),
  providerStatusAt: timestamp("provider_status_at", { withTimezone: true }),
}, t => [
  uniqueIndex("wallet_debt_notice_provider_message").on(t.providerMessageId),
  uniqueIndex("wallet_debt_notice_once").on(t.driverId, t.deadline, t.stage),
  check("wallet_debt_notice_stage_check", sql`${t.stage} in ('soon', 'overdue', 'whatsapp_overdue')`),
]);
