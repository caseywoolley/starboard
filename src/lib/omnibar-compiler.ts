import type { OmnibarToken, SortField, DisplayElement } from "@/types/omnibar";
import type { FilterRules, DisplaySettings, LinkSource } from "@/types/index";

const defaultDisplay: DisplaySettings = {
  viewMode: "list",
  showFavicon: true,
  showTitle: true,
  showDescription: false,
  showRating: false,
  showDates: false,
  showVisitCount: false,
  showSource: false,
  showTags: true,
  size: "sm",
};

export function compileTokens(
  tokens: OmnibarToken[]
): { filters: FilterRules; display: DisplaySettings } {
  const filters: FilterRules = {};
  const display: DisplaySettings = { ...defaultDisplay };

  const includedTags: string[] = [];
  const excludedTags: string[] = [];
  const includedSources: LinkSource[] = [];
  const excludedSources: LinkSource[] = [];
  const multiSort: Array<{ field: SortField; direction: "asc" | "desc" }> = [];
  const textQueries: string[] = [];

  for (const token of tokens) {
    switch (token.type) {
      case "text-search":
        textQueries.push(token.value);
        break;
      case "tag-filter":
        if (token.negated) {
          excludedTags.push(...token.tags);
        } else {
          includedTags.push(...token.tags);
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
        if (token.only) {
          display.showFavicon = false;
          display.showTitle = false;
          display.showDescription = false;
          display.showRating = false;
          display.showDates = false;
          display.showVisitCount = false;
          display.showSource = false;
        }
        if (token.elements.includes("all")) {
          display.showFavicon = true;
          display.showTitle = true;
          display.showDescription = true;
          display.showRating = true;
          display.showDates = true;
          display.showVisitCount = true;
          display.showSource = true;
        } else {
          const elMap: Record<DisplayElement, keyof DisplaySettings> = {
            all: "showFavicon", // unreachable, handled above
            favicon: "showFavicon",
            title: "showTitle",
            description: "showDescription",
            rating: "showRating",
            dates: "showDates",
            visits: "showVisitCount",
            source: "showSource",
          };
          for (const el of token.elements) {
            (display as any)[elMap[el]] = !token.negated;
          }
        }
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

  // Assemble final FilterRules
  if (textQueries.length > 0) filters.textQuery = textQueries.join(" ");
  if (includedTags.length > 0) filters.tags = includedTags;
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
