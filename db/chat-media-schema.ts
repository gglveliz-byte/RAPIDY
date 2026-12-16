import { sql } from "drizzle-orm";
import { bigint, check, integer, pgTable, text, varchar } from "drizzle-orm/pg-core";
import { chatMessages } from "./schema";
export const chatMedia = pgTable("chat_media", {
  messageId: integer("message_id").primaryKey().references(() => chatMessages.id, { onDelete: "cascade" }),
  driverId: bigint("driver_id", { mode: "number" }).notNull(),
  mime: varchar("mime", { length: 16 }).notNull(),
  base64: text("base64").notNull(),
}, t => [check("chat_media_payload_limit", sql`length(${t.base64}) <= 4194304`)]);
