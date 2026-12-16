import { integer, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { users } from "./schema";

export const adminWebPushSubscriptions = pgTable("admin_web_push_subscriptions", {
  endpoint: text("endpoint").primaryKey(),
  userId: integer("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  sessionVersion: integer("session_version").notNull(),
  auth: text("auth").notNull(),
  p256dh: text("p256dh").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});
