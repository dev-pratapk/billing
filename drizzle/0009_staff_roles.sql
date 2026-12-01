ALTER TABLE "user" ADD COLUMN "role" text DEFAULT 'staff' NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD COLUMN "active" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_role" CHECK ("user"."role" in ('owner','staff'));--> statement-breakpoint
-- Everyone who could log in before roles existed is the owner (ADR 0013).
UPDATE "user" SET "role" = 'owner';
