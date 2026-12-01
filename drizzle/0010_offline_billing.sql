CREATE TABLE "bill_number_blocks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"device_id" uuid NOT NULL,
	"prefix" text NOT NULL,
	"from_seq" integer NOT NULL,
	"to_seq" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "bill_number_blocks_range" CHECK ("bill_number_blocks"."from_seq" >= 1 and "bill_number_blocks"."to_seq" >= "bill_number_blocks"."from_seq")
);
--> statement-breakpoint
CREATE TABLE "offline_devices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_by" text,
	"last_seen_at" timestamp with time zone,
	"retired_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "void_bill_numbers" (
	"invoice_no" text PRIMARY KEY NOT NULL,
	"device_id" uuid,
	"reason" text NOT NULL,
	"voided_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "client_id" uuid;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "offline_device_id" uuid;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "needs_review" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "invoices" ADD COLUMN "review_note" text;--> statement-breakpoint
ALTER TABLE "bill_number_blocks" ADD CONSTRAINT "bill_number_blocks_device_id_offline_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."offline_devices"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "offline_devices" ADD CONSTRAINT "offline_devices_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "void_bill_numbers" ADD CONSTRAINT "void_bill_numbers_device_id_offline_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."offline_devices"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bill_number_blocks_device_idx" ON "bill_number_blocks" USING btree ("device_id");--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_offline_device_id_offline_devices_id_fk" FOREIGN KEY ("offline_device_id") REFERENCES "public"."offline_devices"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_client_id_unique" UNIQUE("client_id");