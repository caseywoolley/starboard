# Expandable Search Bar with Sectioned Pills

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Redesign the search bar into a wider, expandable panel with three pill sections (Display, Filter, Sort), save-as-collection button, collection name display, link count, and focus/blur expand/collapse.

**Architecture:** The Omnibar component is restructured with an expandable panel below the input row containing three DnD-enabled pill sections. Autocomplete results are distributed into these sections instead of a single dropdown. Page.tsx adds save modal, collection name next to logo, and link count in the search bar. Focus/blur controls expand state; blur also exits search mode back to dashboard.

**Tech Stack:** Next.js 16, React 19, Tailwind v4, dnd-kit, TanStack DB (synchronous reads)

---

### Files to Create/Modify

- **Modify:** `src/components/omnibar/omnibar.tsx` — main restructure (sections, expand, DnD per section, distributed autocomplete)
- **Modify:** `src/components/omnibar/omnibar-autocomplete.tsx` — expose `AUTOCOMPLETE_OPTIONS` with section mapping, add `section` field
- **Modify:** `src/components/omnibar/omnibar-pill.tsx` — minor: section-specific styling option
- **Modify:** `src/app/page.tsx` — save modal, collection name display, link count, focus/blur orchestration
- **Create:** `src/components/omnibar/omnibar-section.tsx` — section container component (header, pill list, DnD)
- **Create:** `src/components/save-collection-modal.tsx` — modal with name input

---

### Task 1: Add `section` field to autocomplete options

**Files:**
- Modify: `src/components/omnibar/omnibar-autocomplete.tsx`

**Change:** Add a `section` field to `AutocompleteOption` that maps to `"display" | "filter" | "sort"`. Categorize each existing suggestion. Expose `getAutocompleteSuggestionsBySection(prefix)` that returns `{ display: AutocompleteOption[]; filter: AutocompleteOption[]; sort: AutocompleteOption[] }`.

- [ ] **Step 1: Add section field to AutocompleteOption type**

```tsx
export type AutocompleteOption = {
  trigger: string;
  insertText: string;
  description: string;
  category: string;
  section: "display" | "filter" | "sort";
};
```

- [ ] **Step 2: Categorize all suggestions by section**

Rules:
- Display section: `show *`, `hide *`, `list view`, `grid view`, `cards view`, `masonry view`, `youtube view`, `twitter view`, `size sm`, `size md`, `size lg`
- Filter section: `tag:`, `domain:`, `title:`, `url:`, `notes:`, `source:`, `added`, `visited`, `modified`, `visit count`, `rating:*` (if any)
- Sort section: `sort by date`, `sort by title`, `sort by visits`, `sort by rating`

Update `ALL_SUGGESTIONS` array with correct `section` for each entry.

- [ ] **Step 3: Add `getAutocompleteSuggestionsBySection` function**

```tsx
export function getAutocompleteSuggestionsBySection(
  prefix: string
): { display: AutocompleteOption[]; filter: AutocompleteOption[]; sort: AutocompleteOption[] } {
  if (!prefix.trim()) return { display: [], filter: [], sort: [] };
  const q = prefix.toLowerCase();
  const all = ALL_SUGGESTIONS.filter((s) => s.trigger.toLowerCase().includes(q));
  return {
    display: all.filter((s) => s.section === "display"),
    filter: all.filter((s) => s.section === "filter"),
    sort: all.filter((s) => s.section === "sort"),
  };
}
```

---

### Task 2: Create OmnibarSection component

**Files:**
- Create: `src/components/omnibar/omnibar-section.tsx`

**Description:** A reusable section container that holds pills for one category. Has a header label, a DnD context for pill reordering, and receives pills + handlers as props.

- [ ] **Step 1: Create OmnibarSection component**

```tsx
"use client";

import { type ReactNode } from "react";
import {
  DndContext,
  closestCenter,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  horizontalListSortingStrategy,
  arrayMove,
} from "@dnd-kit/sortable";
import type { OmnibarToken } from "@/types/omnibar";
import { OmnibarPill } from "./omnibar-pill";

type SectionInfo = {
  label: string;
  color: string;
  emptyMessage: string;
};

const SECTION_INFO: Record<string, SectionInfo> = {
  display: { label: "Display", color: "rgba(168,85,247,0.6)", emptyMessage: "show/hide elements, switch views" },
  filter:  { label: "Filter",  color: "rgba(16,185,129,0.6)",  emptyMessage: "tags, sources, dates, text" },
  sort:    { label: "Sort",    color: "rgba(59,130,246,0.6)",  emptyMessage: "sort by date, title, visits" },
};

type OmnibarSectionProps = {
  section: "display" | "filter" | "sort";
  tokens: OmnibarToken[];
  onUpdate: (updated: OmnibarToken) => void;
  onRemove: (id: string) => void;
  onReorder: (section: string, activeId: string, overId: string) => void;
  glassStyle?: OmnibarSectionGlassStyle;
};

type OmnibarSectionGlassStyle = {
  isLight: boolean;
  contentBg: string;
  cardBg: string;
  cardHoverBg: string;
  text: string;
  textSecondary: string;
  border: string;
};

export function OmnibarSection({
  section,
  tokens,
  onUpdate,
  onRemove,
  onReorder,
  glassStyle,
}: OmnibarSectionProps) {
  const info = SECTION_INFO[section];

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      onReorder(section, active.id as string, over.id as string);
    }
  };

  return (
    <div
      className="rounded-xl p-3"
      style={{
        background: glassStyle?.contentBg ?? "rgba(255,255,255,0.03)",
        border: `1px solid ${glassStyle?.border ?? "rgba(255,255,255,0.08)"}`,
      }}
    >
      <div
        className="text-[11px] font-semibold uppercase tracking-wide mb-2"
        style={{ color: info.color }}
      >
        {info.label}
      </div>
      {tokens.length === 0 ? (
        <div
          className="text-[11px] italic"
          style={{ color: glassStyle?.textSecondary ?? "rgba(255,255,255,0.4)" }}
        >
          {info.emptyMessage}
        </div>
      ) : (
        <DndContext collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext
            items={tokens.map((t) => t.id)}
            strategy={horizontalListSortingStrategy}
          >
            <div className="flex flex-wrap gap-1.5">
              {tokens.map((token) => (
                <OmnibarPill
                  key={token.id}
                  token={token}
                  onUpdate={onUpdate}
                  onRemove={onRemove}
                  isFocused={false}
                  onFocus={() => {}}
                  glassStyle={glassStyle}
                />
              ))}
            </div>
          </SortableContext>
        </DndContext>
      )}
    </div>
  );
}
```

---

### Task 3: Create SaveCollectionModal component

**Files:**
- Create: `src/components/save-collection-modal.tsx`

**Description:** A modal with an input for the collection name, called when the user clicks "Save as Collection" or edits an existing collection.

- [ ] **Step 1: Create SaveCollectionModal**

```tsx
"use client";

import { useState, useRef, useEffect } from "react";

type SaveCollectionModalProps = {
  open: boolean;
  initialName?: string;
  isEditing: boolean;
  onSave: (name: string) => Promise<void>;
  onClose: () => void;
  glassStyle?: {
    bg: string;
    border: string;
    blur: number;
    shadow: string;
    contentBg: string;
    isLight: boolean;
    text: string;
    textSecondary: string;
  };
};

export function SaveCollectionModal({
  open,
  initialName,
  isEditing,
  onSave,
  onClose,
  glassStyle,
}: SaveCollectionModalProps) {
  const [name, setName] = useState(initialName ?? "");
  const [saving, setSaving] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setName(initialName ?? "");
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open, initialName]);

  if (!open) return null;

  const handleSave = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onSave(name.trim());
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: "rgba(0,0,0,0.5)" }}
      onClick={onClose}
    >
      <div
        className="rounded-2xl p-6 w-full max-w-sm mx-4"
        style={{
          background: glassStyle?.bg ?? "rgba(11,14,20,0.95)",
          backdropFilter: glassStyle ? `blur(${glassStyle.blur}px)` : "blur(20px)",
          WebkitBackdropFilter: glassStyle ? `blur(${glassStyle.blur}px)` : "blur(20px)",
          border: `1px solid ${glassStyle?.border ?? "rgba(255,255,255,0.1)"}`,
          boxShadow: glassStyle?.shadow,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3
          className="text-[15px] font-semibold mb-3"
          style={{ color: glassStyle?.text ?? "#e2e8f0" }}
        >
          {isEditing ? "Edit Collection" : "Save as Collection"}
        </h3>
        <input
          ref={inputRef}
          type="text"
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") handleSave();
            if (e.key === "Escape") onClose();
          }}
          placeholder="Collection name..."
          className="w-full rounded-lg px-3 py-2 text-[13px] outline-none mb-4"
          style={{
            background: glassStyle?.contentBg ?? "rgba(255,255,255,0.05)",
            color: glassStyle?.text ?? "#e2e8f0",
            border: `1px solid ${glassStyle?.border ?? "rgba(255,255,255,0.1)"}`,
          }}
        />
        <div className="flex gap-2">
          <button
            onClick={onClose}
            className="flex-1 py-2 rounded-lg text-[13px] font-medium transition-colors"
            style={{
              background: "rgba(255,255,255,0.05)",
              color: glassStyle?.textSecondary ?? "rgba(255,255,255,0.6)",
              border: `1px solid ${glassStyle?.border ?? "rgba(255,255,255,0.08)"}`,
            }}
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={saving || !name.trim()}
            className="flex-1 py-2 rounded-lg text-[13px] font-medium transition-colors"
            style={{
              background: name.trim() ? "rgba(59,130,246,0.2)" : "rgba(255,255,255,0.05)",
              color: name.trim() ? "#60a5fa" : glassStyle?.textSecondary ?? "rgba(255,255,255,0.4)",
              border: `1px solid ${name.trim() ? "rgba(59,130,246,0.3)" : (glassStyle?.border ?? "rgba(255,255,255,0.08)")}`,
            }}
          >
            {saving ? "Saving..." : isEditing ? "Update" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
```

---

### Task 4: Restructure Omnibar component

**Files:**
- Modify: `src/components/omnibar/omnibar.tsx`

**Description:** Major restructure. The Omnibar now has:
1. An input row (wider, with search icon, text input, link count on right)
2. An expandable panel below (visible when focused) with three OmnibarSection components
3. Autocomplete results distributed across sections instead of a single dropdown
4. Top autocomplete result shown as a preview below the input text
5. Pills created via Enter/Tab go into their respective section instead of inline
6. Focus/blur toggles expanded/collapsed state
7. Save button external (handled in page.tsx)

- [ ] **Step 1: Update state and imports**

```tsx
import { useState, useRef, useCallback, useMemo, useEffect } from "react";
import type { OmnibarToken } from "@/types/omnibar";
import type { FilterRules, DisplaySettings } from "@/types/index";
import { parseInput } from "@/lib/omnibar-parser";
import { compileTokens } from "@/lib/omnibar-compiler";
import { SearchIcon } from "@/components/icons";
import { OmnibarInput } from "./omnibar-input";
import { OmnibarSection } from "./omnibar-section";
import { getAutocompleteSuggestionsBySection, type AutocompleteOption } from "./omnibar-autocomplete";
import { arrayMove } from "@dnd-kit/sortable";
```

- [ ] **Step 2: Add expanded state and focus handlers**

In the Omnibar component, add:
```tsx
const [isExpanded, setIsExpanded] = useState(false);

const handleFocus = useCallback(() => {
  setIsExpanded(true);
  onSearchModeChange?.(true);
}, [onSearchModeChange]);

const handleBlur = useCallback(() => {
  // Delayed collapse — allows click on autocomplete item or pill
  setTimeout(() => {
    setIsExpanded(false);
    onSearchModeChange?.(false);
  }, 200);
}, [onSearchModeChange]);
```

- [ ] **Step 3: Compute tokens per section**

```tsx
const tokensBySection = useMemo(() => {
  const display: OmnibarToken[] = [];
  const filter: OmnibarToken[] = [];
  const sort: OmnibarToken[] = [];
  for (const t of tokens) {
    if (t.type === "sort") sort.push(t);
    else if (t.type === "view-setting" || t.type === "display-elements") display.push(t);
    else filter.push(t);
  }
  return { display, filter, sort };
}, [tokens]);
```

- [ ] **Step 4: Compute autocomplete by section**

```tsx
const autocompleteBySection = useMemo(() => {
  if (!inputValue.trim()) return { display: [], filter: [], sort: [] };
  return getAutocompleteSuggestionsBySection(inputValue.trim());
}, [inputValue]);
```

- [ ] **Step 5: Flatten autocomplete for keyboard nav**

```tsx
const flatAutocomplete = useMemo(() => {
  return [
    ...autocompleteBySection.display,
    ...autocompleteBySection.filter,
    ...autocompleteBySection.sort,
  ];
}, [autocompleteBySection]);
```

- [ ] **Step 6: Handle section reorder**

```tsx
const handleSectionReorder = useCallback(
  (section: string, activeId: string, overId: string) => {
    setTokens((prev) => {
      const sectionTokens = prev.filter((t) => {
        if (section === "sort") return t.type === "sort";
        if (section === "display") return t.type === "view-setting" || t.type === "display-elements";
        return t.type !== "sort" && t.type !== "view-setting" && t.type !== "display-elements";
      });
      const oldIndex = sectionTokens.findIndex((t) => t.id === activeId);
      const newIndex = sectionTokens.findIndex((t) => t.id === overId);
      const reordered = arrayMove(sectionTokens, oldIndex, newIndex);

      // Rebuild full tokens array preserving order of other sections
      const nonSection = prev.filter((t) => !sectionTokens.includes(t));
      return [...reordered, ...nonSection]; // simple append
    });
  },
  []
);
```

Wait — the reorder needs to be smarter. Pills from different sections should stay in their sections but within a section they can be reordered. A simpler approach: reorder within the section, keeping all other tokens in place.

Actually, since tokens are a flat array but we render in sections, reordering within a section should just swap positions in the flat array among tokens that belong to that section. Let me simplify:

```tsx
const handleSectionReorder = useCallback(
  (section: string, activeId: string, overId: string) => {
    setTokens((prev) => {
      // Get indices for this section's tokens only
      const sectionIndices = prev
        .map((t, i) => ({ token: t, index: i }))
        .filter(({ token }) => getTokenSection(token.type) === section);

      const activeIdx = sectionIndices.findIndex(({ token }) => token.id === activeId);
      const overIdx = sectionIndices.findIndex(({ token }) => token.id === overId);
      if (activeIdx < 0 || overIdx < 0) return prev;

      // Get the actual indices in the full array
      const fullIndices = sectionIndices.map(({ index }) => index);
      const newFullIndices = arrayMove(fullIndices, activeIdx, overIdx);

      const result = [...prev];
      for (let i = 0; i < fullIndices.length; i++) {
        result[newFullIndices[i]] = prev[fullIndices[i]];
      }
      return result;
    });
  },
  []
);
```

- [ ] **Step 7: Restructure render — input row**

```tsx
return (
  <div ref={containerRef} className="relative">
    {/* Input row */}
    <div
      className={`flex items-center gap-2 px-4 py-2.5 rounded-xl border min-h-[46px] ${className ?? ""}`}
      style={{
        background: glassStyle?.bg ?? "rgba(0,0,0,0.2)",
        borderColor: isExpanded && glassStyle?.isLight
          ? "rgba(0,0,0,0.15)"
          : (glassStyle?.border ?? "rgba(255,255,255,0.1)"),
        backdropFilter: glassStyle ? `blur(${glassStyle.blur}px)` : undefined,
        WebkitBackdropFilter: glassStyle ? `blur(${glassStyle.blur}px)` : undefined,
        boxShadow: glassStyle?.shadow,
        transition: "border-color 0.15s ease, border-radius 0.15s ease",
        borderBottomLeftRadius: isExpanded ? "0" : undefined,
        borderBottomRightRadius: isExpanded ? "0" : undefined,
      }}
      onClick={() => inputRef.current?.focus()}
    >
      <SearchIcon className="w-4 h-4 shrink-0" style={{ color: glassStyle?.textSecondary ?? "rgba(255,255,255,0.4)" }} />

      <OmnibarInput
        ref={inputRef}
        value={inputValue}
        onChange={handleInputChange}
        onParse={handleParse}
        onKeyDown={handleAutocompleteKeyDown}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onFocusLastPill={() => {}}
        glassStyle={
          glassStyle
            ? { isLight: glassStyle.isLight, text: glassStyle.text, textSecondary: glassStyle.textSecondary }
            : undefined
        }
      />

      {/* Link count */}
      <span className="text-[11px] shrink-0" style={{ color: glassStyle?.textMuted ?? "rgba(255,255,255,0.3)" }}>
        {totalCount} links
      </span>
    </div>

    {/* Expanded panel */}
    {isExpanded && (
      <div
        className="border border-t-0 rounded-b-xl overflow-hidden"
        style={{
          background: glassStyle?.bg ?? "rgba(0,0,0,0.2)",
          borderColor: glassStyle?.border ?? "rgba(255,255,255,0.1)",
          backdropFilter: glassStyle ? `blur(${glassStyle.blur}px)` : undefined,
          WebkitBackdropFilter: glassStyle ? `blur(${glassStyle.blur}px)` : undefined,
          boxShadow: glassStyle?.shadow,
        }}
      >
        <div className="p-3 space-y-2.5">
          {/* Top result preview */}
          {flatAutocomplete.length > 0 && (
            <div
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-[12px]"
              style={{
                background: glassStyle?.isLight ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.06)",
                color: glassStyle?.text ?? "#e2e8f0",
              }}
            >
              <span className="font-medium">{flatAutocomplete[selectedAutocomplete].trigger}</span>
              <span className="text-[11px]" style={{ color: glassStyle?.textSecondary ?? "rgba(255,255,255,0.5)" }}>
                {flatAutocomplete[selectedAutocomplete].description}
              </span>
            </div>
          )}

          {/* Three sections */}
          <OmnibarSection
            section="display"
            tokens={tokensBySection.display}
            onUpdate={handleUpdateToken}
            onRemove={handleRemoveToken}
            onReorder={handleSectionReorder}
            glassStyle={glassStyle ? {
              isLight: glassStyle.isLight,
              contentBg: glassStyle.contentBg,
              cardBg: glassStyle.cardBg,
              cardHoverBg: glassStyle.cardHoverBg,
              text: glassStyle.text,
              textSecondary: glassStyle.textSecondary,
              border: glassStyle.border,
            } : undefined}
          />
          <OmnibarSection
            section="filter"
            tokens={tokensBySection.filter}
            onUpdate={handleUpdateToken}
            onRemove={handleRemoveToken}
            onReorder={handleSectionReorder}
            glassStyle={glassStyle ? {
              isLight: glassStyle.isLight,
              contentBg: glassStyle.contentBg,
              cardBg: glassStyle.cardBg,
              cardHoverBg: glassStyle.cardHoverBg,
              text: glassStyle.text,
              textSecondary: glassStyle.textSecondary,
              border: glassStyle.border,
            } : undefined}
          />
          <OmnibarSection
            section="sort"
            tokens={tokensBySection.sort}
            onUpdate={handleUpdateToken}
            onRemove={handleRemoveToken}
            onReorder={handleSectionReorder}
            glassStyle={glassStyle ? {
              isLight: glassStyle.isLight,
              contentBg: glassStyle.contentBg,
              cardBg: glassStyle.cardBg,
              cardHoverBg: glassStyle.cardHoverBg,
              text: glassStyle.text,
              textSecondary: glassStyle.textSecondary,
              border: glassStyle.border,
            } : undefined}
          />
        </div>
      </div>
    )}
  </div>
);
```

- [ ] **Step 8: Add `totalCount` prop to Omnibar**

```tsx
type OmnibarProps = {
  onChange: (result: { filters: FilterRules; display: DisplaySettings }) => void;
  initialTokens?: OmnibarToken[];
  className?: string;
  totalCount?: number;
  glassStyle?: { ... };
  onSearchModeChange?: (active: boolean) => void;
};
```

- [ ] **Step 9: Update autocomplete keyboard nav to use flatAutocomplete and section awareness**

The `handleAutocompleteKeyDown` needs to work with `flatAutocomplete` instead of `autocompleteOptions`. When Enter/Tab creates a pill, the pill goes into the appropriate section.

The key change: `applyAutocomplete` and `applyAutocompleteAndParse` should parse and add the token to `tokens`, then clear `inputValue`.

For Enter (select autocomplete → add as pill): call `handleParse` with the inserted text, but have handleParse insert into tokens and clear input.

```tsx
const handleAutocompleteKeyDown = useCallback((e: React.KeyboardEvent) => {
  if (!isExpanded || flatAutocomplete.length === 0) return false;

  switch (e.key) {
    case "ArrowDown":
      e.preventDefault();
      setSelectedAutocomplete((i) => (i + 1) % flatAutocomplete.length);
      return true;
    case "ArrowUp":
      e.preventDefault();
      setSelectedAutocomplete((i) => (i - 1 + flatAutocomplete.length) % flatAutocomplete.length);
      return true;
    case "Tab":
      e.preventDefault();
      // Parse the selected suggestion as a pill → goes into the right section
      {
        const opt = flatAutocomplete[selectedAutocomplete];
        const result = parseInput(opt.insertText, tokens);
        setTokens(result.tokens);
        setInputValue(result.remainingText);
      }
      return true;
    case "Enter":
      e.preventDefault();
      {
        const opt = flatAutocomplete[selectedAutocomplete];
        const result = parseInput(opt.insertText, tokens);
        setTokens(result.tokens);
        setInputValue(result.remainingText);
      }
      return true;
    case "Escape":
      e.preventDefault();
      inputRef.current?.blur();
      return true;
  }
  return false;
}, [isExpanded, flatAutocomplete, selectedAutocomplete, tokens]);
```

- [ ] **Step 10: Remove old inline pill rendering and DnD from input row**

The input row no longer renders pills (they're in sections). Remove the `DndContext` and `SortableContext` with `OmnibarPill` from inside the input row div. Only keep the search icon, input, and link count.

Also remove `onFocusLastPill` and handleRemoveToken calls from pills inline (since pills are now in sections).

---

### Task 5: Update page.tsx — save modal, collection name, link count, orchestration

**Files:**
- Modify: `src/app/page.tsx`

**Description:** 
1. Add save-as-collection button to the right of the search bar (visible when any pills exist)
2. Show collection name next to "starboard" logo when editing
3. Pass `totalCount` to Omnibar
4. Use the SaveCollectionModal
5. Remove the old save toolbar (now handled by save button + modal)
6. Remove old collection name editing in the header

- [ ] **Step 1: Add modal state and handlers**

```tsx
const [showSaveModal, setShowSaveModal] = useState(false);
const [saveModalInitialName, setSaveModalInitialName] = useState("");
const [saveModalIsEditing, setSaveModalIsEditing] = useState(false);
```

- [ ] **Step 2: Add save button next to search bar**

In the header, to the right of the Omnibar:
```tsx
{tokens.length > 0 && (
  <button
    onClick={() => {
      setSaveModalInitialName(collectionName || "");
      setSaveModalIsEditing(!!editingId);
      setShowSaveModal(true);
    }}
    className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-[12px] font-medium transition-colors shrink-0"
    style={{
      background: glassContentBg,
      color: glassText,
      border: `1px solid ${glassBorder}`,
    }}
  >
    <SaveIcon className="w-3.5 h-3.5" />
    {editingId ? "Update" : "Save"}
  </button>
)}
```

- [ ] **Step 3: Add collection name next to logo**

```tsx
<button className="text-[22px] font-normal tracking-tight cursor-pointer"
  style={{ fontFamily: "var(--font-display)", color: "#ffffff", textShadow: "0 1px 3px rgba(0,0,0,0.5)" }}
>
  starboard
</button>
{editingId && collectionName && (
  <span className="text-[15px] font-normal ml-2" style={{ color: "rgba(255,255,255,0.6)", textShadow: "0 1px 3px rgba(0,0,0,0.3)" }}>
    / {collectionName}
  </span>
)}
```

- [ ] **Step 4: Add SaveCollectionModal in the render**

```tsx
<SaveCollectionModal
  open={showSaveModal}
  initialName={saveModalInitialName}
  isEditing={saveModalIsEditing}
  onSave={handleSave}
  onClose={() => setShowSaveModal(false)}
  glassStyle={{
    bg: glassBg,
    border: glassBorder,
    blur: glassBlur,
    shadow: glassShadowStyle,
    contentBg: glassContentBg,
    isLight: isGlassLight,
    text: glassText,
    textSecondary: glassTextSecondary,
  }}
/>
```

- [ ] **Step 5: Remove old save toolbar (lines ~806-868)**

The old fixed toolbar at `top: 88px` with the back arrow, link count, edit/save buttons is replaced by the new save button + modal. Remove the entire `<div className="fixed left-0 right-0 z-15 ...">` block.

- [ ] **Step 6: Pass initialTokens to Omnibar for state restoration**

Pass `tokens` from page state (not filters) so when re-focusing, pills restore:

```tsx
<Omnibar
  onChange={handleOmnibarChange}
  initialTokens={omnibarTokens}
  totalCount={searchResults.length}
  ...
/>
```

Add `omnibarTokens` state to page:
```tsx
const [omnibarTokens, setOmnibarTokens] = useState<OmnibarToken[]>([]);
```

This needs integration with the Omnibar — Omnibar should call `onChange` with compiled results AND expose tokens via a callback or ref.

Actually, simpler: store tokens inside page.tsx and pass them down. The Omnibar already has `initialTokens` and calls `onChange` with compiled results. But we also need the tokens back. Let me add an `onTokensChange` callback.

---

### Task 6: Wire it all together and remove old search toolbar

**Files:**
- Modify: `src/app/page.tsx`

**Description:** Remove the old fixed save toolbar, wire up the Omnibar with token state, clean up search mode behavior.

- [ ] **Step 1: Remove the old save toolbar**

Delete the `<div className="fixed left-0 right-0 z-15 ...">` block (lines ~806-868 in the current file) and its content. This is no longer needed since the save button is next to the search bar.

- [ ] **Step 2: Simplify page.js search mode**

Remove the `setSearchMode(true)` call from Omnibar change handler — search mode is now controlled by focus. Keep searchMode for determining whether to show DashboardResultsList vs collection grid.

Actually, re-reading the requirements: "When the user unfocuses the search bar it should shrink back and hide the expanded area and go back to showing the dashboard instead of search results."

So on blur, we go back to dashboard. On re-focus, pills restore and results show. This means `searchMode` should track whether the search bar is focused (not whether it has content).

Change: `searchMode` = omnibar is focused. When unfocused, hide search results and show dashboard.

But the user also said "reopening the search brings back the pills from the previous search." So pills/filters persist even when collapsed. When re-focused, the same filters apply and results re-appear.

This means we compile tokens and call onChange on every token change, regardless of focus state. But the search results visiblity depends on focus.

Simplify: toggle search results visibility based on focus. Keep compiled results always computed. Show results when focused, dashboard when not.

- [ ] **Step 3: Add `onTokensChange` callback to Omnibar**

Omnibar needs to report tokens back to page.tsx so they persist across re-focus. Add:

```tsx
onTokensChange?: (tokens: OmnibarToken[]) => void;
```

Called in the Omnibar whenever `setTokens` is called.

- [ ] **Step 4: Pass omnibarTokens from page**

```tsx
const [omnibarTokens, setOmnibarTokens] = useState<OmnibarToken[]>([]);

<Omnibar
  initialTokens={omnibarTokens}
  onTokensChange={setOmnibarTokens}
  totalCount={searchResults.length}
  ...
/>
```

---

### Task 7: Remove dead code, test build

**Files:**
- Modify: `src/app/page.tsx`
- Check: `src/components/omnibar/omnibar-pill.tsx` (remove unused `onFocusLastPill` path)
- Check: `src/components/omnibar/omnibar-input.tsx` (remove unused `onFocusLastPill` prop)

- [ ] **Step 1: Remove unused code**
  - Remove `searchInputRef` from page.tsx if no longer used
  - Remove old save toolbar
  - Remove unsaved changes modal if no longer reachable
  - Remove `onFocusLastPill` from OmnibarInput props
  - Remove `onFocusLastPill` from Omnibar call

- [ ] **Step 2: Build check**

```bash
cd /Current/Projects/starboard && npm run build
```

Expected: clean build

- [ ] **Step 3: Final commit**

```bash
git add -A && git commit -m "feat: expandable search bar with sectioned pills, save modal, collection display"
```
