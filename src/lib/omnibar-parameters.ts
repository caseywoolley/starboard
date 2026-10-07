import type { OmnibarToken } from "@/types/omnibar";

export type OmnibarParamValueType = "enum" | "text" | "date" | "numeric";

export type OmnibarParamOption = { value: string; label: string };

export type OmnibarParam = {
  key: string;
  label: string;
  aliases: string[];
  valueType: OmnibarParamValueType;
  options?: OmnibarParamOption[];
  restrict: boolean;
  allowMultiple: boolean;
  category: "display" | "filter" | "sort";
  suggest?: "tags" | "domains";
  placeholder: string;
};

const ELEMENT_OPTIONS: OmnibarParamOption[] = [
  { value: "favicon", label: "Favicon" },
  { value: "title", label: "Title" },
  { value: "url", label: "URL" },
  { value: "description", label: "Description" },
  { value: "rating", label: "Rating" },
  { value: "dates", label: "Date added" },
  { value: "visited", label: "Date visited" },
  { value: "visits", label: "Visits" },
  { value: "source", label: "Source" },
  { value: "tags", label: "Tags" },
  { value: "all", label: "All" },
];

const DATE_OPTIONS: OmnibarParamOption[] = [
  { value: "last week", label: "Last week" },
  { value: "yesterday", label: "Yesterday" },
  { value: "today", label: "Today" },
  { value: "last month", label: "Last month" },
];

export const OMNIBAR_PARAMS: OmnibarParam[] = [
  { key: "show", label: "Show", aliases: ["display"], valueType: "enum", options: ELEMENT_OPTIONS, restrict: true, allowMultiple: true, category: "display", placeholder: "element..." },
  { key: "hide", label: "Hide", aliases: [], valueType: "enum", options: ELEMENT_OPTIONS, restrict: true, allowMultiple: true, category: "display", placeholder: "element..." },
  { key: "sort", label: "Sort", aliases: ["order"], valueType: "enum", options: [
      { value: "date", label: "Date added" },
      { value: "visited", label: "Last visited" },
      { value: "title", label: "Title" },
      { value: "visits", label: "Visit count" },
      { value: "rating", label: "Rating" },
    ], restrict: true, allowMultiple: false, category: "sort", placeholder: "field..." },
  { key: "view", label: "View", aliases: ["layout"], valueType: "enum", options: [
      { value: "list", label: "List" },
      { value: "grid", label: "Grid" },
      { value: "cards", label: "Cards" },
      { value: "masonry", label: "Masonry" },
      { value: "youtube", label: "YouTube" },
      { value: "twitter", label: "Twitter" },
    ], restrict: true, allowMultiple: false, category: "display", placeholder: "layout..." },
  { key: "size", label: "Size", aliases: [], valueType: "enum", options: [
      { value: "sm", label: "Small" },
      { value: "md", label: "Medium" },
      { value: "lg", label: "Large" },
    ], restrict: true, allowMultiple: false, category: "display", placeholder: "size..." },
  { key: "source", label: "Source", aliases: [], valueType: "enum", options: [
      { value: "manual", label: "Manual" },
      { value: "api", label: "API" },
      { value: "extension", label: "Extension" },
      { value: "import_twitter", label: "Twitter import" },
      { value: "import_reddit", label: "Reddit import" },
      { value: "import_starmarks", label: "Starmarks import" },
    ], restrict: true, allowMultiple: true, category: "filter", placeholder: "source..." },
  { key: "tag", label: "Tag", aliases: ["tags"], valueType: "text", restrict: false, allowMultiple: true, category: "filter", suggest: "tags", placeholder: "tag name..." },
  { key: "domain", label: "Domain", aliases: ["site"], valueType: "text", restrict: false, allowMultiple: false, category: "filter", suggest: "domains", placeholder: "domain..." },
  { key: "title", label: "Title", aliases: [], valueType: "text", restrict: false, allowMultiple: false, category: "filter", placeholder: "title text..." },
  { key: "url", label: "URL", aliases: ["link"], valueType: "text", restrict: false, allowMultiple: false, category: "filter", placeholder: "url text..." },
  { key: "notes", label: "Notes", aliases: ["note"], valueType: "text", restrict: false, allowMultiple: false, category: "filter", placeholder: "notes text..." },
  { key: "added", label: "Added", aliases: ["captured"], valueType: "date", options: DATE_OPTIONS, restrict: false, allowMultiple: false, category: "filter", placeholder: "e.g. last week" },
  { key: "visited", label: "Visited", aliases: [], valueType: "date", options: DATE_OPTIONS, restrict: false, allowMultiple: false, category: "filter", placeholder: "e.g. yesterday" },
  { key: "modified", label: "Modified", aliases: [], valueType: "date", options: DATE_OPTIONS, restrict: false, allowMultiple: false, category: "filter", placeholder: "e.g. last month" },
  { key: "visits", label: "Visit count", aliases: ["views"], valueType: "numeric", options: [
      { value: "5+", label: "5 or more" },
      { value: "10+", label: "10 or more" },
      { value: "0", label: "Never visited" },
    ], restrict: false, allowMultiple: false, category: "filter", placeholder: "e.g. 5+" },
  { key: "rating", label: "Rating", aliases: ["stars"], valueType: "numeric", options: [
      { value: "5", label: "5 stars" },
      { value: "4+", label: "4 or more" },
      { value: "3+", label: "3 or more" },
    ], restrict: false, allowMultiple: false, category: "filter", placeholder: "e.g. 4+" },
];

export function findParamByKey(input: string): OmnibarParam | undefined {
  const q = input.trim().toLowerCase();
  return OMNIBAR_PARAMS.find((p) => p.key === q || p.aliases.includes(q));
}

export function getKeySuggestions(prefix: string): OmnibarParam[] {
  const q = prefix.trim().toLowerCase();
  if (!q) return OMNIBAR_PARAMS;
  // 0 = name starts with the query, 1 = a word in the label does, 2 = contains it.
  const rank = (p: OmnibarParam) => {
    const names = [p.key, p.label.toLowerCase(), ...p.aliases];
    if (names.some((n) => n.startsWith(q))) return 0;
    if (names.some((n) => n.split(/\s+/).some((w) => w.startsWith(q)))) return 1;
    if (names.some((n) => n.includes(q))) return 2;
    return -1;
  };
  const ranked = OMNIBAR_PARAMS.map((p, i) => ({ p, i, r: rank(p) })).filter((x) => x.r >= 0);
  // The dropdown groups by category, so order categories by their best match:
  // index 0 is then both the best suggestion and the top row on screen.
  const best: Record<string, number> = {};
  for (const x of ranked) best[x.p.category] = Math.min(best[x.p.category] ?? 9, x.r);
  const CAT = { display: 0, filter: 1, sort: 2 } as const;
  return ranked
    .sort((a, b) =>
      best[a.p.category] - best[b.p.category] || CAT[a.p.category] - CAT[b.p.category] || a.r - b.r || a.i - b.i)
    .map((x) => x.p);
}

export type ValueSuggestion = { param: OmnibarParam; option: OmnibarParamOption };

/** Cap per key so a library with thousands of tags still renders instantly. */
const VALUE_SUGGESTION_LIMIT = 50;

/**
 * Filter values matching what the user is typing. Plain text searches every
 * filter's values ("re" -> Tag: react, Domain: reddit.com, Source: Reddit
 * import); `key:partial` lists that key's values, all of them when empty.
 * Values match anywhere, labels on word starts (so "re" skips "5 or more");
 * prefix matches rank before ones that merely contain the query.
 */
export function getValueSuggestions(
  input: string,
  dynamic?: (param: OmnibarParam, query: string) => OmnibarParamOption[],
): ValueSuggestion[] {
  const colon = input.indexOf(":");
  const keyed = colon > 0 ? findParamByKey(input.slice(0, colon)) : undefined;
  if (colon > 0 && !keyed) return [];
  const q = (keyed ? input.slice(colon + 1) : input).trim().toLowerCase();
  if (!keyed && !q) return [];
  const params = keyed ? [keyed] : OMNIBAR_PARAMS.filter((p) => p.category === "filter");

  const out: Array<ValueSuggestion & { rank: number }> = [];
  for (const param of params) {
    const options = param.suggest ? (dynamic?.(param, q) ?? []) : (param.options ?? []);
    let n = 0;
    for (const option of options) {
      const value = option.value.toLowerCase();
      const label = option.label.toLowerCase();
      const labelHit = label.startsWith(q) || label.split(/\s+/).some((w) => w.startsWith(q));
      if (q && !value.includes(q) && !labelHit) continue;
      out.push({ param, option, rank: !q || value.startsWith(q) || labelHit ? 0 : 1 });
      if (++n >= VALUE_SUGGESTION_LIMIT) break;
    }
  }
  return out.sort((a, b) => a.rank - b.rank).map(({ param, option }) => ({ param, option }));
}

// ---------------------------------------------------------------------------
// Adapter: (key, value) <-> OmnibarToken
// ---------------------------------------------------------------------------

import type {
  DisplayElement,
  DisplayElementsToken,
  SortToken,
  SortField,
  ViewSettingToken,
  SourceFilterToken,
  TagFilterToken,
  TextSearchToken,
  DateFilterToken,
  NumericRangeToken,
  RatingFilterToken,
} from "@/types/omnibar";
import type { LinkSource } from "@/types/index";
import { parseDateExpression } from "./omnibar-nlp";

const SORT_FIELD_MAP: Record<string, SortField> = {
  date: "date_captured",
  visited: "last_visited",
  title: "title",
  visits: "visit_count",
  rating: "rating",
};
const SORT_VALUE_MAP: Record<SortField, string> = {
  date_captured: "date",
  title: "title",
  visit_count: "visits",
  rating: "rating",
  last_visited: "visited",
};

const VIEW_VALUE_MAP: Record<string, string> = {
  list: "list",
  grid: "cards",
  cards: "cards",
  masonry: "masonry",
  youtube: "youtube",
  twitter: "twitter",
};

const DATE_FIELD_MAP: Record<string, DateFilterToken["dateField"]> = {
  added: "captured",
  visited: "visited",
  modified: "modified",
};
const DATE_KEY_MAP: Record<DateFilterToken["dateField"], string> = {
  captured: "added",
  visited: "visited",
  modified: "modified",
};

function splitValues(value: string): string[] {
  return value
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export function paramToToken(param: OmnibarParam, rawValue: string): OmnibarToken | null {
  const value = rawValue.trim();
  if (!value) return null;
  const id = crypto.randomUUID();

  switch (param.key) {
    case "show":
    case "hide": {
      const parts = splitValues(value).map((v) => v.toLowerCase());
      const valid: DisplayElement[] = ["all", "favicon", "title", "url", "description", "rating", "dates", "visited", "visits", "source", "tags"];
      const elements = parts.filter((p): p is DisplayElement => valid.includes(p as DisplayElement));
      if (elements.length === 0) return null;
      const token: DisplayElementsToken = {
        type: "display-elements", id, elements, only: false, negated: param.key === "hide",
      };
      return token;
    }
    case "sort": {
      const field = SORT_FIELD_MAP[value.toLowerCase()];
      if (!field) return null;
      const token: SortToken = { type: "sort", id, field, direction: "desc" };
      return token;
    }
    case "view": {
      const mapped = VIEW_VALUE_MAP[value.toLowerCase()];
      if (!mapped) return null;
      const token: ViewSettingToken = { type: "view-setting", id, setting: "viewMode", value: mapped };
      return token;
    }
    case "size": {
      const v = value.toLowerCase();
      if (!["sm", "md", "lg"].includes(v)) return null;
      const token: ViewSettingToken = { type: "view-setting", id, setting: "size", value: v };
      return token;
    }
    case "source": {
      const sources = splitValues(value).map((s) => s.toLowerCase()) as LinkSource[];
      if (sources.length === 0) return null;
      const token: SourceFilterToken = { type: "source-filter", id, sources, negated: false };
      return token;
    }
    case "tag": {
      const tags = splitValues(value);
      if (tags.length === 0) return null;
      const token: TagFilterToken = { type: "tag-filter", id, tags, negated: false };
      return token;
    }
    case "domain":
    case "title":
    case "url":
    case "notes": {
      const token: TextSearchToken = {
        type: "text-search", id, field: param.key as TextSearchToken["field"], value, exact: false, negated: false,
      };
      return token;
    }
    case "added":
    case "visited":
    case "modified": {
      const parsed = parseDateExpression(value);
      if (!parsed) return null;
      const token: DateFilterToken = {
        type: "date-filter", id, dateField: DATE_FIELD_MAP[param.key], label: parsed.label,
        ...(parsed.after && { after: parsed.after }),
        ...(parsed.before && { before: parsed.before }),
        negated: false,
      };
      return token;
    }
    case "visits": {
      const raw = value;
      let min: number | undefined;
      let max: number | undefined;
      const range = raw.match(/^(\d+)\s*-\s*(\d+)$/);
      if (range) { min = parseInt(range[1], 10); max = parseInt(range[2], 10); }
      else if (raw.endsWith("+")) { min = parseInt(raw.slice(0, -1), 10); }
      else if (raw.startsWith(">")) { min = parseInt(raw.slice(1), 10) + 1; }
      else if (raw.startsWith("<")) { max = parseInt(raw.slice(1), 10) - 1; }
      else {
        const n = parseInt(raw, 10);
        if (Number.isNaN(n)) return null;
        min = n; max = n;
      }
      if (min === undefined && max === undefined) return null;
      const token: NumericRangeToken = {
        type: "numeric-range", id, field: "visit_count",
        ...(min !== undefined && { min }),
        ...(max !== undefined && { max }),
        negated: false,
      };
      return token;
    }
    case "rating": {
      const raw = value;
      let min: number | undefined;
      let max: number | undefined;
      const range = raw.match(/^(\d+)\s*-\s*(\d+)$/);
      if (range) { min = parseInt(range[1], 10); max = parseInt(range[2], 10); }
      else if (raw.endsWith("+")) { min = parseInt(raw.slice(0, -1), 10); }
      else {
        const n = parseInt(raw, 10);
        if (Number.isNaN(n)) return null;
        min = n; max = n;
      }
      if (min === undefined && max === undefined) return null;
      const token: RatingFilterToken = {
        type: "rating-filter", id, facetName: "rating",
        ...(min !== undefined && { min }),
        ...(max !== undefined && { max }),
        negated: false, displayMode: "5-star",
      };
      return token;
    }
    default:
      return null;
  }
}

export function tokenToParam(token: OmnibarToken): { key: string; value: string } | null {
  switch (token.type) {
    case "display-elements":
      return { key: token.negated ? "hide" : "show", value: token.elements.join(", ") };
    case "sort":
      return { key: "sort", value: SORT_VALUE_MAP[token.field] };
    case "view-setting":
      return token.setting === "viewMode"
        ? { key: "view", value: token.value }
        : { key: "size", value: token.value };
    case "source-filter":
      return { key: "source", value: token.sources.join(", ") };
    case "tag-filter":
      return { key: "tag", value: token.tags.join(", ") };
    case "text-search":
      return token.field === "global"
        ? null
        : { key: token.field, value: token.value };
    case "date-filter":
      return { key: DATE_KEY_MAP[token.dateField], value: token.label };
    case "numeric-range": {
      if (token.min !== undefined && token.max === undefined) return { key: "visits", value: `${token.min}+` };
      if (token.min !== undefined && token.max !== undefined && token.min === token.max) return { key: "visits", value: `${token.min}` };
      if (token.max !== undefined) return { key: "visits", value: `<${token.max + 1}` };
      return { key: "visits", value: "" };
    }
    case "rating-filter": {
      if (token.min !== undefined && token.max === undefined) return { key: "rating", value: `${token.min}+` };
      if (token.min !== undefined && token.max !== undefined && token.min === token.max) return { key: "rating", value: `${token.min}` };
      if (token.min !== undefined && token.max !== undefined) return { key: "rating", value: `${token.min}-${token.max}` };
      return { key: "rating", value: "" };
    }
    default:
      return null;
  }
}
