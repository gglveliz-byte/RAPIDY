CREATE TABLE IF NOT EXISTS "partner_applications" (
	"id" varchar(36) PRIMARY KEY NOT NULL,
	"kind" varchar(16) NOT NULL,
	"state" varchar(16) DEFAULT 'pending' NOT NULL,
	"identity_digest" varchar(64) NOT NULL,
	"network_digest" varchar(64) NOT NULL,
	"name" varchar(200) NOT NULL,
	"phone" varchar(20) NOT NULL,
	"email" varchar(200),
	"zone" varchar(120) NOT NULL,
	"business_name" varchar(200),
	"category_id" bigint,
	"address" text,
	"vehicle" varchar(100),
	"plate" varchar(20),
	"password_hash" varchar(255),
	"reviewed_by" integer,
	"reviewed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "partner_applications_category_id_categories_id_fk" FOREIGN KEY ("category_id") REFERENCES "public"."categories"("id") ON DELETE set null ON UPDATE no action,
	CONSTRAINT "partner_applications_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "partner_applications_state_created_idx" ON "partner_applications" USING btree ("state","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "partner_applications_identity_idx" ON "partner_applications" USING btree ("kind","identity_digest");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "partner_applications_network_created_idx" ON "partner_applications" USING btree ("network_digest","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "partner_applications_created_idx" ON "partner_applications" USING btree ("created_at");
