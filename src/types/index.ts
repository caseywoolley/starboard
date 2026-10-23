import type { InferSelectModel, InferInsertModel } from "drizzle-orm";
import type {
  links,
  facetDefinitions,
  valueInterfaces,
  valueInterfaceOptions,
  linkFacets,
  smartCollections,
  curatedCollections,
  curatedCollectionItems,
  userFollowing,
  userSettings,
} from "@/db/schema";

export type Link = InferSelectModel<typeof links>;
export type NewLink = InferInsertModel<typeof links>;

export type FacetDefinition = InferSelectModel<typeof facetDefinitions>;
export type NewFacetDefinition = InferInsertModel<typeof facetDefinitions>;

export type ValueInterface = InferSelectModel<typeof valueInterfaces>;
export type NewValueInterface = InferInsertModel<typeof valueInterfaces>;

export type ValueInterfaceOption = InferSelectModel<typeof valueInterfaceOptions>;
export type NewValueInterfaceOption = InferInsertModel<typeof valueInterfaceOptions>;

export type LinkFacet = InferSelectModel<typeof linkFacets>;
export type NewLinkFacet = InferInsertModel<typeof linkFacets>;

export type SmartCollection = InferSelectModel<typeof smartCollections>;
export type NewSmartCollection = InferInsertModel<typeof smartCollections>;

export type CuratedCollection = InferSelectModel<typeof curatedCollections>;
export type NewCuratedCollection = InferInsertModel<typeof curatedCollections>;

export type CuratedCollectionItem = InferSelectModel<typeof curatedCollectionItems>;
export type NewCuratedCollectionItem = InferInsertModel<typeof curatedCollectionItems>;

export type UserFollowing = InferSelectModel<typeof userFollowing>;
export type NewUserFollowing = InferInsertModel<typeof userFollowing>;

export type UserSettings = InferSelectModel<typeof userSettings>;
export type NewUserSettings = InferInsertModel<typeof userSettings>;

export type FacetType = "rating" | "tag" | "text" | "rating_text" | "link";
export type LinkSource = "extension" | "import_twitter" | "import_reddit" | "import_starmarks" | "manual" | "api";
export type SortBy = "date_captured" | "date_rated" | "visit_count" | "random";

export type DisplaySettings = {
  viewMode: "icons" | "list" | "cards" | "masonry";
  showFavicon: boolean;
  showTitle: boolean;
  showDescription: boolean;
  showRating: boolean;
  showDates: boolean;
  showVisitCount: boolean;
  showSource: boolean;
  showTags: boolean;
  showUrl?: boolean;
  /** Last-visited date; `showDates` is the date added. */
  showLastVisited?: boolean;
  size?: "sm" | "md" | "lg";
  /** @deprecated Use size instead */
  faviconSize?: "sm" | "md" | "lg";
  theme?: "dark" | "light";
  opacity?: number;
};

export function getSize(ds: DisplaySettings): "sm" | "md" | "lg" {
  return ds.size ?? ds.faviconSize ?? "sm";
}

export type FilterRules = {
  textQuery?: string;
  /** Field-scoped text filters (AND-combined). `notes` matches description. */
  textFilters?: { field: "title" | "url" | "domain" | "notes"; value: string }[];
  /** Matches links having ANY of these tags. Ignored when `tagGroups` is set. */
  tags?: string[];
  /** Every group must match; within a group ANY tag matches (AND of ORs). */
  tagGroups?: string[][];
  ratingFilters?: { facetName: string; min?: number; max?: number }[];
  sources?: LinkSource[];
  dateFilters?: {
    capturedAfter?: string;
    capturedBefore?: string;
    visitedAfter?: string;
    lastModifiedAfter?: string;
  };
  visitCount?: { min?: number; max?: number };
  sort?: {
    field: "date_captured" | "last_visited" | "visit_count" | "rating" | "title";
    direction: "asc" | "desc";
  };
  excludedTags?: string[];
  excludedSources?: LinkSource[];
  multiSort?: Array<{ field: "date_captured" | "last_visited" | "visit_count" | "rating" | "title"; direction: "asc" | "desc" }>;
};

export type LayoutPosition = {
  x: number;
  y: number;
  w: number;
  h: number;
};
