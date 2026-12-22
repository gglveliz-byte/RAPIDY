CREATE TABLE "legal_requests" (
	"id" serial PRIMARY KEY NOT NULL,
	"ticket_id" varchar(40) NOT NULL,
	"kind" varchar(16) NOT NULL,
	"full_name" varchar(200) NOT NULL,
	"id_number_encrypted" text NOT NULL,
	"id_number_last4" varchar(4) NOT NULL,
	"phone" varchar(30) NOT NULL,
	"email" varchar(254),
	"order_reference" varchar(160),
	"incident_type" varchar(160),
	"reason" varchar(200),
	"details" text NOT NULL,
	"status" varchar(20) DEFAULT 'pending' NOT NULL,
	"admin_reply" text,
	"resolved_at" timestamp with time zone,
	"resolved_by" integer,
	"ip" varchar(64),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "legal_requests_ticket_id_unique" UNIQUE("ticket_id"),
	CONSTRAINT "legal_requests_kind_check" CHECK ("legal_requests"."kind" in ('claim', 'regret')),
	CONSTRAINT "legal_requests_status_check" CHECK ("legal_requests"."status" in ('pending', 'in_review', 'resolved', 'rejected'))
);
--> statement-breakpoint
ALTER TABLE "account_deletion_requests" ADD COLUMN "admin_note" text;--> statement-breakpoint
ALTER TABLE "account_deletion_requests" ADD COLUMN "processed_by" integer;--> statement-breakpoint
ALTER TABLE "legal_requests" ADD CONSTRAINT "legal_requests_resolved_by_users_id_fk" FOREIGN KEY ("resolved_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "legal_requests_kind_status_idx" ON "legal_requests" USING btree ("kind","status");--> statement-breakpoint
CREATE INDEX "legal_requests_phone_idx" ON "legal_requests" USING btree ("phone");--> statement-breakpoint
CREATE INDEX "legal_requests_created_at_idx" ON "legal_requests" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "account_deletion_requests" ADD CONSTRAINT "account_deletion_requests_processed_by_users_id_fk" FOREIGN KEY ("processed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;