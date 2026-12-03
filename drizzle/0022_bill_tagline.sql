ALTER TABLE "settings" ADD COLUMN "bill_tagline" text;--> statement-breakpoint
-- The line the owner approved on the bill design ("Womens wear · Sarees · Silks · Kurtis"); changeable in Settings.
UPDATE settings SET bill_tagline = 'Womens wear · Sarees · Silks · Kurtis' WHERE bill_tagline IS NULL;
