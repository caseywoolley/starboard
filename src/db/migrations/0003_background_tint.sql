ALTER TABLE "user_settings" ADD COLUMN IF NOT EXISTS "background_tint_color" text;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN IF NOT EXISTS "background_tint_strength" integer DEFAULT 0 NOT NULL;
