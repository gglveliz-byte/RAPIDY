CREATE TABLE "support_tickets" (
	"id" serial PRIMARY KEY NOT NULL,
	"role" varchar(10) NOT NULL,
	"requester_id" integer NOT NULL,
	"subject" varchar(120) NOT NULL,
	"message" text NOT NULL,
	"reply" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE INDEX "support_requester_idx" ON "support_tickets" USING btree ("role","requester_id","id");--> statement-breakpoint
CREATE INDEX "support_queue_idx" ON "support_tickets" USING btree ("resolved_at","id");