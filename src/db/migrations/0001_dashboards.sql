ALTER TABLE "smart_collections" ADD COLUMN IF NOT EXISTS "dashboard_id" text;--> statement-breakpoint
ALTER TABLE "user_settings" ADD COLUMN IF NOT EXISTS "dashboards" jsonb;
