ALTER TABLE "wallet_debt_notices" DROP CONSTRAINT "wallet_debt_notice_stage_check";
--> statement-breakpoint
ALTER TABLE "wallet_debt_notices" ADD CONSTRAINT "wallet_debt_notice_stage_check"
  CHECK ("stage" IN ('soon', 'overdue', 'whatsapp_overdue'));
