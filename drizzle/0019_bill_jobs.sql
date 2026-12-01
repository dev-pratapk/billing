CREATE TABLE "agents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"revoked_at" timestamp with time zone,
	"last_seen_at" timestamp with time zone,
	"state" text,
	"state_detail" text,
	"qr" text,
	CONSTRAINT "agents_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "agents_kind" CHECK ("agents"."kind" in ('whatsapp','print'))
);
--> statement-breakpoint
CREATE TABLE "bill_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"print_size" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"claimed_at" timestamp with time zone,
	"done_at" timestamp with time zone,
	"created_by" text,
	CONSTRAINT "bill_jobs_kind" CHECK ("bill_jobs"."kind" in ('whatsapp','print')),
	CONSTRAINT "bill_jobs_status" CHECK ("bill_jobs"."status" in ('pending','working','done','failed')),
	CONSTRAINT "bill_jobs_print_size" CHECK ("bill_jobs"."print_size" is null or "bill_jobs"."print_size" in ('a4','thermal80'))
);
--> statement-breakpoint
ALTER TABLE "bill_jobs" ADD CONSTRAINT "bill_jobs_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "public"."invoices"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "bill_jobs" ADD CONSTRAINT "bill_jobs_created_by_user_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "bill_jobs_queue_idx" ON "bill_jobs" USING btree ("kind","status","created_at");--> statement-breakpoint
CREATE INDEX "bill_jobs_invoice_idx" ON "bill_jobs" USING btree ("invoice_id");