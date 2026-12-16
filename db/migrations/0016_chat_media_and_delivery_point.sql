CREATE TABLE "chat_media" (
	"message_id" integer PRIMARY KEY NOT NULL,
	"driver_id" bigint NOT NULL,
	"mime" varchar(16) NOT NULL,
	"base64" text NOT NULL,
	CONSTRAINT "chat_media_payload_limit" CHECK (length("chat_media"."base64") <= 4194304)
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_lat" numeric(10, 8);--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "delivery_lng" numeric(11, 8);--> statement-breakpoint
ALTER TABLE "chat_media" ADD CONSTRAINT "chat_media_message_id_chat_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."chat_messages"("id") ON DELETE cascade ON UPDATE no action;