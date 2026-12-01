ALTER TABLE "returns" DROP CONSTRAINT "returns_refund_mode";--> statement-breakpoint
ALTER TABLE "returns" ADD COLUMN "exchange_invoice_id" uuid;--> statement-breakpoint
ALTER TABLE "returns" ADD CONSTRAINT "returns_exchange_invoice_id_invoices_id_fk" FOREIGN KEY ("exchange_invoice_id") REFERENCES "public"."invoices"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "returns_exchange_invoice_idx" ON "returns" USING btree ("exchange_invoice_id");--> statement-breakpoint
ALTER TABLE "returns" ADD CONSTRAINT "returns_refund_mode" CHECK ("returns"."refund_mode" in ('cash','upi','card','exchange'));