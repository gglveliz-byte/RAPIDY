CREATE TABLE "delivery_campaigns" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(80) NOT NULL,
	"amount_cents" integer NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"zone" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" integer,
	"stopped_at" timestamp with time zone,
	CONSTRAINT "delivery_campaign_amount_check" CHECK ("delivery_campaigns"."amount_cents" BETWEEN 1 AND 100000),
	CONSTRAINT "delivery_campaign_window_check" CHECK ("delivery_campaigns"."starts_at" < "delivery_campaigns"."ends_at")
);
--> statement-breakpoint
CREATE TABLE "wallet_bank_accounts" (
	"driver_id" bigint PRIMARY KEY NOT NULL,
	"encrypted" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wallet_debt_notices" (
	"driver_id" bigint NOT NULL,
	"deadline" timestamp with time zone NOT NULL,
	"stage" varchar(16) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wallet_debt_notice_stage_check" CHECK ("wallet_debt_notices"."stage" in ('soon', 'overdue'))
);
--> statement-breakpoint
CREATE TABLE "wallet_entries" (
	"source_key" varchar(160) PRIMARY KEY NOT NULL,
	"order_id" bigint NOT NULL,
	"driver_id" bigint NOT NULL,
	"bucket" varchar(16) NOT NULL,
	"amount_cents" bigint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wallet_entries_cents_check" CHECK ("wallet_entries"."amount_cents" > 0),
	CONSTRAINT "wallet_entries_bucket_check" CHECK ("wallet_entries"."bucket" in ('earnings', 'debt'))
);
--> statement-breakpoint
CREATE TABLE "wallet_requests" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"driver_id" bigint NOT NULL,
	"kind" varchar(16) NOT NULL,
	"status" varchar(16) DEFAULT 'pending' NOT NULL,
	"amount_cents" bigint NOT NULL,
	"idempotency_key" varchar(100) NOT NULL,
	"reference" varchar(80),
	"proof_encrypted" text,
	"bank_snapshot" text,
	"claimed_by" integer,
	"claimed_at" timestamp with time zone,
	"reason" varchar(300),
	"resolved_by" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone,
	CONSTRAINT "wallet_request_cents_check" CHECK ("wallet_requests"."amount_cents" > 0),
	CONSTRAINT "wallet_request_kind_check" CHECK ("wallet_requests"."kind" in ('withdrawal', 'debt_payment')),
	CONSTRAINT "wallet_request_status_check" CHECK ("wallet_requests"."status" in ('pending', 'confirmed', 'rejected'))
);
--> statement-breakpoint
ALTER TABLE "delivery_campaigns" ADD CONSTRAINT "delivery_campaigns_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_bank_accounts" ADD CONSTRAINT "wallet_bank_accounts_driver_id_drivers_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."drivers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_debt_notices" ADD CONSTRAINT "wallet_debt_notices_driver_id_drivers_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."drivers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_entries" ADD CONSTRAINT "wallet_entries_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_entries" ADD CONSTRAINT "wallet_entries_driver_id_drivers_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."drivers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_requests" ADD CONSTRAINT "wallet_requests_driver_id_drivers_id_fk" FOREIGN KEY ("driver_id") REFERENCES "public"."drivers"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_requests" ADD CONSTRAINT "wallet_requests_claimed_by_users_id_fk" FOREIGN KEY ("claimed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "wallet_requests" ADD CONSTRAINT "wallet_requests_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "delivery_campaign_window_idx" ON "delivery_campaigns" USING btree ("ends_at","starts_at");--> statement-breakpoint
CREATE UNIQUE INDEX "wallet_debt_notice_once" ON "wallet_debt_notices" USING btree ("driver_id","deadline","stage");--> statement-breakpoint
CREATE INDEX "wallet_entries_driver_date_idx" ON "wallet_entries" USING btree ("driver_id","created_at");--> statement-breakpoint
CREATE INDEX "wallet_entries_order_idx" ON "wallet_entries" USING btree ("order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "wallet_request_driver_idempotency_idx" ON "wallet_requests" USING btree ("driver_id","idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "wallet_request_confirmed_reference_idx" ON "wallet_requests" USING btree ("kind","reference") WHERE "wallet_requests"."status" = 'confirmed';--> statement-breakpoint
CREATE INDEX "wallet_requests_driver_status_idx" ON "wallet_requests" USING btree ("driver_id","status");