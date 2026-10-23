CREATE TABLE IF NOT EXISTS "extension_pairings" (
	"id" text PRIMARY KEY NOT NULL,
	"device_code_hash" text NOT NULL,
	"user_code" text NOT NULL,
	"device_name" text NOT NULL,
	"user_id" text,
	"expires_at" timestamp with time zone NOT NULL,
	"approved_at" timestamp with time zone,
	"consumed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "extension_devices" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"token_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "bookmark_mappings" (
	"device_id" text NOT NULL,
	"browser_id" text NOT NULL,
	"user_id" text NOT NULL,
	"link_id" text NOT NULL,
	"synced_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "extension_pairings_device_code_idx" ON "extension_pairings" USING btree ("device_code_hash");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "extension_pairings_user_code_idx" ON "extension_pairings" USING btree ("user_code");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "extension_devices_token_idx" ON "extension_devices" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "extension_devices_user_idx" ON "extension_devices" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "bookmark_mappings_pk" ON "bookmark_mappings" USING btree ("device_id","browser_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "bookmark_mappings_link_idx" ON "bookmark_mappings" USING btree ("link_id");
