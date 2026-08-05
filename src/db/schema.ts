import { sqliteTable, text, integer, uniqueIndex, index } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";

// ─── Links ───────────────────────────────────────────────────────────────────

export const links = sqliteTable(
  "links",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id").notNull(),
    url: text("url").notNull(),
    title: text("title").notNull(),
    originalTitle: text("original_title"),
    description: text("description"),
    faviconUrl: text("favicon_url"),
    capturedAt: integer("captured_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    lastVisitedAt: integer("last_visited_at", { mode: "timestamp" }),
    lastModifiedAt: integer("last_modified_at", { mode: "timestamp" }),
    visitCount: integer("visit_count").notNull().default(0),
    source: text("source", {
      enum: ["extension", "import_twitter", "import_reddit", "import_starmarks", "manual", "api"],
    }).notNull(),
    extractedContent: text("extracted_content"),
    isPublic: integer("is_public", { mode: "boolean" }).notNull().default(false),
  },
  (table) => [
    uniqueIndex("links_user_url_idx").on(table.userId, table.url),
    index("links_user_id_idx").on(table.userId),
    index("links_captured_at_idx").on(table.capturedAt),
  ]
);

// ─── Facet Definitions ───────────────────────────────────────────────────────

export const facetDefinitions = sqliteTable(
  "facet_definitions",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    type: text("type", {
      enum: ["rating", "tag", "text", "rating_text", "link"],
    }).notNull(),
    defaultValueInterfaceId: text("default_value_interface_id").references(
      () => valueInterfaces.id
    ),
    color: text("color"),
    icon: text("icon"),
    description: text("description"),
    isPublic: integer("is_public", { mode: "boolean" }).notNull().default(false),
    useCount: integer("use_count").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [
    uniqueIndex("facet_defs_user_name_idx").on(table.userId, table.name),
    index("facet_defs_user_id_idx").on(table.userId),
  ]
);

// ─── Value Interfaces ────────────────────────────────────────────────────────

export const valueInterfaces = sqliteTable(
  "value_interfaces",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    isPublic: integer("is_public", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [index("value_interfaces_user_id_idx").on(table.userId)]
);

export const valueInterfaceOptions = sqliteTable(
  "value_interface_options",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    valueInterfaceId: text("value_interface_id")
      .notNull()
      .references(() => valueInterfaces.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    icon: text("icon").notNull(),
    value: integer("value").notNull(),
    sortOrder: integer("sort_order").notNull(),
  },
  (table) => [
    index("vi_options_interface_idx").on(table.valueInterfaceId),
  ]
);

// ─── Link Facets (attachments) ───────────────────────────────────────────────

export const linkFacets = sqliteTable(
  "link_facets",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    linkId: text("link_id")
      .notNull()
      .references(() => links.id, { onDelete: "cascade" }),
    facetDefinitionId: text("facet_definition_id")
      .notNull()
      .references(() => facetDefinitions.id),
    userId: text("user_id").notNull(),
    valueInterfaceId: text("value_interface_id").references(
      () => valueInterfaces.id
    ),
    numericValue: integer("numeric_value"),
    textContent: text("text_content"),
    targetLinkId: text("target_link_id").references(() => links.id),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [
    index("link_facets_link_idx").on(table.linkId),
    index("link_facets_user_idx").on(table.userId),
    index("link_facets_facet_def_idx").on(table.facetDefinitionId),
    index("link_facets_target_link_idx").on(table.targetLinkId),
  ]
);

// ─── Smart Collections ───────────────────────────────────────────────────────

export const smartCollections = sqliteTable(
  "smart_collections",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    filterRules: text("filter_rules", { mode: "json" }).notNull(),
    omnibarTokens: text("omnibar_tokens", { mode: "json" })
      .notNull()
      .default("[]"),
    displaySettings: text("display_settings", { mode: "json" }).notNull().default(
      JSON.stringify({
        viewMode: "icons",
        showFavicon: true,
        showTitle: true,
        showDescription: true,
        showRating: true,
        showDates: true,
        showVisitCount: true,
        showSource: false,
      })
    ),
    layoutPosition: text("layout_position", { mode: "json" }),
    includeFollowing: integer("include_following", { mode: "boolean" })
      .notNull()
      .default(false),
    isPinned: integer("is_pinned", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [index("smart_collections_user_id_idx").on(table.userId)]
);

// ─── User Settings ───────────────────────────────────────────────────────────

export const userSettings = sqliteTable(
  "user_settings",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id").notNull(),
    backgroundImage: text("background_image"),
    // Signed tint: positive = darken with black, negative = lighten with white, 0 = no tint
    backgroundOverlayOpacity: integer("background_overlay_opacity").notNull().default(0),
    // Extra blur on the background image (px)
    backgroundBlur: integer("background_blur").notNull().default(0),
    gridColumns: integer("grid_columns").notNull().default(6),
    theme: text("theme").notNull().default("glass-dark"),
    glassOpacity: integer("glass_opacity").notNull().default(75),
    glassBlur: integer("glass_blur").notNull().default(20),
    glassShadow: integer("glass_shadow").notNull().default(30),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [uniqueIndex("user_settings_user_id_idx").on(table.userId)]
);

// ─── Curated Collections ─────────────────────────────────────────────────────

export const curatedCollections = sqliteTable(
  "curated_collections",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    coverImage: text("cover_image"),
    isPublic: integer("is_public", { mode: "boolean" }).notNull().default(false),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [index("curated_collections_user_id_idx").on(table.userId)]
);

export const curatedCollectionItems = sqliteTable(
  "curated_collection_items",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    collectionId: text("collection_id")
      .notNull()
      .references(() => curatedCollections.id, { onDelete: "cascade" }),
    linkId: text("link_id")
      .notNull()
      .references(() => links.id, { onDelete: "cascade" }),
    sortOrder: integer("sort_order").notNull(),
    note: text("note"),
    addedAt: integer("added_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [
    index("curated_items_collection_idx").on(table.collectionId),
    index("curated_items_link_idx").on(table.linkId),
  ]
);

// ─── Domain Favicons ──────────────────────────────────────────────────────────

export const domainFavicons = sqliteTable(
  "domain_favicons",
  {
    domain: text("domain").primaryKey(),
    userId: text("user_id").notNull(),
    faviconSource: text("favicon_source", {
      enum: ["default", "custom"],
    })
      .notNull()
      .default("default"),
    faviconData: text("favicon_data"),
    lastFetchedAt: integer("last_fetched_at", { mode: "timestamp" }),
    updatedAt: integer("updated_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [index("domain_favicons_user_id_idx").on(table.userId)]
);

// ─── User Following ──────────────────────────────────────────────────────────

export const userFollowing = sqliteTable(
  "user_following",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    followerId: text("follower_id").notNull(),
    followingId: text("following_id").notNull(),
    filterByFacets: text("filter_by_facets", { mode: "json" }),
    createdAt: integer("created_at", { mode: "timestamp" })
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (table) => [
    uniqueIndex("user_following_pair_idx").on(
      table.followerId,
      table.followingId
    ),
    index("user_following_follower_idx").on(table.followerId),
    index("user_following_following_idx").on(table.followingId),
  ]
);
