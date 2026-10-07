import type {
  DateFilterToken,
  NumericRangeToken,
  OmnibarToken,
  RatingFilterToken,
  SortField,
  SortToken,
  SourceFilterToken,
  TagFilterToken,
  TextSearchToken,
  ViewSettingToken,
} from "@/types/omnibar";
import { parseDateExpression } from "./omnibar-nlp";

/**
 * Natural-language search: pulls structured filters out of free text so
 * "react links 4+ stars from last week sorted by newest" becomes pills for
 * rating, date and sort, with "react" left as the text search.
 *
 * Each rule consumes the words it understood; whatever is left is plain text.
 * Filler words are only dropped when something structured was found, so a
 * plain query ("tv show") is never rewritten.
 */

type Hit = { at: number; token: OmnibarToken };

const id = () => crypto.randomUUID();
const tag = (tags: string[], negated = false): TagFilterToken => ({ type: "tag-filter", id: id(), tags, negated });
const sort = (field: SortField, direction: "asc" | "desc"): SortToken => ({ type: "sort", id: id(), field, direction });
const rating = (min?: number, max?: number): RatingFilterToken => ({
  type: "rating-filter", id: id(), facetName: "rating", negated: false, displayMode: "5-star",
  ...(min !== undefined && { min }), ...(max !== undefined && { max }),
});
const visits = (min?: number, max?: number): NumericRangeToken => ({
  type: "numeric-range", id: id(), field: "visit_count", negated: false,
  ...(min !== undefined && { min }), ...(max !== undefined && { max }),
});
const view = (setting: "viewMode" | "size", value: string): ViewSettingToken => ({ type: "view-setting", id: id(), setting, value });

const DATE_PHRASE =
  "(?:(?:in\\s+the\\s+)?(?:past|last)\\s+(?:\\d+\\s+)?(?:days?|weeks?|months?|years?)|this\\s+(?:week|month|year)|yesterday|today|(?:before|after|since|in|during)\\s+\\d{4})";
const SIZE_WORDS: Record<string, string> = { small: "sm", compact: "sm", tiny: "sm", medium: "md", large: "lg", big: "lg" };
const VIEW_WORDS: Record<string, string> = { list: "list", row: "list", rows: "list", card: "cards", cards: "cards", grid: "cards", tile: "cards", tiles: "cards", masonry: "masonry" };
const SORT_WORDS: Record<string, [SortField, "asc" | "desc"]> = {
  date: ["date_captured", "desc"], added: ["date_captured", "desc"], newest: ["date_captured", "desc"], oldest: ["date_captured", "asc"],
  title: ["title", "asc"], name: ["title", "asc"], visits: ["visit_count", "desc"], popularity: ["visit_count", "desc"],
  rating: ["rating", "desc"], stars: ["rating", "desc"], "last visited": ["last_visited", "desc"], "recently visited": ["last_visited", "desc"],
};
const SOURCES: Record<string, SourceFilterToken["sources"][number]> = {
  reddit: "import_reddit", twitter: "import_twitter", starmarks: "import_starmarks", extension: "extension", "the extension": "extension",
};
const TLD = "com|org|net|io|dev|app|ai|co|so|gg|tv|me|edu|gov|xyz|fm|rs|sh|news|blog|uk|de";
const FILLER = /\b(?:show\s+me|show|find|get|give\s+me|links?|bookmarks?|sites?|pages?|stuff|things|my|all|with|that\s+i|that|i|which|are|were|is|and|the|from|on|in|at|by|of|first|saved|added|only)\b/gi;

type Rule = { re: RegExp; make: (m: RegExpExecArray) => OmnibarToken | null };

const RULES: Rule[] = [
  // tags
  { re: /(?:^|\s)(?:-#|not\s+#|without\s+#|not\s+tagged\s+)([\w-]+)/g, make: (m) => tag([m[1]], true) },
  { re: /\btagged\s+([\w-]+(?:\s*(?:,|\bor\b)\s*[\w-]+)*)/g, make: (m) => tag(m[1].split(/\s*(?:,|\bor\b)\s*/).filter(Boolean)) },
  { re: /(?:^|\s)#([\w-]+)/g, make: (m) => tag([m[1]]) },
  // visits (before dates: "never visited" is not a visited-date)
  { re: /\b(?:never\s+(?:visited|opened)|unvisited|unread|not\s+visited)\b/g, make: () => visits(0, 0) },
  { re: /\b(?:visited\s+)?(\d+)\s*\+\s*(?:visits|times)\b|\b(?:visited\s+)?(?:at\s+least|more\s+than)\s+(\d+)\s+(?:visits|times)\b/g,
    make: (m) => visits(m[1] ? Number(m[1]) : Number(m[2]) + (/more/.test(m[0]) ? 1 : 0)) },
  // sort (before ratings: "top rated" is a sort, "4+ stars" a filter)
  { re: /\b(?:sort(?:ed)?|order(?:ed)?)\s+by\s+(date|added|newest|oldest|title|name|visits|popularity|rating|stars|last\s+visited|recently\s+visited)\b/g,
    make: (m) => { const s = SORT_WORDS[m[1].replace(/\s+/g, " ")]; return s ? sort(s[0], s[1]) : null; } },
  { re: /\brecently\s+visited\b/g, make: () => sort("last_visited", "desc") },
  { re: /\b(?:newest|latest|most\s+recent|recent)(?:\s+first)?\b/g, make: () => sort("date_captured", "desc") },
  { re: /\boldest(?:\s+first)?\b/g, make: () => sort("date_captured", "asc") },
  { re: /\b(?:most\s+visited|most\s+popular|popular)\b/g, make: () => sort("visit_count", "desc") },
  { re: /\b(?:top[\s-]rated|highest[\s-]rated|best)\b/g, make: () => sort("rating", "desc") },
  { re: /\b(?:alphabetical(?:ly)?|a\s*-\s*z|a\s+to\s+z)\b/g, make: () => sort("title", "asc") },
  // rating
  { re: /\b(?:unrated|not\s+rated|no\s+rating)\b/g, make: () => rating(0, 0) },
  { re: /\b(?:at\s+least|min(?:imum)?)\s+([1-5])\s*stars?\b|\b([1-5])\s*\+\s*stars?\b|\b([1-5])\s*stars?\s*(?:and\s+up|or\s+more|\+)/g,
    make: (m) => rating(Number(m[1] ?? m[2] ?? m[3])) },
  { re: /\brated\s+([1-5])\s*(\+)?(?:\s*stars?)?/g, make: (m) => (m[2] ? rating(Number(m[1])) : rating(Number(m[1]), Number(m[1]))) },
  { re: /\b([1-5])\s*[-–]\s*([1-5])\s*stars?\b/g, make: (m) => rating(Number(m[1]), Number(m[2])) },
  { re: /\b([1-5])\s*stars?\b/g, make: (m) => rating(Number(m[1]), Number(m[1])) },
  // dates (optionally scoped to a date field)
  { re: new RegExp(`\\b(?:(added|saved|captured|visited|opened|modified|edited)\\s+)?(${DATE_PHRASE})\\b`, "g"),
    make: (m) => {
      const parsed = parseDateExpression(m[2].replace(/^in\s+the\s+/, ""));
      if (!parsed) return null;
      const field = m[1] === "visited" || m[1] === "opened" ? "visited" : m[1] === "modified" || m[1] === "edited" ? "modified" : "captured";
      const token: DateFilterToken = {
        type: "date-filter", id: id(), dateField: field, label: parsed.label, negated: false,
        ...(parsed.after && { after: parsed.after }), ...(parsed.before && { before: parsed.before }),
      };
      return token;
    } },
  // view + size
  { re: /\b(?:as|in)\s+(?:a\s+)?(?:(small|compact|tiny|medium|large|big)\s+)?(list|rows?|cards?|grid|tiles?|masonry)(?:\s+view)?\b/g,
    make: (m) => view("viewMode", VIEW_WORDS[m[2]]) },
  // source
  { re: /\b(?:imported\s+from|via|saved\s+(?:from|with))\s+(reddit|twitter|starmarks|the\s+extension|extension)\b/g,
    make: (m) => ({ type: "source-filter", id: id(), sources: [SOURCES[m[1].replace(/\s+/g, " ")]], negated: false }) },
  // domain
  { re: new RegExp(`\\b(?:(?:from|on|at)\\s+)?((?:[a-z0-9-]+\\.)+(?:${TLD}))\\b`, "g"),
    make: (m) => ({ type: "text-search", id: id(), field: "domain", value: m[1].replace(/^www\./, ""), exact: false, negated: false }) },
];

export function parseNaturalLanguage(input: string): { tokens: OmnibarToken[]; rest: string } {
  let text = input.toLowerCase();
  const hits: Hit[] = [];
  const blank = (start: number, len: number) => { text = text.slice(0, start) + " ".repeat(len) + text.slice(start + len); };

  for (const rule of RULES) {
    rule.re.lastIndex = 0;
    const found: Array<{ at: number; len: number; token: OmnibarToken }> = [];
    let m: RegExpExecArray | null;
    while ((m = rule.re.exec(text))) {
      const token = rule.make(m);
      if (token) found.push({ at: m.index, len: m[0].length, token });
      if (m[0].length === 0) rule.re.lastIndex++;
    }
    for (const f of found) {
      hits.push({ at: f.at, token: f.token });
      // A size word inside a view phrase ("as large cards") becomes its own pill.
      if (f.token.type === "view-setting") {
        const size = input.toLowerCase().slice(f.at, f.at + f.len).match(/\b(small|compact|tiny|medium|large|big)\b/);
        if (size) hits.push({ at: f.at + 0.5, token: view("size", SIZE_WORDS[size[1]]) });
      }
      blank(f.at, f.len);
    }
  }

  hits.sort((a, b) => a.at - b.at);
  // Keep the case the user typed for whatever stays as free text.
  let rest = Array.from(text, (ch, i) => (ch === " " && input[i] !== " " ? " " : input[i] ?? "")).join("");
  if (hits.length > 0) rest = rest.replace(FILLER, (w) => " ".repeat(w.length));
  rest = rest.replace(/\s+/g, " ").trim();
  return { tokens: hits.map((h) => h.token), rest };
}

/** Free text → tokens: structured pills first, leftover words as one text search. */
export function naturalTokens(input: string): OmnibarToken[] {
  const { tokens, rest } = parseNaturalLanguage(input);
  if (!rest) return tokens;
  const text: TextSearchToken = { type: "text-search", id: id(), field: "global", value: rest, exact: false, negated: false };
  return [...tokens, text];
}
