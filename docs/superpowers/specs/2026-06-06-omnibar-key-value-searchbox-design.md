# Omnibar Key/Value Searchbox Redesign

**Date:** 2026-06-06
**Status:** Approved (design)
**Author:** Casey Woolley + OpenCode

## Summary

Rework the Starboard Omnibar search bar to follow the
[angular-advanced-searchbox](https://github.com/dnauck/angular-advanced-searchbox)
interaction model. Instead of baked, fully-formed command suggestions
(e.g. `show favicon`), the user first picks a **key** (e.g. `show`) from a
single flat autocomplete dropdown, then supplies a **value** (e.g. `favicon`)
in a secondary inline input attached to the pill. Display, filter, and sort
controls all collect as pills in the one main search box.

The existing data engine — `OmnibarToken` types, `compileTokens()`, and
`searchLinks()` — is preserved unchanged. Only the input/interaction layer is
rebuilt, with a thin adapter translating between the new `(key, value)` model
and the existing token model.

## Goals

- Single flat autocomplete dropdown listing available **keys** (no 3-section panel).
- Picking a key inserts an editable pill with an inline value input.
- Keys with constrained value sets (e.g. `show`, `sort`, `view`, `size`,
  `source`) present a value autocomplete; restricted keys only accept listed values.
- Keys with open value sets (e.g. `tag`, `domain`, `title`) accept free text,
  optionally with suggestions sourced from in-memory data.
- All display/filter/sort elements collect as pills in the main search box.
- Free-text search (no key) continues to work as a global query.
- `key:value` typed shorthand retained as a power-user shortcut.

## Non-Goals

- No change to `searchLinks()` / `matchLink()` filtering & sorting engine.
- No change to `FilterRules` / `DisplaySettings` shapes.
- No new persistence or API routes.
- No rollback-on-error mutation work (out of scope, as elsewhere in app).

## Background — Current Implementation

The current Omnibar (`src/components/omnibar/`) is a token/pill command bar:

- `omnibar.tsx` — orchestrator: token state, live filtering, section grouping,
  section-based autocomplete, keyboard nav, per-section DnD, expanded 3-section panel.
- `omnibar-input.tsx` — raw `<input>` (Enter/Tab parse, Escape blur).
- `omnibar-section.tsx` — renders ONE of Display/Filter/Sort sections.
- `omnibar-pill.tsx` — single token chip with negation/sort/show-hide/remove toggles.
- `omnibar-autocomplete.tsx` — `ALL_SUGGESTIONS` catalog (fully-formed commands like
  `show favicon`) + section bucketing. Also holds a legacy unused flat dropdown component.
- `omnibar-parser.ts` — `parseInput()`: NL regex matchers (view/show/hide/sort/field:value/numeric/date/exact).
- `omnibar-compiler.ts` — `compileTokens()`: tokens → `{ filters, display }`.
- `omnibar-nlp.ts` — `parseDateExpression()`.
- `types/omnibar.ts` — token type unions.

Data flow: type → live temp token → `compileTokens()` → `onChange` →
`page.tsx` debounces (80ms) → `searchLinks()` (in-memory). Enter/Tab commits pills.

## Chosen Approach — Rebuild Input Layer, Keep Engine (Approach A)

Keep `OmnibarToken`, `compileTokens()`, `searchLinks()` untouched. Add a
**parameter registry** plus an adapter that converts a committed `(key, value)`
pair into the correct existing token, and converts a token back into
`(key, value)` for editing. Rebuild only the dropdown (flat key list), the
pills (two-part editable), and the orchestrator state machine.

Rejected alternatives:
- **B — Full generic `{key,value}` token rewrite:** rewrites compiler + touches
  search engine → regression risk, more work, no user-facing benefit.
- **C — Hybrid keeping full NL parser in parallel:** extra surface area to
  maintain for little gain.

## Parameter Registry

New file: `src/lib/omnibar-parameters.ts`.

Each parameter definition:

```ts
type OmnibarParamValueType = "enum" | "text" | "date" | "numeric";

type OmnibarParam = {
  key: string;                 // canonical key, e.g. "show"
  label: string;               // display label, e.g. "Show"
  aliases: string[];           // matchable alternates, e.g. ["display"]
  valueType: OmnibarParamValueType;
  options?: { value: string; label: string }[]; // for enum keys
  restrict: boolean;           // true => value must be from options
  allowMultiple: boolean;      // true => comma-separated values in one pill
  category: "display" | "filter" | "sort"; // for pill color-coding only
  suggest?: "tags" | "domains"; // dynamic suggestion source (optional)
};
```

Registry contents:

| key | label | valueType | options / suggest | restrict | multiple | category |
|---|---|---|---|---|---|---|
| show | Show | enum | favicon, title, description, rating, dates, visits, source, all | yes | yes | display |
| hide | Hide | enum | favicon, title, description, rating, dates, visits, source, all | yes | yes | display |
| sort | Sort | enum | date, title, visits, rating | yes | no | sort |
| view | View | enum | list, grid, cards, masonry, youtube, twitter | yes | no | display |
| size | Size | enum | sm, md, lg | yes | no | display |
| source | Source | enum | manual, api | yes | yes | filter |
| tag | Tag | text | suggest: tags | no | yes | filter |
| domain | Domain | text | suggest: domains | no | no | filter |
| title | Title | text | — | no | no | filter |
| url | URL | text | — | no | no | filter |
| notes | Notes | text | — | no | no | filter |
| added | Added | date | last week, yesterday, today, last month | no | no | filter |
| visited | Visited | date | last week, yesterday, today, last month | no | no | filter |
| modified | Modified | date | last week, yesterday, today, last month | no | no | filter |
| visits | Visit count | numeric | 5+, 10+, 0 | no | no | filter |

Notes:
- `view`/`grid`→`cards` alias mapping preserved (grid and cards both map to `cards` viewMode).
- `sort` pill keeps the asc/desc direction toggle on the pill itself.
- **`rating` filter key is deferred** (out of scope for this change). The current
  parser never creates `RatingFilterToken`, so omitting a `rating` *filter* key
  preserves behavioral parity. `sort by rating` and `show rating` remain. A future
  change can add facet-aware rating filtering once facet-selection UX is designed.

## Adapter

In `omnibar-parameters.ts`:

- `paramToToken(param: OmnibarParam, value: string): OmnibarToken | null`
  - enum `show`/`hide` (multi) → `DisplayElementsToken` (handles `all`, `only` if
    value list resolves; `hide` sets `negated: true`).
  - `sort` → `SortToken` (default direction `desc`, or `asc` per pill toggle).
  - `view` → `ViewSettingToken { setting: "viewMode" }`.
  - `size` → `ViewSettingToken { setting: "size" }`.
  - `source` (multi) → `SourceFilterToken`.
  - `tag` (multi) → `TagFilterToken`.
  - `domain`/`title`/`url`/`notes` → `TextSearchToken { field }`.
  - `added`/`visited`/`modified` → `DateFilterToken` via `parseDateExpression()`.
  - `visits` → `NumericRangeToken { field: "visit_count" }`.
  - returns `null` if the value is empty/invalid (pill stays in edit state).
- `tokenToParam(token: OmnibarToken): { key: string; value: string } | null`
  - inverse mapping for re-editing an existing pill.

The orchestrator never calls `compileTokens()` differently — it still receives a
flat `OmnibarToken[]`. The adapter just sits between pill UI and the token array.

## Interaction Model

1. **Key autocomplete.** Typing in the main input shows a single flat dropdown of
   matching keys (matched by label/key/alias substring). Arrow up/down to move,
   Enter/Tab/click to pick. No section grouping.
2. **Insert pill in edit state.** Picking a key inserts a pill whose inline value
   input is focused. Pill shows `Label:` with the value input (e.g. `Show: [▾]`).
3. **Value autocomplete.**
   - enum keys: dropdown of allowed options; restricted keys reject non-options.
   - text keys with `suggest`: dropdown of dynamic suggestions (tags/domains) but
     free text allowed.
   - text keys without suggest: plain free text.
   - date keys: suggestions of NL phrases; free text parsed via `parseDateExpression()`.
   - multi keys: comma-separated values accumulate within the single pill.
4. **Commit.** Enter/Tab in the value input commits → `paramToToken()` produces a
   token → added/updated in `tokens`. Pill becomes settled `Show: favicon`. Focus
   returns to the main input. If `paramToToken()` returns null, pill stays editing.
5. **Edit / remove.** Click a settled pill → re-enter edit state for its value
   (seeded via `tokenToParam()`). `×` removes. Backspace on empty main input edits
   the last pill; second Backspace removes it.
6. **Layout.** Pills collect left-to-right in one row inside the main box (no
   section grouping). Subtle per-`category` color-coding retained on pills
   (display/filter/sort), reusing existing pill color logic.
7. **Free text.** Text matching no key remains a global `TextSearchToken` pill, as
   today (live `__live__` temp token preserved for as-you-type filtering).
8. **`key:value` shorthand.** Typing `tag:react` directly still parses into the
   corresponding pill (power-user path), via the trimmed parser.

## File Changes

- **New:** `src/lib/omnibar-parameters.ts` — registry + `paramToToken` /
  `tokenToParam` + suggestion providers (`getKeySuggestions`, `getValueSuggestions`).
- **Rewrite:** `omnibar-autocomplete.tsx` — replace `ALL_SUGGESTIONS` /
  section bucketing with a flat key dropdown component + a value dropdown component.
- **Rewrite:** `omnibar-pill.tsx` — two-part editable pill (label + inline value
  input + value autocomplete), keep negation/sort-direction/remove affordances.
- **Rewrite:** `omnibar.tsx` — key→value edit state machine; remove section
  grouping, section DnD, 3-section panel; keep live temp token + `compileTokens()`
  + `onChange` contract; keep `onTokensChange`, focus/blur, click-outside.
- **Delete:** `omnibar-section.tsx` and all section-grouping logic.
- **Trim:** `omnibar-parser.ts` — reduce to free-text + `key:value` shorthand;
  retire NL command matchers (view/show/hide/sort phrase matchers).
- **Reuse unchanged:** `omnibar-compiler.ts`, `omnibar-nlp.ts`, `omnibar-input.tsx`
  (minor key-handling tweaks if needed), `types/omnibar.ts`, `starboard-db.ts`.

Dynamic suggestions (tags, domains, facets) sourced from in-memory collections via
`useStarboard()` and passed into the omnibar as props or read directly.

## Data Flow (unchanged contract)

```
User picks key in flat dropdown
   ↓ insert pill (edit state) + inline value input
User enters value (autocomplete: enum/text/date/numeric)
   ↓ paramToToken()
tokens: OmnibarToken[]  (+ live "__live__" temp token for free text)
   ↓ compileTokens()      [UNCHANGED]
{ filters, display } → onChange → page.tsx (80ms debounce)
   ↓
searchLinks(debouncedFilters, -1, 0)   [UNCHANGED]
```

## Testing

- **Unit (`paramToToken` / `tokenToParam`):** round-trip each key → token → key.
  Cover multi-value (`show favicon, title`), `show all`, `hide` negation, sort
  direction, date NL parsing, numeric `5+`, restricted-enum rejection.
- **Parser:** free text → global token; `key:value` shorthand → correct token;
  unknown key → global text.
- **Component (interaction):** pick key → pill edit state → commit → settled pill;
  restricted key rejects invalid value; click settled pill re-edits; Backspace
  edits/removes last pill; comma-separated multi-values.
- **Regression:** `compileTokens()` output for representative pill sets matches
  pre-change behavior so `searchLinks()` results are unchanged.

## Risks & Mitigations

- **Re-editing fidelity:** `tokenToParam()` must round-trip cleanly. Mitigate with
  round-trip unit tests for every key.
- **Multi-value pills:** `show`/`tag`/`source` accumulate values; ensure adapter
  merges rather than producing duplicate tokens. Mitigate with explicit tests.
- **Keyboard focus juggling** between main input, dropdown, and pill value input.
  Mitigate by centralizing edit-state (`editingPillId | "input"`) in orchestrator.
```
