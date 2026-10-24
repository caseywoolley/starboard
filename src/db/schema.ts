import { pgTable, text, integer, boolean, timestamp, jsonb, uniqueIndex, index } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";

// ─── Links ───────────────────────────────────────────────────────────────────

export const links = pgTable(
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
    capturedAt: timestamp("captured_at", { withTimezone: true, mode: "date" })
      .notNull()
      .default(sql`now()`),
    lastVisitedAt: timestamp("last_visited_at", { withTimezone: true, mode: "date" }),
    lastModifiedAt: timestamp("last_modified_at", { withTimezone: true, mode: "date" }),
    visitCount: integer("visit_count").notNull().default(0),
    source: text("source", {
      enum: ["extension", "import_twitter", "import_reddit", "import_starmarks", "manual", "api"],
    }).notNull(),
    extractedContent: text("extracted_content"),
    isPublic: boolean("is_public").notNull().default(false),
  },
  (table) => [
    uniqueIndex("links_user_url_idx").on(table.userId, table.url),
    index("links_user_id_idx").on(table.userId),
    index("links_captured_at_idx").on(table.capturedAt),
  ]
);

// ─── Facet Definitions ───────────────────────────────────────────────────────

export const facetDefinitions = pgTable(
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
    isPublic: boolean("is_public").notNull().default(false),
    useCount: integer("use_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .default(sql`now()`),
  },
  (table) => [
    uniqueIndex("facet_defs_user_name_idx").on(table.userId, table.name),
    index("facet_defs_user_id_idx").on(table.userId),
  ]
);

// ─── Value Interfaces ────────────────────────────────────────────────────────

export const valueInterfaces = pgTable(
  "value_interfaces",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    isPublic: boolean("is_public").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .default(sql`now()`),
  },
  (table) => [index("value_interfaces_user_id_idx").on(table.userId)]
);

export const valueInterfaceOptions = pgTable(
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

export const linkFacets = pgTable(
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
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .default(sql`now()`),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .default(sql`now()`),
  },
  (table) => [
    index("link_facets_link_idx").on(table.linkId),
    index("link_facets_user_idx").on(table.userId),
    index("link_facets_facet_def_idx").on(table.facetDefinitionId),
    index("link_facets_target_link_idx").on(table.targetLinkId),
    uniqueIndex("link_facets_link_facet_uniq")
      .on(table.linkId, table.facetDefinitionId)
      .where(sql`${table.targetLinkId} IS NULL`),
  ]
);

// ─── Smart Collections ───────────────────────────────────────────────────────

export const smartCollections = pgTable(
  "smart_collections",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    filterRules: jsonb("filter_rules").notNull(),
    omnibarTokens: jsonb("omnibar_tokens").notNull().default(sql`'[]'::jsonb`),
    displaySettings: jsonb("display_settings").notNull().default(
      sql`'{"viewMode":"icons","showFavicon":true,"showTitle":true,"showDescription":true,"showRating":true,"showDates":true,"showVisitCount":true,"showSource":false,"showTags":true}'::jsonb`
    ),
    layoutPosition: jsonb("layout_position"),
    /** Dashboard page (id from user_settings.dashboards); null → first page. */
    dashboardId: text("dashboard_id"),
    includeFollowing: boolean("include_following").notNull().default(false),
    isPinned: boolean("is_pinned").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .default(sql`now()`),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .default(sql`now()`),
  },
  (table) => [index("smart_collections_user_id_idx").on(table.userId)]
);

// ─── User Settings ───────────────────────────────────────────────────────────

export const userSettings = pgTable(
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
    // Color wash over the background image: hex color + 0-100 strength
    backgroundTintColor: text("background_tint_color"),
    backgroundTintStrength: integer("background_tint_strength").notNull().default(0),
    gridColumns: integer("grid_columns").notNull().default(6),
    theme: text("theme").notNull().default("glass-dark"),
    glassOpacity: integer("glass_opacity").notNull().default(75),
    glassBlur: integer("glass_blur").notNull().default(20),
    glassShadow: integer("glass_shadow").notNull().default(30),
    /** Spacing density: 0 = Loose … 4 = Nearly touching. */
    density: integer("density").notNull().default(2),
    /** Ordered dashboard pages [{ id, name }]; null until the legacy board is migrated. */
    dashboards: jsonb("dashboards"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .default(sql`now()`),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .default(sql`now()`),
  },
  (table) => [uniqueIndex("user_settings_user_id_idx").on(table.userId)]
);

// ─── Curated Collections ─────────────────────────────────────────────────────

export const curatedCollections = pgTable(
  "curated_collections",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    description: text("description"),
    coverImage: text("cover_image"),
    isPublic: boolean("is_public").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .default(sql`now()`),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .default(sql`now()`),
  },
  (table) => [index("curated_collections_user_id_idx").on(table.userId)]
);

export const curatedCollectionItems = pgTable(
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
    addedAt: timestamp("added_at", { withTimezone: true, mode: "date" })
      .notNull()
      .default(sql`now()`),
  },
  (table) => [
    index("curated_items_collection_idx").on(table.collectionId),
    index("curated_items_link_idx").on(table.linkId),
  ]
);

// ─── Domain Favicons ──────────────────────────────────────────────────────────

export const domainFavicons = pgTable(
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
    lastFetchedAt: timestamp("last_fetched_at", { withTimezone: true, mode: "date" }),
    updatedAt: timestamp("updated_at", { withTimezone: true, mode: "date" })
      .notNull()
      .default(sql`now()`),
  },
  (table) => [index("domain_favicons_user_id_idx").on(table.userId)]
);

// ─── User Following ──────────────────────────────────────────────────────────

export const userFollowing = pgTable(
  "user_following",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    followerId: text("follower_id").notNull(),
    followingId: text("following_id").notNull(),
    filterByFacets: jsonb("filter_by_facets"),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .default(sql`now()`),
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
// ─── Browser Extension ───────────────────────────────────────────────────────
// Device-code pairing: the extension holds the secret device code, the user
// approves the short user code in a signed-in tab, then the extension claims a
// per-device bearer token. Only SHA-256 hashes of secrets are stored.

export const extensionPairings = pgTable(
  "extension_pairings",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    deviceCodeHash: text("device_code_hash").notNull(),
    userCode: text("user_code").notNull(),
    deviceName: text("device_name").notNull(),
    userId: text("user_id"),
    expiresAt: timestamp("expires_at", { withTimezone: true, mode: "date" }).notNull(),
    approvedAt: timestamp("approved_at", { withTimezone: true, mode: "date" }),
    consumedAt: timestamp("consumed_at", { withTimezone: true, mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .default(sql`now()`),
  },
  (table) => [
    uniqueIndex("extension_pairings_device_code_idx").on(table.deviceCodeHash),
    index("extension_pairings_user_code_idx").on(table.userCode),
  ]
);

export const extensionDevices = pgTable(
  "extension_devices",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true, mode: "date" })
      .notNull()
      .default(sql`now()`),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true, mode: "date" }),
    revokedAt: timestamp("revoked_at", { withTimezone: true, mode: "date" }),
  },
  (table) => [
    uniqueIndex("extension_devices_token_idx").on(table.tokenHash),
    index("extension_devices_user_idx").on(table.userId),
  ]
);

/** Per-device map between a browser bookmark id and a Starboard link. */
export const bookmarkMappings = pgTable(
  "bookmark_mappings",
  {
    deviceId: text("device_id").notNull(),
    browserId: text("browser_id").notNull(),
    userId: text("user_id").notNull(),
    linkId: text("link_id").notNull(),
    syncedAt: timestamp("synced_at", { withTimezone: true, mode: "date" })
      .notNull()
      .default(sql`now()`),
  },
  (table) => [
    uniqueIndex("bookmark_mappings_pk").on(table.deviceId, table.browserId),
    index("bookmark_mappings_link_idx").on(table.linkId),
  ]
);
