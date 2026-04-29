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

export type FacetType = "rating" | "tag" | "text" | "rating_text" | "link";
export type LinkSource = "extension" | "import_twitter" | "import_reddit" | "manual" | "api";
export type SortBy = "date_captured" | "date_rated" | "visit_count" | "random";
