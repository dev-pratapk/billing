CREATE TABLE "return_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"return_id" uuid NOT NULL,
	"invoice_item_id" uuid NOT NULL,
	"qty" integer NOT NULL,
	"refund_amount" numeric(10, 2) NOT NULL,
	CONSTRAINT "return_items_qty_positive" CHECK ("return_items"."qty" > 0)
);
--> statement-breakpoint
CREATE TABLE "returns" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"refund_amount" numeric(10, 2) NOT NULL,
	"refund_mode" text NOT NULL,
	"note" text,
	"created_by" text,
	CONSTRAINT "returns_refund_mode" CHECK ("returns"."refund_mode" in ('cash','upi','card')),
	CONSTRAINT "returns_refund_non_negative" CHECK ("returns"."refund_amount" >= 0)
);
--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "return_window_days" integer DEFAULT 15;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "refund_permission" text DEFAULT 'owner' NOT NULL;--> statement-breakpoint
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_return_id_returns_id_fk" FOREIGN KEY ("return_id") REFERENCES "public"."returns"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "return_items" ADD CONSTRAINT "return_items_invoice_item_id_invoice_items_id_fk" FOREIGN KEY ("invoice_item_id") REFERENCES "public"."invoice_items"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "returns" ADD CONSTRAINT "returns_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "returns" ADD CONSTRAINT "returns_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "return_items_return_idx" ON "return_items" USING btree ("return_id");--> statement-breakpoint
CREATE INDEX "return_items_invoice_item_idx" ON "return_items" USING btree ("invoice_item_id");--> statement-breakpoint
CREATE INDEX "returns_invoice_idx" ON "returns" USING btree ("invoice_id");