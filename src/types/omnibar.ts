import type { LinkSource } from "./index";

export type SortField =
  | "date_captured"
  | "last_visited"
  | "visit_count"
  | "rating"
  | "title";

export type TextSearchToken = {
  type: "text-search";
  id: string;
  field: "global" | "title" | "url" | "domain" | "tag" | "notes";
  value: string;
  exact: boolean;
  negated: boolean;
};

export type DateFilterToken = {
  type: "date-filter";
  id: string;
  dateField: "captured" | "visited" | "modified";
  label: string;
  after?: string;
  before?: string;
  negated: boolean;
};

export type NumericRangeToken = {
  type: "numeric-range";
  id: string;
  field: "visit_count" | "rating";
  min?: number;
  max?: number;
  negated: boolean;
};

export type SourceFilterToken = {
  type: "source-filter";
  id: string;
  sources: LinkSource[];
  negated: boolean;
};

export type TagFilterToken = {
  type: "tag-filter";
  id: string;
  tags: string[];
  negated: boolean;
  /** "or" joins this pill to an immediately preceding included tag pill; AND otherwise. */
  join?: "or";
};

export type SortToken = {
  type: "sort";
  id: string;
  field: SortField;
  direction: "asc" | "desc";
};

export type ViewSettingToken = {
  type: "view-setting";
  id: string;
  setting: "viewMode" | "size" | "faviconSize";
  value: string;
};

export type RatingFilterToken = {
  type: "rating-filter";
  id: string;
  facetName: string;
  min?: number;
  max?: number;
  negated: boolean;
  displayMode: "5-star" | "10-star" | "binary" | "raw";
};

export type DisplayElement =
  | "all"
  | "favicon"
  | "title"
  | "url"
  | "description"
  | "rating"
  | "dates"
  | "visited"
  | "visits"
  | "source"
  | "tags";

export type DisplayElementsToken = {
  type: "display-elements";
  id: string;
  elements: DisplayElement[];
  only: boolean;
  negated: boolean;
};

export type OmnibarToken =
  | TextSearchToken
  | DateFilterToken
  | NumericRangeToken
  | SourceFilterToken
  | TagFilterToken
  | SortToken
  | ViewSettingToken
  | RatingFilterToken
  | DisplayElementsToken;

export type OmnibarState = {
  tokens: OmnibarToken[];
  inputValue: string;
  focusedTokenIndex: number | null;
};
