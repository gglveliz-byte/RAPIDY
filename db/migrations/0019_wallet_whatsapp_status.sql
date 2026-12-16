ALTER TABLE "wallet_debt_notices" ADD COLUMN "provider_message_id" varchar(486);--> statement-breakpoint
ALTER TABLE "wallet_debt_notices" ADD COLUMN "provider_accepted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "wallet_debt_notices" ADD COLUMN "provider_status" varchar(12);--> statement-breakpoint
ALTER TABLE "wallet_debt_notices" ADD COLUMN "provider_status_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "wallet_debt_notice_provider_message" ON "wallet_debt_notices" USING btree ("provider_message_id");