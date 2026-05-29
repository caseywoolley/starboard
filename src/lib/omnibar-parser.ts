import type {
  OmnibarToken,
  TextSearchToken,
  DateFilterToken,
  NumericRangeToken,
  TagFilterToken,
  SortToken,
  ViewSettingToken,
  SortField,
  SourceFilterToken,
  DisplayElementsToken,
  DisplayElement,
} from "@/types/omnibar";
import type { LinkSource } from "@/types/index";
import { parseDateExpression } from "./omnibar-nlp";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type MatchResult = { token: OmnibarToken; consumed: string } | null;

// ---------------------------------------------------------------------------
// Valid LinkSource values (used to validate source:xxx tokens)
// ---------------------------------------------------------------------------

const VALID_SOURCES: LinkSource[] = [
  "extension",
  "import_twitter",
  "import_reddit",
  "import_starmarks",
  "manual",
  "api",
];

// ---------------------------------------------------------------------------
// Matchers — each takes the remaining input and returns a match or null
// ---------------------------------------------------------------------------

function matchViewCommand(input: string): MatchResult {
  // View mode: "list view", "grid view", "cards view", etc.
  const viewModeRe =
    /(list|grid|cards?|masonry|youtube|twitter|x)\s*view/i;
  const vmMatch = input.match(viewModeRe);
  if (vmMatch) {
    let mode = vmMatch[1].toLowerCase();
    // Normalize aliases
    if (mode === "card") mode = "cards";
    if (mode === "x") mode = "twitter";

    const token: ViewSettingToken = {
      type: "view-setting",
      id: crypto.randomUUID(),
      setting: "viewMode",
      value: mode,
    };
    return { token, consumed: vmMatch[0] };
  }

  // Favicon size: "size sm", "favicon size md", "size: lg"
  const sizeRe = /(favicon\s*)?size\s*:?\s*(sm|md|lg)/i;
  const sizeMatch = input.match(sizeRe);
  if (sizeMatch) {
    const token: ViewSettingToken = {
      type: "view-setting",
      id: crypto.randomUUID(),
      setting: "faviconSize",
      value: sizeMatch[2].toLowerCase(),
    };
    return { token, consumed: sizeMatch[0] };
  }

  return null;
}

function matchSortCommand(input: string): MatchResult {
  const re =
    /sort\s*(?:by\s*)?(date\s*(?:added)?|title|visit\s*count|visits?|rating|last\s*visited)\s*(asc|desc)?/i;
  const m = input.match(re);
  if (!m) return null;

  const rawField = m[1].toLowerCase().trim();
  const rawDir = m[2]?.toLowerCase() as "asc" | "desc" | undefined;

  const fieldMap: Record<string, SortField> = {
    date: "date_captured",
    "date added": "date_captured",
    title: "title",
    "visit count": "visit_count",
    visits: "visit_count",
    visit: "visit_count",
    rating: "rating",
    "last visited": "last_visited",
  };

  const field = fieldMap[rawField];
  if (!field) return null;

  const token: SortToken = {
    type: "sort",
    id: crypto.randomUUID(),
    field,
    direction: rawDir ?? "desc",
  };
  return { token, consumed: m[0] };
}

function matchFieldValue(input: string): MatchResult {
  const re = /(?:^|\s)(domain|tag|title|url|notes|source):(\S+)/i;
  const m = input.match(re);
  if (!m) return null;

  const field = m[1].toLowerCase();
  const value = m[2];

  // The consumed string is the full match (may include leading whitespace)
  const consumed = m[0];

  if (field === "tag") {
    const token: TagFilterToken = {
      type: "tag-filter",
      id: crypto.randomUUID(),
      tags: [value],
      negated: false,
    };
    return { token, consumed };
  }

  if (field === "source") {
    if (!VALID_SOURCES.includes(value as LinkSource)) return null;
    const token: SourceFilterToken = {
      type: "source-filter",
      id: crypto.randomUUID(),
      sources: [value as LinkSource],
      negated: false,
    };
    return { token, consumed };
  }

  // domain, title, url, notes -> TextSearchToken
  const textField = field as TextSearchToken["field"];
  const token: TextSearchToken = {
    type: "text-search",
    id: crypto.randomUUID(),
    field: textField,
    value,
    exact: false,
    negated: false,
  };
  return { token, consumed };
}

function matchNumericRange(input: string): MatchResult {
  const re =
    /(?:visit\s*count|views?)\s*:?\s*([<>]?\d+[+\-]?(?:\s*-\s*\d+)?)/i;
  const m = input.match(re);
  if (!m) return null;

  const raw = m[1].trim();
  let min: number | undefined;
  let max: number | undefined;

  // Range: "10-20"
  const rangeMatch = raw.match(/^(\d+)\s*-\s*(\d+)$/);
  if (rangeMatch) {
    min = parseInt(rangeMatch[1], 10);
    max = parseInt(rangeMatch[2], 10);
  }
  // Greater than: ">10"
  else if (raw.startsWith(">")) {
    min = parseInt(raw.slice(1), 10) + 1;
  }
  // Less than: "<100"
  else if (raw.startsWith("<")) {
    max = parseInt(raw.slice(1), 10) - 1;
  }
  // Min with plus: "5+"
  else if (raw.endsWith("+")) {
    min = parseInt(raw.slice(0, -1), 10);
  }
  // Min with minus (upper bound): "100-" (treat as max)
  else if (raw.endsWith("-")) {
    max = parseInt(raw.slice(0, -1), 10);
  }
  // Plain number — exact match
  else {
    const n = parseInt(raw, 10);
    min = n;
    max = n;
  }

  const token: NumericRangeToken = {
    type: "numeric-range",
    id: crypto.randomUUID(),
    field: "visit_count",
    ...(min !== undefined && { min }),
    ...(max !== undefined && { max }),
    negated: false,
  };
  return { token, consumed: m[0] };
}

function matchDateNLP(input: string): MatchResult {
  const re = /(?:added|visited|modified)\s+(.+)/i;
  const m = input.match(re);
  if (!m) return null;

  const keyword = m[0].split(/\s/)[0].toLowerCase();
  const dateFieldMap: Record<string, DateFilterToken["dateField"]> = {
    added: "captured",
    visited: "visited",
    modified: "modified",
  };
  const dateField = dateFieldMap[keyword];
  if (!dateField) return null;

  const expr = m[1];
  const parsed = parseDateExpression(expr);
  if (!parsed) return null;

  const token: DateFilterToken = {
    type: "date-filter",
    id: crypto.randomUUID(),
    dateField,
    label: parsed.label,
    ...(parsed.after && { after: parsed.after }),
    ...(parsed.before && { before: parsed.before }),
    negated: false,
  };
  return { token, consumed: m[0] };
}

function matchExactPhrase(input: string): MatchResult {
  const re = /"([^"]+)"/;
  const m = input.match(re);
  if (!m) return null;

  const token: TextSearchToken = {
    type: "text-search",
    id: crypto.randomUUID(),
    field: "global",
    value: m[1],
    exact: true,
    negated: false,
  };
  return { token, consumed: m[0] };
}

function matchShowCommand(input: string): MatchResult {
  const re = /^show\s+(.+)/i;
  const m = input.match(re);
  if (!m) return null;

  const raw = m[1].trim();
  let only = false;

  // Check for "only" modifier
  let elementsStr = raw;
  if (/only$/i.test(raw)) {
    only = true;
    elementsStr = raw.replace(/\s+only$/i, "").trim();
  }

  // Split by " and " or commas with optional "and"
  const parts = elementsStr
    .split(/\s*,\s*|(?:\s+and\s+)/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const elementMap: Record<string, DisplayElement> = {
    all: "all",
    everything: "all",
    favicon: "favicon",
    icon: "favicon",
    title: "title",
    description: "description",
    desc: "description",
    rating: "rating",
    ratings: "rating",
    dates: "dates",
    date: "dates",
    visits: "visits",
    "visit count": "visits",
    count: "visits",
    source: "source",
    sources: "source",
  };

  const elements: DisplayElement[] = [];
  for (const part of parts) {
    const mapped = elementMap[part];
    if (mapped && !elements.includes(mapped)) {
      elements.push(mapped);
    }
  }

  if (elements.length === 0) return null;

  const token: DisplayElementsToken = {
    type: "display-elements",
    id: crypto.randomUUID(),
    elements,
    only,
    negated: false,
  };
  return { token, consumed: m[0] };
}

function matchHideCommand(input: string): MatchResult {
  const re = /^hide\s+(.+)/i;
  const m = input.match(re);
  if (!m) return null;

  const raw = m[1].trim();
  let only = false;

  let elementsStr = raw;
  if (/only$/i.test(raw)) {
    only = true;
    elementsStr = raw.replace(/\s+only$/i, "").trim();
  }

  const parts = elementsStr
    .split(/\s*,\s*|(?:\s+and\s+)/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

  const elementMap: Record<string, DisplayElement> = {
    all: "all",
    everything: "all",
    favicon: "favicon",
    icon: "favicon",
    title: "title",
    description: "description",
    desc: "description",
    rating: "rating",
    ratings: "rating",
    dates: "dates",
    date: "dates",
    visits: "visits",
    "visit count": "visits",
    count: "visits",
    source: "source",
    sources: "source",
  };

  const elements: DisplayElement[] = [];
  for (const part of parts) {
    const mapped = elementMap[part];
    if (mapped && !elements.includes(mapped)) {
      elements.push(mapped);
    }
  }

  if (elements.length === 0) return null;

  const token: DisplayElementsToken = {
    type: "display-elements",
    id: crypto.randomUUID(),
    elements,
    only,
    negated: true,
  };
  return { token, consumed: m[0] };
}

// ---------------------------------------------------------------------------
// Main parser
// ---------------------------------------------------------------------------

const matchers = [
  matchViewCommand,
  matchShowCommand,
  matchHideCommand,
  matchSortCommand,
  matchFieldValue,
  matchNumericRange,
  matchDateNLP,
  matchExactPhrase,
];

export function parseInput(
  raw: string,
  existingTokens: OmnibarToken[]
): { tokens: OmnibarToken[]; remainingText: string } {
  const newTokens: OmnibarToken[] = [];
  let remaining = raw;

  // Run matchers repeatedly until no more matches are found.
  // Each pass tries matchers in priority order and consumes the first match.
  let matched = true;
  while (matched) {
    matched = false;
    for (const matcher of matchers) {
      const result = matcher(remaining);
      if (result) {
        newTokens.push(result.token);
        remaining = remaining.replace(result.consumed, "");
        remaining = remaining.replace(/\s+/g, " ").trim();
        matched = true;
        break; // restart from highest-priority matcher
      }
    }
  }

  // Fallback: if there's still non-whitespace text, create a global search token
  const leftover = remaining.trim();
  if (leftover.length > 0) {
    newTokens.push({
      type: "text-search",
      id: crypto.randomUUID(),
      field: "global",
      value: leftover,
      exact: false,
      negated: false,
    } satisfies TextSearchToken);
    remaining = "";
  }

  return {
    tokens: [...existingTokens, ...newTokens],
    remainingText: remaining.trim(),
  };
}
