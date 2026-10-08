import type { DisplayElement, OmnibarToken, SortField } from "@/types/omnibar";
import type { DisplaySettings } from "@/types";

export type ViewSettingKey = "viewMode" | "size";

/** Replace the view/size token for `setting` (the last one always wins when compiled). */
export function withViewSetting(tokens: OmnibarToken[], setting: ViewSettingKey, value: string, id = crypto.randomUUID()): OmnibarToken[] {
  const matches = (t: OmnibarToken) =>
    t.type === "view-setting" && (setting === "size" ? t.setting !== "viewMode" : t.setting === "viewMode");
  return [...tokens.filter((t) => !matches(t)), { type: "view-setting", id, setting, value }];
}

/** Link details the Show menu can toggle, in menu order. */
export const SHOW_FIELDS: Array<{ element: Exclude<DisplayElement, "all">; key: keyof DisplaySettings; label: string }> = [
  { element: "favicon", key: "showFavicon", label: "Favicon" },
  { element: "title", key: "showTitle", label: "Name / title" },
  { element: "url", key: "showUrl", label: "Domain / URL" },
  { element: "description", key: "showDescription", label: "Description" },
  { element: "tags", key: "showTags", label: "Tags" },
  { element: "rating", key: "showRating", label: "Rating" },
  { element: "dates", key: "showDates", label: "Date added" },
  { element: "visited", key: "showLastVisited", label: "Date visited" },
  { element: "visits", key: "showVisitCount", label: "Visit count" },
  { element: "source", key: "showSource", label: "Source" },
];

export function shownElements(display: DisplaySettings): Array<Exclude<DisplayElement, "all">> {
  return SHOW_FIELDS.filter((f) => !!display[f.key]).map((f) => f.element);
}

/**
 * Replace every show/hide token with one `show` token listing exactly `elements`,
 * so the compiled display matches the Show menu's checkboxes.
 */
export function withShownElements(tokens: OmnibarToken[], elements: DisplayElement[], id = crypto.randomUUID()): OmnibarToken[] {
  const rest = tokens.filter((t) => t.type !== "display-elements");
  const ordered = SHOW_FIELDS.map((f) => f.element).filter((e) => elements.includes(e));
  // An empty show-set compiles to "everything off", which the layout renders as favicon-only.
  return [...rest, { type: "display-elements", id, elements: ordered.length ? ordered : ["favicon"], only: false, negated: false }];
}

export type SortChoice = { field: SortField; direction: "asc" | "desc" };

/** Sort-by menu options, with the direction each one starts in and how each direction reads. */
export const SORT_OPTIONS: Array<{ field: SortField; label: string; initial: "asc" | "desc"; desc: string; asc: string }> = [
  { field: "date_captured", label: "Date added", initial: "desc", desc: "Newest first", asc: "Oldest first" },
  { field: "last_visited", label: "Last visited", initial: "desc", desc: "Most recent first", asc: "Least recent first" },
  { field: "title", label: "Title", initial: "asc", desc: "Z to A", asc: "A to Z" },
  { field: "visit_count", label: "Visit count", initial: "desc", desc: "Most visits first", asc: "Fewest visits first" },
  { field: "rating", label: "Rating", initial: "desc", desc: "Highest first", asc: "Lowest first" },
];

/** Matches the search default when no sort is chosen. */
export const DEFAULT_SORT: SortChoice = { field: "date_captured", direction: "desc" };

/** The sort the results use: the first sort token wins, as in the compiler. */
export function currentSort(tokens: OmnibarToken[]): SortChoice {
  const t = tokens.find((x) => x.type === "sort");
  return t?.type === "sort" ? { field: t.field, direction: t.direction } : DEFAULT_SORT;
}

/** Replace every sort token with a single one for `sort`. */
export function withSort(tokens: OmnibarToken[], sort: SortChoice, id = crypto.randomUUID()): OmnibarToken[] {
  return [...tokens.filter((t) => t.type !== "sort"), { type: "sort", id, field: sort.field, direction: sort.direction }];
}

/** Tokens that the Show / Sort menus and view toggles control (never rendered as pills). */
export function isDisplayControlToken(t: OmnibarToken): boolean {
  return t.type === "view-setting" || t.type === "display-elements" || t.type === "sort";
}
