CREATE TABLE IF NOT EXISTS "partner_documents" (
	"application_id" varchar(36) PRIMARY KEY NOT NULL,
	"mime_type" varchar(32) NOT NULL,
	"encrypted" text NOT NULL,
	CONSTRAINT "partner_documents_application_id_partner_applications_id_fk" FOREIGN KEY ("application_id") REFERENCES "public"."partner_applications"("id") ON DELETE cascade ON UPDATE no action
);
--> statement-breakpoint
ALTER TABLE "partner_applications" ADD COLUMN IF NOT EXISTS "latitude" numeric(10, 8);--> statement-breakpoint
ALTER TABLE "partner_applications" ADD COLUMN IF NOT EXISTS "longitude" numeric(11, 8);--> statement-breakpoint
ALTER TABLE "partner_applications" ADD COLUMN IF NOT EXISTS "license_type" varchar(20);--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "partner_applications_reviewed_idx" ON "partner_applications" USING btree ("reviewed_at");
