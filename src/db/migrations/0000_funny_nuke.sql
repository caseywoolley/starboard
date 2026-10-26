CREATE TABLE "curated_collection_items" (
	"id" text PRIMARY KEY NOT NULL,
	"collection_id" text NOT NULL,
	"link_id" text NOT NULL,
	"sort_order" integer NOT NULL,
	"note" text,
	"added_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "curated_collections" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"cover_image" text,
	"is_public" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "domain_favicons" (
	"domain" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"favicon_source" text DEFAULT 'default' NOT NULL,
	"favicon_data" text,
	"last_fetched_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "facet_definitions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"type" text NOT NULL,
	"default_value_interface_id" text,
	"color" text,
	"icon" text,
	"description" text,
	"is_public" boolean DEFAULT false NOT NULL,
	"use_count" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "link_facets" (
	"id" text PRIMARY KEY NOT NULL,
	"link_id" text NOT NULL,
	"facet_definition_id" text NOT NULL,
	"user_id" text NOT NULL,
	"value_interface_id" text,
	"numeric_value" integer,
	"text_content" text,
	"target_link_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "links" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"url" text NOT NULL,
	"title" text NOT NULL,
	"original_title" text,
	"description" text,
	"favicon_url" text,
	"captured_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_visited_at" timestamp with time zone,
	"last_modified_at" timestamp with time zone,
	"visit_count" integer DEFAULT 0 NOT NULL,
	"source" text NOT NULL,
	"extracted_content" text,
	"is_public" boolean DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE TABLE "smart_collections" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"filter_rules" jsonb NOT NULL,
	"omnibar_tokens" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"display_settings" jsonb DEFAULT '{"viewMode":"icons","showFavicon":true,"showTitle":true,"showDescription":true,"showRating":true,"showDates":true,"showVisitCount":true,"showSource":false,"showTags":true}'::jsonb NOT NULL,
	"layout_position" jsonb,
	"include_following" boolean DEFAULT false NOT NULL,
	"is_pinned" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_following" (
	"id" text PRIMARY KEY NOT NULL,
	"follower_id" text NOT NULL,
	"following_id" text NOT NULL,
	"filter_by_facets" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "user_settings" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"background_image" text,
	"background_overlay_opacity" integer DEFAULT 0 NOT NULL,
	"background_blur" integer DEFAULT 0 NOT NULL,
	"grid_columns" integer DEFAULT 6 NOT NULL,
	"theme" text DEFAULT 'glass-dark' NOT NULL,
	"glass_opacity" integer DEFAULT 75 NOT NULL,
	"glass_blur" integer DEFAULT 20 NOT NULL,
	"glass_shadow" integer DEFAULT 30 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "value_interface_options" (
	"id" text PRIMARY KEY NOT NULL,
	"value_interface_id" text NOT NULL,
	"label" text NOT NULL,
	"icon" text NOT NULL,
	"value" integer NOT NULL,
	"sort_order" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "value_interfaces" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"is_public" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "curated_collection_items" ADD CONSTRAINT "curated_collection_items_collection_id_curated_collections_id_fk" FOREIGN KEY ("collection_id") REFERENCES "public"."curated_collections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "curated_collection_items" ADD CONSTRAINT "curated_collection_items_link_id_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."links"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "facet_definitions" ADD CONSTRAINT "facet_definitions_default_value_interface_id_value_interfaces_id_fk" FOREIGN KEY ("default_value_interface_id") REFERENCES "public"."value_interfaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "link_facets" ADD CONSTRAINT "link_facets_link_id_links_id_fk" FOREIGN KEY ("link_id") REFERENCES "public"."links"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "link_facets" ADD CONSTRAINT "link_facets_facet_definition_id_facet_definitions_id_fk" FOREIGN KEY ("facet_definition_id") REFERENCES "public"."facet_definitions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "link_facets" ADD CONSTRAINT "link_facets_value_interface_id_value_interfaces_id_fk" FOREIGN KEY ("value_interface_id") REFERENCES "public"."value_interfaces"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "link_facets" ADD CONSTRAINT "link_facets_target_link_id_links_id_fk" FOREIGN KEY ("target_link_id") REFERENCES "public"."links"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "value_interface_options" ADD CONSTRAINT "value_interface_options_value_interface_id_value_interfaces_id_fk" FOREIGN KEY ("value_interface_id") REFERENCES "public"."value_interfaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "curated_items_collection_idx" ON "curated_collection_items" USING btree ("collection_id");--> statement-breakpoint
CREATE INDEX "curated_items_link_idx" ON "curated_collection_items" USING btree ("link_id");--> statement-breakpoint
CREATE INDEX "curated_collections_user_id_idx" ON "curated_collections" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "domain_favicons_user_id_idx" ON "domain_favicons" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "facet_defs_user_name_idx" ON "facet_definitions" USING btree ("user_id","name");--> statement-breakpoint
CREATE INDEX "facet_defs_user_id_idx" ON "facet_definitions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "link_facets_link_idx" ON "link_facets" USING btree ("link_id");--> statement-breakpoint
CREATE INDEX "link_facets_user_idx" ON "link_facets" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "link_facets_facet_def_idx" ON "link_facets" USING btree ("facet_definition_id");--> statement-breakpoint
CREATE INDEX "link_facets_target_link_idx" ON "link_facets" USING btree ("target_link_id");--> statement-breakpoint
CREATE UNIQUE INDEX "links_user_url_idx" ON "links" USING btree ("user_id","url");--> statement-breakpoint
CREATE INDEX "links_user_id_idx" ON "links" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "links_captured_at_idx" ON "links" USING btree ("captured_at");--> statement-breakpoint
CREATE INDEX "smart_collections_user_id_idx" ON "smart_collections" USING btree ("user_id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_following_pair_idx" ON "user_following" USING btree ("follower_id","following_id");--> statement-breakpoint
CREATE INDEX "user_following_follower_idx" ON "user_following" USING btree ("follower_id");--> statement-breakpoint
CREATE INDEX "user_following_following_idx" ON "user_following" USING btree ("following_id");--> statement-breakpoint
CREATE UNIQUE INDEX "user_settings_user_id_idx" ON "user_settings" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "vi_options_interface_idx" ON "value_interface_options" USING btree ("value_interface_id");--> statement-breakpoint
CREATE INDEX "value_interfaces_user_id_idx" ON "value_interfaces" USING btree ("user_id");