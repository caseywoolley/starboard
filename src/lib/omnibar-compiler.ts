import type { OmnibarToken, SortField, DisplayElement, DisplayElementsToken } from "@/types/omnibar";
import type { FilterRules, DisplaySettings, LinkSource } from "@/types/index";
import { DEFAULT_DISPLAY_SETTINGS } from "@/lib/display-defaults";
import { isDisplayControlToken } from "@/lib/display-tokens";

// Maps each addressable display element to its DisplaySettings flag.
// `all` is handled specially and not part of this map.
const DISPLAY_ELEMENT_KEYS: Record<Exclude<DisplayElement, "all">, keyof DisplaySettings> = {
  favicon: "showFavicon",
  title: "showTitle",
  url: "showUrl",
  description: "showDescription",
  rating: "showRating",
  dates: "showDates",
  visited: "showLastVisited",
  visits: "showVisitCount",
  source: "showSource",
  tags: "showTags",
};
const ALL_DISPLAY_ELEMENT_KEYS = Object.values(DISPLAY_ELEMENT_KEYS);

/**
 * Resolve display-element visibility from `show`/`hide` tokens.
 *
 * - `show` is ADDITIVE from nothing: the presence of ANY show token blanks all
 *   elements first, then enables only what was explicitly shown. So `show
 *   favicon` => favicon only; adding `show title` => favicon + title.
 * - `hide` is SUBTRACTIVE: it removes elements from the base set, where the
 *   base is the show-set (if any show tokens exist) or the default set.
 * - With neither, the defaults are left untouched.
 */
function applyDisplayElements(display: DisplaySettings, tokens: OmnibarToken[]): void {
  const elementTokens = tokens.filter(
    (t): t is DisplayElementsToken => t.type === "display-elements",
  );
  if (elementTokens.length === 0) return;

  const showTokens = elementTokens.filter((t) => !t.negated);
  const hideTokens = elementTokens.filter((t) => t.negated);

  const setAll = (value: boolean) => {
    for (const key of ALL_DISPLAY_ELEMENT_KEYS) (display as Record<string, unknown>)[key] = value;
  };
  const setElements = (els: DisplayElement[], value: boolean) => {
    if (els.includes("all")) { setAll(value); return; }
    for (const el of els) {
      const key = DISPLAY_ELEMENT_KEYS[el as Exclude<DisplayElement, "all">];
      if (key) (display as Record<string, unknown>)[key] = value;
    }
  };

  // Build the base: blank slate when showing, otherwise keep the defaults.
  if (showTokens.length > 0) {
    setAll(false);
    for (const tok of showTokens) setElements(tok.elements, true);
  }
  // Subtract hides last so they apply to either the show-set or the defaults.
  for (const tok of hideTokens) setElements(tok.elements, false);
}

/** Whether an AND/OR choice exists between `token` and the pill before it. */
export function canJoinOr(prev: OmnibarToken | undefined, token: OmnibarToken): boolean {
  return (
    prev?.type === "tag-filter" && !prev.negated &&
    token.type === "tag-filter" && !token.negated
  );
}

export function compileTokens(
  tokens: OmnibarToken[]
): { filters: FilterRules; display: DisplaySettings } {
  const filters: FilterRules = {};
  const display: DisplaySettings = { ...DEFAULT_DISPLAY_SETTINGS };

  const includedTags: string[] = [];
  const excludedTags: string[] = [];
  const includedSources: LinkSource[] = [];
  const excludedSources: LinkSource[] = [];
  const multiSort: Array<{ field: SortField; direction: "asc" | "desc" }> = [];
  const textQueries: string[] = [];

  const tagGroups: string[][] = [];
  // View/show settings render as controls rather than pills, so they never sit
  // "between" two pills for AND/OR purposes.
  let prevPill: OmnibarToken | undefined;

  for (const token of tokens) {
    const prev = prevPill;
    if (!isDisplayControlToken(token)) prevPill = token;
    switch (token.type) {
      case "text-search":
        if (token.field === "global") {
          textQueries.push(token.value);
        } else {
          if (!filters.textFilters) filters.textFilters = [];
          const field = token.field === "tag" ? null : token.field; // tags handled elsewhere
          if (field) filters.textFilters.push({ field, value: token.value });
        }
        break;
      case "tag-filter":
        if (token.negated) {
          excludedTags.push(...token.tags);
        } else {
          includedTags.push(...token.tags);
          if (canJoinOr(prev, token) && token.join === "or") {
            tagGroups[tagGroups.length - 1].push(...token.tags);
          } else {
            tagGroups.push([...token.tags]);
          }
        }
        break;
      case "source-filter":
        if (token.negated) {
          excludedSources.push(...token.sources);
        } else {
          includedSources.push(...token.sources);
        }
        break;
      case "date-filter":
        if (!filters.dateFilters) filters.dateFilters = {};
        if (token.dateField === "captured") {
          if (token.after) filters.dateFilters.capturedAfter = token.after;
          if (token.before) filters.dateFilters.capturedBefore = token.before;
        } else if (token.dateField === "visited") {
          if (token.after) filters.dateFilters.visitedAfter = token.after;
        } else if (token.dateField === "modified") {
          if (token.after) filters.dateFilters.lastModifiedAfter = token.after;
        }
        break;
      case "numeric-range":
        if (token.field === "visit_count") {
          filters.visitCount = {};
          if (token.min !== undefined) filters.visitCount.min = token.min;
          if (token.max !== undefined) filters.visitCount.max = token.max;
        }
        break;
      case "rating-filter":
        if (!filters.ratingFilters) filters.ratingFilters = [];
        filters.ratingFilters.push({
          facetName: token.facetName,
          ...(token.min !== undefined && { min: token.min }),
          ...(token.max !== undefined && { max: token.max }),
        });
        break;
      case "display-elements":
        // Handled in a dedicated pass after the loop (applyDisplayElements),
        // so show/hide ordering and additive/subtractive semantics are correct.
        break;
      case "sort":
        multiSort.push({ field: token.field, direction: token.direction });
        break;
      case "view-setting":
        if (token.setting === "viewMode") {
          display.viewMode = token.value as DisplaySettings["viewMode"];
        } else if (token.setting === "size" || token.setting === "faviconSize") {
          display.size = token.value as DisplaySettings["size"];
        }
        break;
    }
  }

  // Resolve show/hide visibility (additive show from nothing, subtractive hide).
  applyDisplayElements(display, tokens);

  // Assemble final FilterRules
  if (textQueries.length > 0) filters.textQuery = textQueries.join(" ");
  if (includedTags.length > 0) filters.tags = includedTags;
  if (tagGroups.length > 1) filters.tagGroups = tagGroups;
  if (excludedTags.length > 0) filters.excludedTags = excludedTags;
  if (includedSources.length > 0) filters.sources = includedSources;
  if (excludedSources.length > 0) filters.excludedSources = excludedSources;
  if (multiSort.length > 0) {
    filters.multiSort = multiSort;
    // Backward compat: also set single sort to the first entry
    filters.sort = multiSort[0];
  }

  return { filters, display };
}
