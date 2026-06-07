# Omnibar Key/Value Searchbox Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rework the Omnibar so the user first picks a key (e.g. `show`) from a single flat autocomplete dropdown, then supplies a value (e.g. `favicon`) in an inline pill input, with all display/filter/sort elements collecting as pills in the one search box.

**Architecture:** Keep the data engine untouched (`OmnibarToken`, `compileTokens()`, `searchLinks()`). Add a parameter registry (`omnibar-parameters.ts`) plus a `(key,value)`<->token adapter. Rebuild only the input layer: a flat key dropdown, two-part editable pills, and the orchestrator edit-state machine. Delete the 3-section panel.

**Tech Stack:** Next.js 16, React 19, TypeScript, @dnd-kit, chrono-node, Vitest (added in Task 1).

**Spec:** `docs/superpowers/specs/2026-06-06-omnibar-key-value-searchbox-design.md`

---

## File Structure

- **New:** `src/lib/omnibar-parameters.ts` — registry + `paramToToken` / `tokenToParam` + suggestion helpers. Pure logic, unit-tested.
- **New:** `src/lib/omnibar-parameters.test.ts` — adapter round-trip tests.
- **New:** `src/lib/omnibar-parser.test.ts` — trimmed-parser tests.
- **New:** `vitest.config.ts` — test runner config.
- **Rewrite:** `src/components/omnibar/omnibar-autocomplete.tsx` — flat key dropdown + value dropdown components + key/value suggestion matching.
- **Rewrite:** `src/components/omnibar/omnibar-pill.tsx` — two-part editable pill (label + inline value input).
- **Rewrite:** `src/components/omnibar/omnibar.tsx` — key->value edit state machine; remove section grouping/DnD/3-section panel.
- **Trim:** `src/lib/omnibar-parser.ts` — reduce to free-text + `key:value` shorthand (delegates field mapping to the registry).
- **Delete:** `src/components/omnibar/omnibar-section.tsx`.
- **Reuse unchanged:** `omnibar-compiler.ts`, `omnibar-nlp.ts`, `omnibar-input.tsx`, `types/omnibar.ts`, `starboard-db.ts`, `page.tsx` (the `onChange`/`onTokensChange` contract is preserved).

**TDD policy:** Pure logic (registry adapter + parser) is built test-first with Vitest. UI components (dropdown, pill, orchestrator) are verified with `npx tsc --noEmit`, `npm run lint`, and a manual dev smoke test, since no component test harness exists and adding one (jsdom + RTL) is out of scope.

---

### Task 1: Add Vitest test runner

**Files:**
- Create: `vitest.config.ts`
- Modify: `package.json` (scripts + devDependencies)

- [ ] **Step 1: Install vitest**

Run: `npm install -D vitest@^2`
Expected: vitest added to devDependencies, exit 0.

- [ ] **Step 2: Create vitest config**

Create `vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";
import { resolve } from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
  resolve: {
    alias: {
      "@": resolve(__dirname, "src"),
    },
  },
});
```

- [ ] **Step 3: Add test script**

In `package.json` `scripts`, add:

```json
"test": "vitest run",
"test:watch": "vitest"
```

- [ ] **Step 4: Add a smoke test to confirm wiring**

Create `src/lib/omnibar-parameters.test.ts`:

```ts
import { describe, it, expect } from "vitest";

describe("vitest wiring", () => {
  it("runs", () => {
    expect(1 + 1).toBe(2);
  });
});
```

- [ ] **Step 5: Run tests**

Run: `npm test`
Expected: 1 passing test.

- [ ] **Step 6: Commit**

```bash
git add vitest.config.ts package.json package-lock.json src/lib/omnibar-parameters.test.ts
git commit -m "test: add vitest runner"
```

---

### Task 2: Parameter registry types and data

**Files:**
- Create: `src/lib/omnibar-parameters.ts`

- [ ] **Step 1: Write the registry types and data**

Create `src/lib/omnibar-parameters.ts`:

```ts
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
  { value: "description", label: "Description" },
  { value: "rating", label: "Rating" },
  { value: "dates", label: "Dates" },
  { value: "visits", label: "Visits" },
  { value: "source", label: "Source" },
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
];

export function findParamByKey(input: string): OmnibarParam | undefined {
  const q = input.trim().toLowerCase();
  return OMNIBAR_PARAMS.find(
    (p) => p.key === q || p.aliases.includes(q)
  );
}

export function getKeySuggestions(prefix: string): OmnibarParam[] {
  const q = prefix.trim().toLowerCase();
  if (!q) return OMNIBAR_PARAMS;
  return OMNIBAR_PARAMS.filter(
    (p) =>
      p.key.includes(q) ||
      p.label.toLowerCase().includes(q) ||
      p.aliases.some((a) => a.includes(q))
  );
}

// paramToToken / tokenToParam are added in Task 3.
```

- [ ] **Step 2: Verify it typechecks**

Run: `npx tsc --noEmit`
Expected: no errors from `omnibar-parameters.ts`.

- [ ] **Step 3: Commit**

```bash
git add src/lib/omnibar-parameters.ts
git commit -m "feat: add omnibar parameter registry"
```

---

### Task 3: paramToToken / tokenToParam adapter (TDD)

**Files:**
- Modify: `src/lib/omnibar-parameters.ts`
- Test: `src/lib/omnibar-parameters.test.ts`

- [ ] **Step 1: Write the failing tests**

Replace the contents of `src/lib/omnibar-parameters.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { paramToToken, tokenToParam, findParamByKey } from "./omnibar-parameters";

function param(key: string) {
  const p = findParamByKey(key);
  if (!p) throw new Error(`no param ${key}`);
  return p;
}

describe("paramToToken", () => {
  it("show -> display-elements (not negated)", () => {
    const t = paramToToken(param("show"), "favicon, title");
    expect(t).toMatchObject({ type: "display-elements", elements: ["favicon", "title"], negated: false, only: false });
  });

  it("hide -> display-elements (negated)", () => {
    const t = paramToToken(param("hide"), "rating");
    expect(t).toMatchObject({ type: "display-elements", elements: ["rating"], negated: true });
  });

  it("show all -> elements includes all", () => {
    const t = paramToToken(param("show"), "all");
    expect(t).toMatchObject({ type: "display-elements", elements: ["all"] });
  });

  it("sort -> sort token desc by default with mapped field", () => {
    const t = paramToToken(param("sort"), "visits");
    expect(t).toMatchObject({ type: "sort", field: "visit_count", direction: "desc" });
  });

  it("view grid -> viewMode cards", () => {
    const t = paramToToken(param("view"), "grid");
    expect(t).toMatchObject({ type: "view-setting", setting: "viewMode", value: "cards" });
  });

  it("size -> view-setting size", () => {
    const t = paramToToken(param("size"), "lg");
    expect(t).toMatchObject({ type: "view-setting", setting: "size", value: "lg" });
  });

  it("source multi -> source-filter", () => {
    const t = paramToToken(param("source"), "manual, api");
    expect(t).toMatchObject({ type: "source-filter", sources: ["manual", "api"], negated: false });
  });

  it("tag multi -> tag-filter", () => {
    const t = paramToToken(param("tag"), "react, ai");
    expect(t).toMatchObject({ type: "tag-filter", tags: ["react", "ai"], negated: false });
  });

  it("domain -> text-search field domain", () => {
    const t = paramToToken(param("domain"), "github.com");
    expect(t).toMatchObject({ type: "text-search", field: "domain", value: "github.com" });
  });

  it("added last week -> date-filter captured with after", () => {
    const t = paramToToken(param("added"), "last week");
    expect(t).toMatchObject({ type: "date-filter", dateField: "captured" });
    expect((t as any).after).toBeTruthy();
  });

  it("visits 5+ -> numeric-range min 5", () => {
    const t = paramToToken(param("visits"), "5+");
    expect(t).toMatchObject({ type: "numeric-range", field: "visit_count", min: 5 });
  });

  it("returns null for empty value", () => {
    expect(paramToToken(param("tag"), "  ")).toBeNull();
  });

  it("returns null for restricted enum with invalid value", () => {
    expect(paramToToken(param("size"), "huge")).toBeNull();
  });
});

describe("tokenToParam round-trip", () => {
  it("tag round-trips", () => {
    const t = paramToToken(param("tag"), "react, ai");
    const back = tokenToParam(t!);
    expect(back).toEqual({ key: "tag", value: "react, ai" });
  });

  it("sort round-trips to mapped value", () => {
    const t = paramToToken(param("sort"), "visits");
    const back = tokenToParam(t!);
    expect(back).toEqual({ key: "sort", value: "visits" });
  });

  it("view cards round-trips to cards", () => {
    const t = paramToToken(param("view"), "cards");
    const back = tokenToParam(t!);
    expect(back).toEqual({ key: "view", value: "cards" });
  });

  it("show round-trips", () => {
    const t = paramToToken(param("show"), "favicon, title");
    const back = tokenToParam(t!);
    expect(back).toEqual({ key: "show", value: "favicon, title" });
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test`
Expected: FAIL — `paramToToken`/`tokenToParam` not exported.

- [ ] **Step 3: Implement the adapter**

Append to `src/lib/omnibar-parameters.ts`:

```ts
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
} from "@/types/omnibar";
import type { LinkSource } from "@/types/index";
import { parseDateExpression } from "./omnibar-nlp";

const SORT_FIELD_MAP: Record<string, SortField> = {
  date: "date_captured",
  title: "title",
  visits: "visit_count",
  rating: "rating",
};
const SORT_VALUE_MAP: Record<SortField, string> = {
  date_captured: "date",
  title: "title",
  visit_count: "visits",
  rating: "rating",
  last_visited: "visits",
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
      const valid: DisplayElement[] = ["all", "favicon", "title", "description", "rating", "dates", "visits", "source"];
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
    default:
      return null;
  }
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test`
Expected: all tests in `omnibar-parameters.test.ts` PASS.

- [ ] **Step 5: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 6: Commit**

```bash
git add src/lib/omnibar-parameters.ts src/lib/omnibar-parameters.test.ts
git commit -m "feat: add omnibar param<->token adapter"
```

---

### Task 4: Trim the parser to free-text + key:value shorthand (TDD)

**Files:**
- Modify: `src/lib/omnibar-parser.ts`
- Test: `src/lib/omnibar-parser.test.ts`

- [ ] **Step 1: Write the failing tests**

Create `src/lib/omnibar-parser.test.ts`:

```ts
import { describe, it, expect } from "vitest";
import { parseInput } from "./omnibar-parser";

describe("parseInput", () => {
  it("plain text becomes a global text-search token", () => {
    const { tokens, remainingText } = parseInput("hello world", []);
    expect(remainingText).toBe("");
    expect(tokens).toHaveLength(1);
    expect(tokens[0]).toMatchObject({ type: "text-search", field: "global", value: "hello world" });
  });

  it("tag:react shorthand becomes a tag-filter", () => {
    const { tokens } = parseInput("tag:react", []);
    expect(tokens[0]).toMatchObject({ type: "tag-filter", tags: ["react"] });
  });

  it("domain:github.com shorthand becomes a text-search domain token", () => {
    const { tokens } = parseInput("domain:github.com", []);
    expect(tokens[0]).toMatchObject({ type: "text-search", field: "domain", value: "github.com" });
  });

  it("size:lg shorthand becomes a view-setting", () => {
    const { tokens } = parseInput("size:lg", []);
    expect(tokens[0]).toMatchObject({ type: "view-setting", setting: "size", value: "lg" });
  });

  it("unknown:thing falls through to global text", () => {
    const { tokens } = parseInput("unknown:thing", []);
    expect(tokens[0]).toMatchObject({ type: "text-search", field: "global", value: "unknown:thing" });
  });

  it("appends to existing tokens", () => {
    const existing = parseInput("tag:react", []).tokens;
    const { tokens } = parseInput("hello", existing);
    expect(tokens).toHaveLength(2);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `npm test -- omnibar-parser`
Expected: FAIL — `size:lg` currently does not parse via `key:value`, and NL matchers may produce different results.

- [ ] **Step 3: Rewrite the parser**

Replace the entire contents of `src/lib/omnibar-parser.ts`:

```ts
import type { OmnibarToken, TextSearchToken } from "@/types/omnibar";
import { findParamByKey, paramToToken } from "./omnibar-parameters";

// key:value shorthand, e.g. tag:react, size:lg, domain:github.com
const KEY_VALUE_RE = /^(\w+):(.+)$/;

export function parseInput(
  raw: string,
  existingTokens: OmnibarToken[]
): { tokens: OmnibarToken[]; remainingText: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { tokens: existingTokens, remainingText: "" };

  const kv = trimmed.match(KEY_VALUE_RE);
  if (kv) {
    const param = findParamByKey(kv[1]);
    if (param) {
      const token = paramToToken(param, kv[2]);
      if (token) {
        return { tokens: [...existingTokens, token], remainingText: "" };
      }
    }
  }

  const token: TextSearchToken = {
    type: "text-search",
    id: crypto.randomUUID(),
    field: "global",
    value: trimmed,
    exact: false,
    negated: false,
  };
  return { tokens: [...existingTokens, token], remainingText: "" };
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `npm test -- omnibar-parser`
Expected: all parser tests PASS.

- [ ] **Step 5: Typecheck (expect orchestrator/autocomplete breakage, noted for later tasks)**

Run: `npx tsc --noEmit`
Expected: errors ONLY in `omnibar.tsx` / `omnibar-autocomplete.tsx` (they still import removed exports). These are fixed in Tasks 5-7. No errors in `omnibar-parser.ts` or `omnibar-parameters.ts`.

- [ ] **Step 6: Commit**

```bash
git add src/lib/omnibar-parser.ts src/lib/omnibar-parser.test.ts
git commit -m "refactor: trim omnibar parser to free-text + key:value shorthand"
```

---

### Task 5: Rebuild autocomplete as flat key dropdown + value dropdown

**Files:**
- Rewrite: `src/components/omnibar/omnibar-autocomplete.tsx`

This replaces `ALL_SUGGESTIONS` / section bucketing with two dropdown components driven by the registry.

- [ ] **Step 1: Replace the file**

Replace the entire contents of `src/components/omnibar/omnibar-autocomplete.tsx`:

```tsx
"use client";

import type { OmnibarParam, OmnibarParamOption } from "@/lib/omnibar-parameters";

type GlassStyle = {
  isLight: boolean;
  contentBg: string;
  border: string;
  text: string;
  textSecondary: string;
  textMuted?: string;
  blur?: number;
  shadow?: string;
};

function panelStyle(glass?: GlassStyle): React.CSSProperties {
  return {
    background: glass?.contentBg ?? "rgba(11,14,20,0.95)",
    backdropFilter: glass ? `blur(${glass.blur ?? 16}px)` : "blur(16px)",
    WebkitBackdropFilter: glass ? `blur(${glass.blur ?? 16}px)` : "blur(16px)",
    borderColor: glass?.border ?? "rgba(255,255,255,0.1)",
    boxShadow: glass?.shadow,
  };
}

// ---- Key dropdown ----

type KeyDropdownProps = {
  options: OmnibarParam[];
  selectedIndex: number;
  onSelect: (param: OmnibarParam) => void;
  onHover: (index: number) => void;
  glassStyle?: GlassStyle;
};

export function OmnibarKeyDropdown({ options, selectedIndex, onSelect, onHover, glassStyle }: KeyDropdownProps) {
  if (options.length === 0) return null;
  return (
    <div className="absolute left-0 right-0 z-50 mt-1 rounded-xl overflow-hidden border" style={panelStyle(glassStyle)}>
      <div className="py-1 max-h-[280px] overflow-y-auto">
        {options.map((opt, i) => (
          <button
            key={opt.key}
            type="button"
            className="w-full flex items-center gap-3 px-3 py-2 text-left transition-colors"
            style={{
              background: i === selectedIndex ? (glassStyle?.isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)") : "transparent",
              color: glassStyle?.text ?? "#e2e8f0",
            }}
            onMouseDown={(e) => { e.preventDefault(); onSelect(opt); }}
            onMouseEnter={() => onHover(i)}
          >
            <span className="text-[12px] font-semibold shrink-0">{opt.label}</span>
            <span className="text-[10px] uppercase tracking-wider ml-auto shrink-0" style={{ color: glassStyle?.isLight ? "rgba(0,0,0,0.3)" : "rgba(255,255,255,0.25)" }}>
              {opt.category}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ---- Value dropdown ----

type ValueDropdownProps = {
  options: OmnibarParamOption[];
  selectedIndex: number;
  onSelect: (option: OmnibarParamOption) => void;
  onHover: (index: number) => void;
  glassStyle?: GlassStyle;
};

export function OmnibarValueDropdown({ options, selectedIndex, onSelect, onHover, glassStyle }: ValueDropdownProps) {
  if (options.length === 0) return null;
  return (
    <div className="absolute left-0 top-full z-50 mt-1 min-w-[160px] rounded-lg overflow-hidden border" style={panelStyle(glassStyle)}>
      <div className="py-1 max-h-[220px] overflow-y-auto">
        {options.map((opt, i) => (
          <button
            key={opt.value}
            type="button"
            className="w-full flex items-center gap-2 px-3 py-1.5 text-left transition-colors"
            style={{
              background: i === selectedIndex ? (glassStyle?.isLight ? "rgba(0,0,0,0.08)" : "rgba(255,255,255,0.08)") : "transparent",
              color: glassStyle?.text ?? "#e2e8f0",
            }}
            onMouseDown={(e) => { e.preventDefault(); onSelect(opt); }}
            onMouseEnter={() => onHover(i)}
          >
            <span className="text-[12px]">{opt.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Typecheck this file in isolation**

Run: `npx tsc --noEmit`
Expected: no errors in `omnibar-autocomplete.tsx` (errors remain in `omnibar.tsx`, fixed in Task 7).

- [ ] **Step 3: Commit**

```bash
git add src/components/omnibar/omnibar-autocomplete.tsx
git commit -m "feat: flat key + value dropdowns for omnibar"
```

---

### Task 6: Rebuild the pill as a two-part editable chip

**Files:**
- Rewrite: `src/components/omnibar/omnibar-pill.tsx`

The pill renders `Label:` + the current value as a settled chip, and when in edit mode renders an inline value `<input>` with a value dropdown. It keeps remove, sort-direction, and show/hide affordances. DnD/sortable is removed (no reordering in the flat box).

- [ ] **Step 1: Replace the file**

Replace the entire contents of `src/components/omnibar/omnibar-pill.tsx`:

```tsx
"use client";

import { useEffect, useRef, useState } from "react";
import type { OmnibarToken } from "@/types/omnibar";
import {
  findParamByKey,
  tokenToParam,
  paramToToken,
  type OmnibarParam,
  type OmnibarParamOption,
} from "@/lib/omnibar-parameters";
import { OmnibarValueDropdown } from "./omnibar-autocomplete";

type GlassStyle = {
  isLight: boolean;
  contentBg: string;
  cardBg: string;
  cardHoverBg: string;
  text: string;
  textSecondary: string;
  border: string;
};

type OmnibarPillProps = {
  token: OmnibarToken;
  editing: boolean;
  onUpdate: (updated: OmnibarToken) => void;
  onRemove: (id: string) => void;
  onStartEdit: (id: string) => void;
  onCommitEdit: () => void;
  glassStyle?: GlassStyle;
  /** dynamic suggestions for text keys with suggest: "tags" | "domains" */
  dynamicSuggestions?: (param: OmnibarParam, query: string) => OmnibarParamOption[];
};

function categoryBorder(category: OmnibarParam["category"] | undefined, negated: boolean, isLight: boolean): string {
  if (negated) return isLight ? "border-red-500/70" : "border-red-400/60";
  switch (category) {
    case "display": return isLight ? "border-purple-500/70" : "border-purple-400/60";
    case "sort":    return isLight ? "border-blue-500/70" : "border-blue-400/60";
    default:        return isLight ? "border-emerald-500/70" : "border-emerald-400/60";
  }
}

export function OmnibarPill({
  token,
  editing,
  onUpdate,
  onRemove,
  onStartEdit,
  onCommitEdit,
  glassStyle,
  dynamicSuggestions,
}: OmnibarPillProps) {
  const kv = tokenToParam(token);
  const param = kv ? findParamByKey(kv.key) : undefined;
  const isLight = glassStyle?.isLight ?? false;
  const negated = "negated" in token ? token.negated : false;
  const border = categoryBorder(param?.category, negated, isLight);

  const [draft, setDraft] = useState(kv?.value ?? "");
  const [valueSel, setValueSel] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (editing) {
      setDraft(kv?.value ?? "");
      setValueSel(0);
      inputRef.current?.focus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing]);

  // ---- Settled (display) state ----
  if (!editing || !param) {
    const labelText = kv ? `${param?.label ?? kv.key}: ${kv.value}` : "";
    return (
      <span
        className={`text-[12px] font-semibold px-2.5 py-1 rounded-full border inline-flex items-center gap-1 select-none ${border}`}
        style={{ background: glassStyle?.cardBg, color: glassStyle?.text ?? "inherit" }}
      >
        {token.type === "display-elements" && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onUpdate({ ...token, negated: !token.negated }); }}
            className="font-bold text-[11px] leading-none hover:opacity-80"
            aria-label={token.negated ? "Show elements" : "Hide elements"}
          >
            {token.negated ? "+" : "\u2212"}
          </button>
        )}
        {token.type === "sort" && (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); onUpdate({ ...token, direction: token.direction === "asc" ? "desc" : "asc" }); }}
            className="font-bold text-[15px] leading-none hover:opacity-80"
            aria-label="Toggle sort direction"
          >
            {token.direction === "asc" ? "^" : "\u25BE"}
          </button>
        )}
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onStartEdit(token.id); }}
          className="truncate max-w-[200px] hover:opacity-80"
        >
          {labelText}
        </button>
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onRemove(token.id); }}
          className="opacity-40 hover:opacity-100 leading-none ml-0.5"
          aria-label="Remove"
        >
          &times;
        </button>
      </span>
    );
  }

  // ---- Edit state ----
  const baseOptions = param.options ?? [];
  const queryForSuggest = param.suggest && dynamicSuggestions ? dynamicSuggestions(param, draft) : [];
  const lastFragment = param.allowMultiple ? draft.split(",").pop()!.trim().toLowerCase() : draft.trim().toLowerCase();
  const filteredOptions = (param.suggest ? queryForSuggest : baseOptions).filter(
    (o) => o.value.toLowerCase().includes(lastFragment) || o.label.toLowerCase().includes(lastFragment)
  );

  const commit = (rawValue: string) => {
    const next = paramToToken(param, rawValue);
    if (next) {
      onUpdate({ ...next, id: token.id });
      onCommitEdit();
    } else {
      onRemove(token.id);
    }
  };

  const applyOption = (opt: OmnibarParamOption) => {
    if (param.allowMultiple) {
      const parts = draft.split(",").map((s) => s.trim()).filter(Boolean);
      parts[parts.length === 0 ? 0 : parts.length - 1] = opt.value;
      const joined = parts.join(", ");
      setDraft(joined + ", ");
      inputRef.current?.focus();
    } else {
      commit(opt.value);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (filteredOptions.length > 0 && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
      e.preventDefault();
      setValueSel((i) =>
        e.key === "ArrowDown" ? (i + 1) % filteredOptions.length : (i - 1 + filteredOptions.length) % filteredOptions.length
      );
      return;
    }
    if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      if (filteredOptions.length > 0 && (param.restrict || lastFragment === "")) {
        applyOption(filteredOptions[valueSel]);
        if (!param.allowMultiple) return;
      }
      commit(draft);
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      if (!kv?.value) onRemove(token.id);
      else onCommitEdit();
    }
  };

  return (
    <span className={`relative text-[12px] font-semibold pl-2.5 pr-1 py-1 rounded-full border inline-flex items-center gap-1 ${border}`}
      style={{ background: glassStyle?.cardBg, color: glassStyle?.text ?? "inherit" }}>
      <span className="shrink-0">{param.label}:</span>
      <input
        ref={inputRef}
        value={draft}
        onChange={(e) => { setDraft(e.target.value); setValueSel(0); }}
        onKeyDown={handleKeyDown}
        onBlur={() => { if (draft.trim()) commit(draft); else onRemove(token.id); }}
        placeholder={param.placeholder}
        className="bg-transparent outline-none border-none text-[12px] min-w-[60px] w-[80px]"
        style={{ color: glassStyle?.text ?? "inherit" }}
      />
      {filteredOptions.length > 0 && (
        <OmnibarValueDropdown
          options={filteredOptions}
          selectedIndex={valueSel}
          onSelect={applyOption}
          onHover={setValueSel}
          glassStyle={glassStyle ? { ...glassStyle } : undefined}
        />
      )}
    </span>
  );
}
```

- [ ] **Step 2: Typecheck**

Run: `npx tsc --noEmit`
Expected: no new errors in `omnibar-pill.tsx` (errors remain only in `omnibar.tsx`, fixed next).

- [ ] **Step 3: Commit**

```bash
git add src/components/omnibar/omnibar-pill.tsx
git commit -m "feat: two-part editable omnibar pill"
```

---

### Task 7: Rebuild the orchestrator (key->value state machine)

**Files:**
- Rewrite: `src/components/omnibar/omnibar.tsx`
- Delete: `src/components/omnibar/omnibar-section.tsx`

- [ ] **Step 1: Delete the section component**

Run: `git rm src/components/omnibar/omnibar-section.tsx`

- [ ] **Step 2: Replace the orchestrator**

Replace the entire contents of `src/components/omnibar/omnibar.tsx`:

```tsx
"use client";

import { useState, useRef, useCallback, useMemo, useEffect } from "react";

import type { OmnibarToken } from "@/types/omnibar";
import type { FilterRules, DisplaySettings } from "@/types/index";
import { compileTokens } from "@/lib/omnibar-compiler";
import { parseInput } from "@/lib/omnibar-parser";
import {
  getKeySuggestions,
  type OmnibarParam,
  type OmnibarParamOption,
} from "@/lib/omnibar-parameters";
import { SearchIcon } from "@/components/icons";
import { OmnibarInput } from "./omnibar-input";
import { OmnibarPill } from "./omnibar-pill";
import { OmnibarKeyDropdown } from "./omnibar-autocomplete";
import type { GlassTheme } from "@/lib/glass-theme";

type OmnibarProps = {
  onChange: (result: { filters: FilterRules; display: DisplaySettings }) => void;
  initialTokens?: OmnibarToken[];
  className?: string;
  totalCount?: number;
  glassStyle?: GlassTheme;
  onSearchModeChange?: (active: boolean) => void;
  onTokensChange?: (tokens: OmnibarToken[]) => void;
  activeAreaRef?: React.RefObject<HTMLElement | null>;
  isModalOpen?: boolean;
  searchbarRef?: React.RefObject<HTMLDivElement | null>;
  active?: boolean;
  /** dynamic value suggestions for text keys (tags/domains) */
  dynamicSuggestions?: (param: OmnibarParam, query: string) => OmnibarParamOption[];
};

export function Omnibar({
  onChange,
  initialTokens,
  className,
  totalCount,
  glassStyle,
  onSearchModeChange,
  onTokensChange,
  activeAreaRef,
  isModalOpen,
  searchbarRef,
  active,
  dynamicSuggestions,
}: OmnibarProps) {
  const [tokens, setTokens] = useState<OmnibarToken[]>(initialTokens ?? []);
  const [inputValue, setInputValue] = useState("");
  const [keySel, setKeySel] = useState(0);
  const [isFocused, setIsFocused] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  // Map of pill id -> intended key for freshly-inserted (still empty) pills.
  const [pendingKey, setPendingKey] = useState<Record<string, string>>({});
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => { if (!active) setIsFocused(false); }, [active]);
  useEffect(() => { onTokensChange?.(tokens); }, [tokens, onTokensChange]);

  // Live filtering: unparsed input text is a temp global query token
  const compiled = useMemo(() => {
    const tempTokens = inputValue.trim()
      ? [...tokens, {
          type: "text-search" as const, id: "__live__", field: "global" as const,
          value: inputValue.trim(), exact: false, negated: false,
        }]
      : tokens;
    return compileTokens(tempTokens);
  }, [tokens, inputValue]);

  useEffect(() => { onChange(compiled); }, [compiled, onChange]);

  // Key suggestions
  const keySuggestions = useMemo(
    () => (isFocused ? getKeySuggestions(inputValue) : []),
    [isFocused, inputValue]
  );
  useEffect(() => { setKeySel(0); }, [keySuggestions.length]);

  // Insert a new editing pill for a chosen key (empty value)
  const insertKey = useCallback((param: OmnibarParam) => {
    const id = crypto.randomUUID();
    // placeholder token: a global text-search with empty value won't match;
    // it is immediately replaced on commit. We seed a minimal token per key.
    const seed: OmnibarToken = { type: "text-search", id, field: "global", value: "", exact: false, negated: false };
    // store the intended key on a side map via inputValue convention:
    setPendingKey((prev) => ({ ...prev, [id]: param.key }));
    setTokens((prev) => [...prev, seed]);
    setEditingId(id);
    setInputValue("");
    inputRef.current?.blur();
  }, []);

  const handleInputChange = useCallback((value: string) => setInputValue(value), []);

  // Enter on plain input: key:value shorthand or free text -> token
  const handleParse = useCallback(() => {
    if (!inputValue.trim()) return;
    const result = parseInput(inputValue, tokens);
    setTokens(result.tokens);
    setInputValue(result.remainingText);
  }, [inputValue, tokens]);

  const handleKeyDropdownKeys = useCallback((e: React.KeyboardEvent): boolean => {
    if (keySuggestions.length === 0) return false;
    switch (e.key) {
      case "ArrowDown": e.preventDefault(); setKeySel((i) => (i + 1) % keySuggestions.length); return true;
      case "ArrowUp": e.preventDefault(); setKeySel((i) => (i - 1 + keySuggestions.length) % keySuggestions.length); return true;
      case "Tab": e.preventDefault(); insertKey(keySuggestions[keySel]); return true;
      case "Enter":
        // Enter selects a key ONLY if the input does not look like free text / shorthand.
        if (!inputValue.includes(":") && inputValue.trim() && keySuggestions.length > 0) {
          e.preventDefault(); insertKey(keySuggestions[keySel]); return true;
        }
        return false;
      case "Backspace":
        if (inputValue === "" && tokens.length > 0) {
          e.preventDefault();
          setEditingId(tokens[tokens.length - 1].id);
          return true;
        }
        return false;
    }
    return false;
  }, [keySuggestions, keySel, inputValue, tokens, insertKey]);

  const handleUpdateToken = useCallback((updated: OmnibarToken) => {
    setTokens((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
    setPendingKey((prev) => { const { [updated.id]: _omit, ...rest } = prev; return rest; });
  }, []);

  const handleRemoveToken = useCallback((id: string) => {
    setTokens((prev) => prev.filter((t) => t.id !== id));
    setPendingKey((prev) => { const { [id]: _omit, ...rest } = prev; return rest; });
    if (editingId === id) setEditingId(null);
    inputRef.current?.focus();
  }, [editingId]);

  const handleStartEdit = useCallback((id: string) => setEditingId(id), []);
  const handleCommitEdit = useCallback(() => {
    setEditingId(null);
    inputRef.current?.focus();
  }, []);

  const handleFocus = useCallback(() => {
    setIsFocused(true);
    onSearchModeChange?.(true);
  }, [onSearchModeChange]);

  useEffect(() => {
    if (!isFocused) return;
    const handleClick = (e: MouseEvent) => {
      if (isModalOpen) return;
      const target = e.target as Node;
      const insideOmnibar = containerRef.current?.contains(target);
      const insideActiveArea = activeAreaRef?.current?.contains(target);
      if (!insideOmnibar && !insideActiveArea) setIsFocused(false);
    };
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [isFocused, isModalOpen, activeAreaRef]);

  const pillGlass = glassStyle
    ? {
        isLight: glassStyle.isLight, contentBg: glassStyle.contentBg, cardBg: glassStyle.cardBg,
        cardHoverBg: glassStyle.cardHoverBg, text: glassStyle.text, textSecondary: glassStyle.textSecondary,
        border: glassStyle.border,
      }
    : undefined;

  // Freshly inserted pills hold a placeholder global text-search token whose
  // tokenToParam() is null; the pill uses the `pendingKey` prop to know which
  // key it represents until the user commits a value.

  return (
    <div ref={containerRef} className="relative w-full">
      <div className={`mx-auto relative ${className ?? "w-full"}`}>
        <div
          ref={(el) => { if (searchbarRef) (searchbarRef as React.MutableRefObject<HTMLDivElement | null>).current = el; }}
          className="flex items-center flex-wrap gap-2 px-4 py-2.5 rounded-xl border min-h-[46px]"
          style={{
            background: glassStyle?.bg ?? "rgba(0,0,0,0.2)",
            borderColor: isFocused ? (glassStyle?.isLight ? "rgba(0,0,0,0.15)" : "rgba(255,255,255,0.2)") : (glassStyle?.border ?? "rgba(255,255,255,0.1)"),
            backdropFilter: glassStyle ? `blur(${glassStyle.blur}px)` : undefined,
            WebkitBackdropFilter: glassStyle ? `blur(${glassStyle.blur}px)` : undefined,
            boxShadow: glassStyle?.cardShadow,
          }}
          onClick={() => { if (!editingId) inputRef.current?.focus(); }}
        >
          <SearchIcon className="w-4 h-4 shrink-0" style={{ color: glassStyle?.textSecondary ?? "rgba(255,255,255,0.4)" }} />

          {tokens.map((token) => (
            <OmnibarPill
              key={token.id}
              token={token}
              editing={editingId === token.id}
              onUpdate={handleUpdateToken}
              onRemove={handleRemoveToken}
              onStartEdit={handleStartEdit}
              onCommitEdit={handleCommitEdit}
              glassStyle={pillGlass}
              dynamicSuggestions={dynamicSuggestions}
              pendingKey={pendingKey[token.id]}
            />
          ))}

          <div className="relative flex-1 min-w-[180px]">
            <OmnibarInput
              ref={inputRef}
              value={inputValue}
              onChange={handleInputChange}
              onParse={handleParse}
              onKeyDown={handleKeyDropdownKeys}
              onFocus={handleFocus}
              glassStyle={glassStyle ? { isLight: glassStyle.isLight, text: glassStyle.text, textSecondary: glassStyle.textSecondary } : undefined}
            />
            {isFocused && keySuggestions.length > 0 && (
              <OmnibarKeyDropdown
                options={keySuggestions}
                selectedIndex={keySel}
                onSelect={insertKey}
                onHover={setKeySel}
                glassStyle={pillGlass ? { ...pillGlass, blur: glassStyle?.blur, shadow: glassStyle?.cardShadow } : undefined}
              />
            )}
          </div>

          {totalCount !== undefined && (
            <span className="text-[11px] shrink-0" style={{ color: glassStyle?.textMuted ?? "rgba(255,255,255,0.3)" }}>
              {totalCount} links
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 3: Add `pendingKey` support to the pill**

The pill must use the intended key for a freshly-inserted empty pill. Modify `src/components/omnibar/omnibar-pill.tsx`:

In `OmnibarPillProps`, add:

```tsx
  /** for a freshly-inserted empty pill, the intended key before a value exists */
  pendingKey?: string;
```

Replace the `kv` / `param` derivation lines:

```tsx
  const kv = tokenToParam(token);
  const param = kv ? findParamByKey(kv.key) : undefined;
```

with:

```tsx
  const kv = tokenToParam(token);
  const effectiveKey = kv?.key ?? pendingKey;
  const param = effectiveKey ? findParamByKey(effectiveKey) : undefined;
```

And update the edit-state `draft` seed so a pending pill starts empty:

Replace:

```tsx
  const [draft, setDraft] = useState(kv?.value ?? "");
```

with:

```tsx
  const [draft, setDraft] = useState(kv?.value ?? "");
  // pending pills (no kv) start with an empty draft
```

(No functional change needed beyond `effectiveKey`; the `useEffect` already reseeds `draft` to `kv?.value ?? ""` on edit, which is "" for pending pills.)

- [ ] **Step 4: Typecheck**

Run: `npx tsc --noEmit`
Expected: no errors.

- [ ] **Step 5: Lint**

Run: `npm run lint`
Expected: no errors in the omnibar files.

- [ ] **Step 6: Commit**

```bash
git add src/components/omnibar/omnibar.tsx src/components/omnibar/omnibar-pill.tsx
git commit -m "feat: omnibar key->value orchestrator, drop 3-section panel"
```

---

### Task 8: Wire dynamic tag/domain suggestions + manual smoke test

**Files:**
- Modify: `src/app/page.tsx` (pass `dynamicSuggestions` to `<Omnibar>`)

- [ ] **Step 1: Locate the Omnibar usage**

Run: `npx grep -n "<Omnibar" src/app/page.tsx` (or open `src/app/page.tsx` around line 804).

- [ ] **Step 2: Build a suggestions provider from in-memory data**

`useStarboard()` exposes `searchLinks` (returns `EnrichedLink[]` with `.tags: string[]` and `.url: string`) but not a raw links array. Memoize the full set once, then build the provider. The destructure at `page.tsx:336-353` already includes `searchLinks` and `linksReady`/`linkFacetsVersion`.

In `src/app/page.tsx`, add the import near the other type imports at the top:

```tsx
import type { OmnibarParam, OmnibarParamOption } from "@/lib/omnibar-parameters";
```

Then near the other `useMemo`/`useCallback` derivations (after the `useStarboard()` destructure), add:

```tsx
const allLinksForSuggest = useMemo(
  () => (linksReady ? searchLinks({}, -1, 0) : []),
  [linksReady, linkFacetsVersion, searchLinks]
);

const omnibarSuggestions = useCallback(
  (param: OmnibarParam, query: string): OmnibarParamOption[] => {
    const q = query.toLowerCase();
    if (param.suggest === "tags") {
      const set = new Set<string>();
      for (const l of allLinksForSuggest) for (const t of (l.tags ?? [])) set.add(t);
      return [...set]
        .filter((t) => t.toLowerCase().includes(q))
        .slice(0, 8)
        .map((t) => ({ value: t, label: t }));
    }
    if (param.suggest === "domains") {
      const set = new Set<string>();
      for (const l of allLinksForSuggest) {
        try { set.add(new URL(l.url).hostname.replace(/^www\./, "")); } catch {}
      }
      return [...set]
        .filter((d) => d.toLowerCase().includes(q))
        .slice(0, 8)
        .map((d) => ({ value: d, label: d }));
    }
    return [];
  },
  [allLinksForSuggest]
);
```

Note: `searchLinks({}, -1, 0)` returns all links (limit `-1` = unbounded), matching the search call already used at `page.tsx:446`.

- [ ] **Step 3: Pass it to the Omnibar**

Add the prop to the `<Omnibar ... />` usage:

```tsx
dynamicSuggestions={omnibarSuggestions}
```

- [ ] **Step 4: Typecheck + lint**

Run: `npx tsc --noEmit && npm run lint`
Expected: no errors.

- [ ] **Step 5: Manual smoke test**

Run: `npm run dev`, open the app, focus the search bar, and verify:
- Typing shows a single flat key dropdown (Show, Hide, Sort, View, Size, Source, Tag, Domain, Title, URL, Notes, Added, Visited, Modified, Visit count).
- Picking `Show` inserts a `Show:` pill with an inline input; its value dropdown lists favicon/title/etc.; picking `favicon` then Enter settles `Show: favicon` and results update.
- `Tag` pill accepts free text with tag suggestions; comma adds multiple.
- `Sort` pill shows a direction toggle; `View` `grid` maps to cards layout.
- Clicking a settled pill re-opens its value editor; `x` removes it.
- Free text with no key still filters results; `tag:react` typed directly creates a Tag pill.
- No 3-section panel appears anywhere.

- [ ] **Step 6: Run unit tests once more**

Run: `npm test`
Expected: all adapter + parser tests pass.

- [ ] **Step 7: Commit**

```bash
git add src/app/page.tsx
git commit -m "feat: wire tag/domain suggestions into omnibar"
```

---

## Self-Review

**Spec coverage:**
- Single flat key dropdown (no 3 sections) — Task 5 + Task 7 (`OmnibarKeyDropdown`, section component deleted).
- Key picked -> editable pill with inline value input — Task 6 + Task 7 (`insertKey`, edit state).
- Constrained value autocomplete (show/sort/view/size/source) — Task 5 value dropdown + Task 2 `options` + `restrict`.
- Open value keys (tag/domain/title/url/notes) free text + suggestions — Task 6 (`dynamicSuggestions`) + Task 8.
- All elements collect as pills in the main box — Task 7 render loop.
- Free text + `key:value` shorthand retained — Task 4.
- Engine untouched (`compileTokens`/`searchLinks`) — only adapter feeds tokens, Task 3/7.
- `rating` filter key deferred — recorded in spec; no task needed (parity preserved).

**Placeholder scan:** No TBD/TODO; every code step includes full code. The one judgment call (links accessor variable name in Task 8 Step 2) is explicitly flagged with a fallback.

**Type consistency:** `paramToToken`/`tokenToParam`/`OmnibarParam`/`OmnibarParamOption`/`getKeySuggestions`/`findParamByKey` defined in Tasks 2-3 and consumed consistently in Tasks 5-8. Pill prop `pendingKey` added in Task 7 Step 3 matches its use in Task 7 Step 2. `OmnibarValueDropdown`/`OmnibarKeyDropdown` names consistent between Tasks 5, 6, 7.

