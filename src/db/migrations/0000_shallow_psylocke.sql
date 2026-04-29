CREATE TABLE `curated_collection_items` (
	`id` text PRIMARY KEY NOT NULL,
	`collection_id` text NOT NULL,
	`link_id` text NOT NULL,
	`sort_order` integer NOT NULL,
	`note` text,
	`added_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`collection_id`) REFERENCES `curated_collections`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`link_id`) REFERENCES `links`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `curated_items_collection_idx` ON `curated_collection_items` (`collection_id`);--> statement-breakpoint
CREATE INDEX `curated_items_link_idx` ON `curated_collection_items` (`link_id`);--> statement-breakpoint
CREATE TABLE `curated_collections` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`cover_image` text,
	`is_public` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `curated_collections_user_id_idx` ON `curated_collections` (`user_id`);--> statement-breakpoint
CREATE TABLE `facet_definitions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`default_value_interface_id` text,
	`color` text,
	`icon` text,
	`description` text,
	`is_public` integer DEFAULT false NOT NULL,
	`use_count` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`default_value_interface_id`) REFERENCES `value_interfaces`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `facet_defs_user_name_idx` ON `facet_definitions` (`user_id`,`name`);--> statement-breakpoint
CREATE INDEX `facet_defs_user_id_idx` ON `facet_definitions` (`user_id`);--> statement-breakpoint
CREATE TABLE `link_facets` (
	`id` text PRIMARY KEY NOT NULL,
	`link_id` text NOT NULL,
	`facet_definition_id` text NOT NULL,
	`user_id` text NOT NULL,
	`value_interface_id` text,
	`numeric_value` integer,
	`text_content` text,
	`target_link_id` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL,
	FOREIGN KEY (`link_id`) REFERENCES `links`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`facet_definition_id`) REFERENCES `facet_definitions`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`value_interface_id`) REFERENCES `value_interfaces`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`target_link_id`) REFERENCES `links`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `link_facets_link_idx` ON `link_facets` (`link_id`);--> statement-breakpoint
CREATE INDEX `link_facets_user_idx` ON `link_facets` (`user_id`);--> statement-breakpoint
CREATE INDEX `link_facets_facet_def_idx` ON `link_facets` (`facet_definition_id`);--> statement-breakpoint
CREATE INDEX `link_facets_target_link_idx` ON `link_facets` (`target_link_id`);--> statement-breakpoint
CREATE TABLE `links` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`url` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`favicon_url` text,
	`captured_at` integer DEFAULT (unixepoch()) NOT NULL,
	`last_visited_at` integer,
	`last_modified_at` integer,
	`visit_count` integer DEFAULT 0 NOT NULL,
	`source` text NOT NULL,
	`extracted_content` text,
	`is_public` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `links_user_url_idx` ON `links` (`user_id`,`url`);--> statement-breakpoint
CREATE INDEX `links_user_id_idx` ON `links` (`user_id`);--> statement-breakpoint
CREATE INDEX `links_captured_at_idx` ON `links` (`captured_at`);--> statement-breakpoint
CREATE TABLE `smart_collections` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`filter_rules` text NOT NULL,
	`sort_by` text DEFAULT 'date_captured' NOT NULL,
	`include_following` integer DEFAULT false NOT NULL,
	`is_pinned` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL,
	`updated_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `smart_collections_user_id_idx` ON `smart_collections` (`user_id`);--> statement-breakpoint
CREATE TABLE `user_following` (
	`id` text PRIMARY KEY NOT NULL,
	`follower_id` text NOT NULL,
	`following_id` text NOT NULL,
	`filter_by_facets` text,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_following_pair_idx` ON `user_following` (`follower_id`,`following_id`);--> statement-breakpoint
CREATE INDEX `user_following_follower_idx` ON `user_following` (`follower_id`);--> statement-breakpoint
CREATE INDEX `user_following_following_idx` ON `user_following` (`following_id`);--> statement-breakpoint
CREATE TABLE `value_interface_options` (
	`id` text PRIMARY KEY NOT NULL,
	`value_interface_id` text NOT NULL,
	`label` text NOT NULL,
	`icon` text NOT NULL,
	`value` integer NOT NULL,
	`sort_order` integer NOT NULL,
	FOREIGN KEY (`value_interface_id`) REFERENCES `value_interfaces`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `vi_options_interface_idx` ON `value_interface_options` (`value_interface_id`);--> statement-breakpoint
CREATE TABLE `value_interfaces` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`is_public` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (unixepoch()) NOT NULL
);
--> statement-breakpoint
CREATE INDEX `value_interfaces_user_id_idx` ON `value_interfaces` (`user_id`);