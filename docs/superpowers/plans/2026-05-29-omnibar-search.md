# Omnibar Search and Facet Engine Implementation Plan

> **Execution**: Use the `subagent-driven-development` or `executing-plans` skill to implement this plan step-by-step.

## Goal

Replace the sidebar filter panel with a unified keyboard-first Omnibar that parses text input into structured filter/sort/view pills, enabling drag-and-drop reordering, additive/subtractive toggling, and NLP date parsing.

## Architecture

New `OmnibarToken` type array replaces the current `FilterRules` + `DisplaySettings` pair. A parser module converts raw text into tokens. The Omnibar component renders tokens as interactive pills inline with a text input. Tokens compile down to the existing `FilterRules` + `DisplaySettings` types so `searchLinks()` works unchanged.

```
User types text → Parser → OmnibarToken[] → Compiler → { FilterRules, DisplaySettings } → searchLinks()
```

## Tech Stack

- **Next.js 16** + **React 19**
- **TanStack DB** — in-memory collections, synchronous reads
- **@dnd-kit/core + @dnd-kit/sortable** — new dependency for inline pill DnD reordering
- **chrono-node** — new dependency for NLP date parsing ("past month", "last week", etc.)
- **Tailwind CSS v4** — glass-morphism design system
- **Drizzle ORM + SQLite** — persistence layer (unchanged)

---

## File Structure

| File | Purpose |
|---|---|
| `src/types/omnibar.ts` | Token types, parser types, OmnibarState |
| `src/lib/omnibar-parser.ts` | Text-to-token parsing engine |
| `src/lib/omnibar-compiler.ts` | Token array → FilterRules + DisplaySettings |
| `src/lib/omnibar-nlp.ts` | Natural language date parsing (wraps chrono-node) |
| `src/components/omnibar/omnibar.tsx` | Main Omnibar container component |
| `src/components/omnibar/omnibar-pill.tsx` | Individual pill/token component |
| `src/components/omnibar/omnibar-input.tsx` | Auto-growing text input portion |
| `src/types/index.ts` | Extended FilterRules (negation, multi-sort) |

---

## Tasks

### Task 1: Define Token Types

**File:** `src/types/omnibar.ts`

- [ ] Define `OmnibarToken` as a discriminated union with the following variants:

```ts
type TextSearchToken = {
  type: "text-search";
  id: string;
  field: "global" | "title" | "url" | "domain" | "tag" | "notes";
  value: string;
  exact: boolean;
  negated: boolean;
};

type DateFilterToken = {
  type: "date-filter";
  id: string;
  dateField: "captured" | "visited" | "modified";
  label: string; // human-readable, e.g. "past month"
  after?: string; // ISO date
  before?: string; // ISO date
  negated: boolean;
};

type NumericRangeToken = {
  type: "numeric-range";
  id: string;
  field: "visit_count" | "rating";
  min?: number;
  max?: number;
  negated: boolean;
};

type SourceFilterToken = {
  type: "source-filter";
  id: string;
  sources: LinkSource[];
  negated: boolean;
};

type TagFilterToken = {
  type: "tag-filter";
  id: string;
  tags: string[];
  negated: boolean;
};

type SortToken = {
  type: "sort";
  id: string;
  field: SortField; // reuse existing sort field union
  direction: "asc" | "desc";
};

type ViewSettingToken = {
  type: "view-setting";
  id: string;
  setting: "viewMode" | "faviconSize";
  value: string;
};

type RatingFilterToken = {
  type: "rating-filter";
  id: string;
  facetName: string;
  min?: number;
  max?: number;
  negated: boolean;
  displayMode: "5-star" | "10-star" | "binary" | "raw";
};

type OmnibarToken =
  | TextSearchToken
  | DateFilterToken
  | NumericRangeToken
  | SourceFilterToken
  | TagFilterToken
  | SortToken
  | ViewSettingToken
  | RatingFilterToken;
```

- [ ] Export `OmnibarState` type:

```ts
type OmnibarState = {
  tokens: OmnibarToken[];
  inputValue: string;
  focusedTokenIndex: number | null;
};
```

---

### Task 2: Install Dependencies

- [ ] Install runtime dependencies:
  ```bash
  npm install @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities chrono-node
  ```
- [ ] Install dev type dependencies if needed:
  ```bash
  npm install -D @types/chrono-node
  ```
- [ ] Verify imports resolve correctly

---

### Task 3: Build the Parser Module

**File:** `src/lib/omnibar-parser.ts`

- [ ] Export `parseInput(raw: string, existingTokens: OmnibarToken[]): { tokens: OmnibarToken[], remainingText: string }`
- [ ] Implement pattern matchers for:
  - `field:value` syntax — `domain:github.com`, `tag:react`, `notes:important`
  - `"quoted exact"` — wraps in TextSearchToken with `exact: true`
  - `sort by X [asc|desc]` — creates SortToken
  - View commands — `list view`, `grid view`, `card view`, `masonry view`, `youtube view`, `twitter view`, `x view`
  - Date NLP triggers — delegates to `omnibar-nlp.ts` for expressions like "added in the past month"
  - Numeric ranges — `visit count: 5+`, `views: >10`, `rating: 3-5`
  - Favicon size — `sm`, `md`, `lg` (when prefixed with `size:` or `favicon:`)
- [ ] Each matcher returns an `OmnibarToken | null`
- [ ] Parser runs matchers in priority order on **Enter/Tab keypress** (not on every keystroke)
- [ ] Generate unique IDs for each token (`crypto.randomUUID()`)
- [ ] Return unmatched text as `remainingText` (stays in the input)

---

### Task 4: Build the NLP Date Module

**File:** `src/lib/omnibar-nlp.ts`

- [ ] Export `parseDateExpression(input: string): { after?: string, before?: string, label: string } | null`
- [ ] Wrap `chrono-node` to parse expressions:
  - "past month", "last month" → `after: 30 days ago`
  - "last week" → `after: 7 days ago`
  - "yesterday" → `after: yesterday, before: today`
  - "between jan and march" → `after: jan 1, before: march 31`
  - "before 2024" → `before: 2024-01-01`
  - "after june 15" → `after: 2024-06-15`
- [ ] Return ISO date strings (`YYYY-MM-DD`)
- [ ] Return the human-readable `label` for display in the pill

---

### Task 5: Build the Compiler Module

**File:** `src/lib/omnibar-compiler.ts`

- [ ] Export `compileTokens(tokens: OmnibarToken[]): { filters: FilterRules, display: DisplaySettings }`
- [ ] Iterate tokens and build up the output:
  - **TextSearchToken** (non-negated) → append to `filters.textQuery`
  - **TextSearchToken** (negated) → add to exclusion (extend as needed)
  - **DateFilterToken** → map to `filters.dateFilters`
  - **NumericRangeToken** → map to `filters.visitCount` or rating filter
  - **SourceFilterToken** (non-negated) → `filters.sources`
  - **SourceFilterToken** (negated) → `filters.excludedSources`
  - **TagFilterToken** (non-negated) → `filters.tags`
  - **TagFilterToken** (negated) → `filters.excludedTags`
  - **SortToken** → collect in order for `filters.multiSort` (first SortToken also sets `filters.sort` for backward compat)
  - **ViewSettingToken** → set `display.viewMode` or `display.faviconSize`
  - **RatingFilterToken** → map to `filters.ratingFilters`
- [ ] This is the bridge — existing `searchLinks()` works without modification initially

---

### Task 6: Extend FilterRules for Negation and Multi-Sort

**File:** `src/types/index.ts`

- [ ] Add to `FilterRules`:
  ```ts
  excludedTags?: string[];
  excludedSources?: LinkSource[];
  multiSort?: Array<{ field: SortField; direction: "asc" | "desc" }>;
  ```
- [ ] Keep backward compat — existing `sort` field remains, `multiSort` is additive

**File:** `src/lib/starboard-db.ts`

- [ ] Update `matchLink()` to handle `excludedTags` — reject links that have any excluded tag
- [ ] Update `matchLink()` to handle `excludedSources` — reject links from excluded sources
- [ ] Update `searchLinks()` sorting logic to support `multiSort` array (left-to-right priority)
- [ ] Maintain backward compat with existing single `sort` field

---

### Task 7: Build OmnibarPill Component

**File:** `src/components/omnibar/omnibar-pill.tsx`

- [ ] Render a single token as a visual pill with:
  - Negation toggle icon (+ / -) — clicking toggles `negated` boolean
  - Label text (derived from token data)
  - Close button (X) to remove the token
- [ ] Color coding via Tailwind classes:
  - **Green/neutral** — additive filter pills
  - **Red** — subtractive (negated) filter pills
  - **Blue** — sort pills
  - **Purple** — view setting pills
- [ ] Sort pills show direction arrow (↑ / ↓), clicking toggles `asc` / `desc`
- [ ] Integrate `@dnd-kit/sortable` `useSortable` hook for drag handle
- [ ] Keyboard handlers: `Enter` to edit pill, `Delete`/`Backspace` to remove, `-` or `n` to toggle negation
- [ ] Focus ring styling for keyboard navigation visibility
- [ ] Glass-morphism styling matching existing theme system

---

### Task 8: Build OmnibarInput Component

**File:** `src/components/omnibar/omnibar-input.tsx`

- [ ] Thin wrapper around a plain `<input>` element
- [ ] Key handlers:
  - **Enter** — trigger parse (call `parseInput` with current value)
  - **Tab** — trigger parse (same as Enter, prevent default)
  - **Backspace** (when input is empty) — focus the last pill
  - **Escape** — blur the input
  - **ArrowLeft** (when cursor at position 0) — focus the last pill
- [ ] Expose `ref` for external focus management (from parent Omnibar)
- [ ] Auto-grow width to fit content (measure text, set min-width)
- [ ] Placeholder text: "Search links... (type and press Enter)"

---

### Task 9: Build Main Omnibar Component

**File:** `src/components/omnibar/omnibar.tsx`

- [ ] Manage `OmnibarState` via `useState`: `{ tokens, inputValue, focusedTokenIndex }`
- [ ] Render structure:
  ```
  <div className="omnibar-container"> (glass styled, flex-wrap)
    <DndContext onDragEnd={handleReorder}>
      <SortableContext items={tokens.map(t => t.id)} strategy={horizontalListSortingStrategy}>
        {tokens.map(token => <OmnibarPill key={token.id} ... />)}
      </SortableContext>
    </DndContext>
    <OmnibarInput ref={inputRef} ... />
  </div>
  ```
- [ ] Handle DnD reorder via `onDragEnd` — update token array order using `arrayMove`
- [ ] Keyboard arrow traversal:
  - ArrowLeft from input → focus last pill
  - ArrowLeft/Right between pills → move focus
  - ArrowRight from last pill → focus input
- [ ] Call `parseInput(inputValue, tokens)` on Enter/Tab
- [ ] Call `compileTokens(tokens)` whenever tokens change (via `useMemo`)
- [ ] Pass compiled `{ filters, display }` up via `onChange` callback prop
- [ ] Accept glass theme style props and apply to container
- [ ] Container wraps to multiple lines as pills fill the width (`flex-wrap`)
- [ ] Support controlled and uncontrolled modes:
  ```ts
  type OmnibarProps = {
    onChange: (result: { filters: FilterRules; display: DisplaySettings }) => void;
    initialTokens?: OmnibarToken[];
    className?: string;
    glassStyle?: React.CSSProperties;
  };
  ```

---

### Task 10: Integrate Omnibar into Dashboard

**File:** `src/app/page.tsx`

- [ ] Import the Omnibar component
- [ ] Replace the search input in the header area (~lines 684-709) with `<Omnibar />`
- [ ] Remove the entire sidebar `<aside>` element (~lines 789-1118)
- [ ] Wire `Omnibar.onChange` to update both `searchFilters` and `searchDisplay` state:
  ```tsx
  const handleOmnibarChange = useCallback(
    ({ filters, display }: { filters: FilterRules; display: DisplaySettings }) => {
      setSearchFilters(filters);
      setSearchDisplay(display);
    },
    []
  );
  ```
- [ ] Move collection save/edit UI to a toolbar or floating action button below the Omnibar
- [ ] Adjust results area layout to use full width (remove sidebar offset)
- [ ] Verify the `useMemo(() => searchLinks(filters, 50, 0), [filters])` pattern still works

---

### Task 11: Remove Legacy Search Page

- [ ] Delete `src/app/search/page.tsx` (or replace with redirect to `/`)
- [ ] Remove any navigation links pointing to `/search` from the sidebar/nav
- [ ] Verify no broken imports or references remain

---

### Task 12: Glass Theming Integration

- [ ] Ensure all Omnibar components accept and use glass theme CSS variables:
  - `glassBg`, `glassBorder`, `glassText`, `glassHoverBg`, `glassActiveBg`
- [ ] Pills use the same glass card styling as existing toggle chips in the sidebar
- [ ] Omnibar container matches the existing search input glass style
- [ ] Negated pills use a red-tinted glass variant
- [ ] Sort/view pills use distinct but harmonious glass tints
- [ ] Verify appearance in both `glass-dark` and `glass-light` themes

---

### Task 13: Testing and Validation

- [ ] Manual test all parser patterns:
  - `domain:github.com` → TextSearchToken with `field: "domain"`, `value: "github.com"`
  - `"exact phrase"` → TextSearchToken with `exact: true`
  - `tag:react` → TagFilterToken
  - `sort by date desc` → SortToken
  - `added in the past month` → DateFilterToken via chrono-node
  - `visit count: 5+` → NumericRangeToken
  - `list view` → ViewSettingToken
- [ ] Verify keyboard navigation:
  - Arrow keys traverse between pills and input
  - Backspace on empty input highlights last pill, second Backspace deletes it
  - Enter/Tab on input triggers parse
  - Enter on pill opens edit mode
  - Escape blurs
- [ ] Verify DnD reordering:
  - Dragging sort pills changes multi-sort priority
  - Dragging filter pills changes visual order (boolean grouping)
- [ ] Verify additive/subtractive toggle:
  - Clicking +/- on a tag pill toggles between including and excluding those tags
  - Search results update immediately (synchronous from TanStack DB)
- [ ] Verify existing collection editing still works
- [ ] Verify both `glass-dark` and `glass-light` themes render correctly
- [ ] Verify no regressions in existing search functionality

---

## Important Notes for Implementers

> **Do NOT** import `@tanstack/react-query` or create `useQuery` hooks.
>
> **Do NOT** call API routes for reads — all reads go through TanStack DB collections.
>
> **Do NOT** add `isLoading` states for core data reads.
>
> `searchLinks()` is **synchronous** — use `useMemo`, never `await`.
>
> The app uses **Tailwind CSS v4** (not v3) — syntax and config differ.
>
> Glass theme variables are computed inline in `page.tsx` and passed as props.
>
> All filter/sort/view state currently lives in `page.tsx` `useState` — the Omnibar will own this state internally and emit compiled results via `onChange`.
>
> `react-grid-layout` is only for dashboard card DnD — use `@dnd-kit` for inline pill reordering.
>
> **Out of scope:** The spec mentions `youtube view`, `twitter view`, and `x view` as specialized renderers. The omnibar will parse and produce `ViewSettingToken` pills for these, but the actual rendering components (playlist layout, embed timeline) are a separate feature and not included in this plan. Only the existing `list`/`cards`/`masonry` view modes will render results initially.
