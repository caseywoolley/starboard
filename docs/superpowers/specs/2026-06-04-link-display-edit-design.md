# Link Display & Edit System Design

**Date:** 2026-06-04
**Status:** Approved

## Overview

Redesign how links are displayed across Starboard (search results and collection cards), add inline rating editing, a link edit slide-out panel, and a unified size scale system. The goal is visual consistency, clean readability, and flexibility across all view types and data combinations.

## Subsystems

1. Unified LinkItem component
2. Size scale system (rename + text scaling)
3. Star rating component (custom SVG)
4. Link edit panel (right slide-out)
5. Theme-aware slide-out panels
6. Updated display defaults

---

## 1. Unified LinkItem Component

### Architecture

- **New file:** `src/components/link-item.tsx`
- A single shared component that renders all link data fields. It has no opinion about its container.
- **Search page** wraps each LinkItem in an independent glass card (border, shadow, backdrop-blur). Links are the primary element.
- **Dashboard collection cards** render LinkItems as flat rows/tiles inside the collection's shared glass container. Collections are the primary element.
- The LinkItem itself is identical in both places. The only difference is what wraps it.

### Props

```ts
type LinkItemProps = {
  link: EnrichedLink;
  display: DisplaySettings;
  size: "sm" | "md" | "lg";
  glass: GlassTheme;
  onRatingChange: (linkId: string, rating: number) => void;
  onEdit: (linkId: string) => void;
  onContextMenu: (e: React.MouseEvent, linkId: string) => void;
};
```

### List Mode Layout (compact horizontal, CSS grid columns)

Each row is a CSS grid:

```
[favicon] [title+desc: 1fr] [rating: auto] [visits: auto] [date: auto] [edit-icon: auto]
```

- Favicon is **top-aligned** (not vertically centered).
- The title/description column is the only flexible one (`1fr`). All others use `auto` with `min-width` for consistent vertical alignment across rows.
- Columns that are toggled off via DisplaySettings are simply not rendered; the grid adapts.
- Description is a single truncated line below the title within the same grid cell.

Grid template per size:
- **sm:** `16px 1fr auto auto auto auto`
- **md:** `32px 1fr auto auto auto auto`
- **lg:** `64px 1fr auto auto auto auto`

Rating column `min-width`: sm=56px, md=80px, lg=100px.
Visits column `min-width`: sm=44px, md=50px, lg=56px.
Date column `min-width`: sm=48px, md=52px, lg=56px.

### Grid/Card Mode Layout (vertical stacking)

Each card tile uses vertical stacking:
1. **Row 1:** favicon + title (flex, top-aligned)
2. **Row 2:** description (line-clamp 2)
3. **Row 3:** rating + tag pills + metadata (flex-wrap)

Tags render as small pills. Metadata (visits, date) is right-aligned with `margin-left: auto`.

### Interaction

- **Primary click** on the link item navigates to the URL (`target="_blank"`).
- **Star rating click** calls `onRatingChange` with `e.stopPropagation()` / `e.preventDefault()` to prevent navigation. Stars are always interactive inline.
- **Edit icon** appears on hover (top-right area). Clicking it calls `onEdit`. Visible only on hover (opacity transition).
- **Right-click** triggers `onContextMenu` for a context menu with "Edit", "Open in new tab", "Copy URL" options.

### Rendering Changes

- Remove duplicate link rendering code from `page.tsx` (`DashboardResultsList`) and `collection-card.tsx`.
- Both import and use `<LinkItem>` instead.
- `page.tsx` wraps each `<LinkItem>` in the glass card wrapper (existing search card styling).
- `collection-card.tsx` renders `<LinkItem>` directly as flat rows/tiles.

---

## 2. Size Scale System

### Rename

- `DisplaySettings.faviconSize` is renamed to `DisplaySettings.size`.
- Internal values remain `"sm" | "md" | "lg"`.
- Omnibar commands: `size sm`, `size md`, `size lg` (also accept `size small`, `size medium`, `size large`).

### Scale Table

A single `SIZE_SCALES` constant maps size keys to all pixel values:

| Element             | Small (sm) | Medium (md) | Large (lg) |
|---------------------|-----------|-------------|------------|
| Favicon             | 16px      | 32px        | 64px       |
| Title font          | 11px      | 13px        | 14px       |
| Description font    | 9px       | 10px        | 11px       |
| Metadata font       | 9px       | 10px        | 11px       |
| Tag pill font       | 8px       | 9px         | 10px       |
| Star icon           | 10px      | 14px        | 18px       |
| Star gap            | 1px       | 1px         | 1.5px      |
| Item padding (list) | 5px 10px  | 7px 12px    | 9px 14px   |
| Item padding (grid) | 6px 8px   | 8px 10px    | 10px 12px  |
| Row/grid gap        | 4px       | 6px         | 8px        |
| Favicon radius      | 3px       | 4px         | 6px        |

### Implementation

- Define `SIZE_SCALES` in `src/components/link-item.tsx` (or a shared constants file).
- Both LinkItem and the virtualizer row-height calculators read from it.
- Migration: update the default JSON string in schema.ts (`faviconSize` -> `size`), update the omnibar parser to accept the new field name while remaining backward-compatible with `faviconSize` in stored data.

---

## 3. Star Rating Component

### File

`src/components/star-rating.tsx`

### Props

```ts
type StarRatingProps = {
  value: number;          // 0-5 (integer, full stars only)
  onChange?: (value: number) => void;  // omit for read-only
  size?: number;          // px (default 14)
  readOnly?: boolean;     // explicit read-only flag
};
```

### Visual Design

- **SVG star path:** single constant, reusable. Can be swapped for other shapes (hearts, fire, etc.) in the future.
- **Gradient fill:** linear gradient from bottom to top, warm orange (#d97706) at base to golden yellow (#fbbf24) at top. Defined as an SVG `<linearGradient>`.
- **Empty stars:** `rgba(255,255,255,0.08)` fill (dark mode) or `rgba(0,0,0,0.06)` fill (light mode). The component should accept theme colors or derive them.
- **Full stars only** for now. No half-star support.
- **Star gap:** 1px (sm), 1px (md), 1.5px (lg), 2px (edit modal at 24px).

### Interactive Behavior

- Click a star to set that rating.
- Click the same star again to clear the rating (set to 0).
- `e.stopPropagation()` and `e.preventDefault()` on all click handlers to prevent link navigation.
- **Bounce animation on select:** subtle scale keyframe (1.0 -> 1.25 -> 1.0) over ~200ms on the clicked star. CSS animation class applied then removed.
- **Hover preview:** when hovering over star N, stars 1..N show the filled gradient (preview state). Revert on mouse leave. Only when `onChange` is provided.

### Sizes Used

| Context      | Size |
|--------------|------|
| LinkItem sm  | 10px |
| LinkItem md  | 14px |
| LinkItem lg  | 18px |
| Edit panel   | 24px |

---

## 4. Link Edit Panel (Right Slide-out)

### File

`src/components/link-edit-panel.tsx`

### Trigger

- **Hover edit icon:** small pencil icon appears on hover in the link item (top-right area). Clicking opens the edit panel.
- **Right-click context menu:** "Edit" option in the context menu opens the edit panel.

### Layout

Reuses the same slide-out pattern as the settings panel:
- Fixed position, right edge, full height, `w-80`.
- `translateX` transition for open/close.
- Backdrop overlay (click to close/save).
- Escape key to close.

### Fields (top to bottom)

1. **Header:** favicon + "Edit Link" title + close button. URL shown below as read-only text (click to copy).
2. **Title:** editable text input. "Revert to original" button that restores the title from the website's original `<title>`. This requires storing the original title on the link record (new field: `originalTitle`).
3. **Description:** editable textarea, auto-grows.
4. **Rating:** interactive StarRating component at 24px size.
5. **Tags:** pill display of current tags with `x` to remove. Inline "add tag" input with autocomplete from existing facet definitions of type `tag`.
6. **Future facets slot:** extensible area. New facet types will render here automatically as they are added.

### Footer

- Cancel button (reverts changes).
- Save button (persists changes).

### Save Behavior

- Optimistic: update TanStack DB collections immediately, then persist to SQLite via API.
- Rating changes use the existing facet system (link_facets with type "rating").
- Tag changes use the existing facet system (link_facets with type "tag").
- Title and description changes update the link record directly.

### Data Requirements

- **New field on links table:** `original_title TEXT` -- stores the title as originally captured from the website. Populated on link creation/import. The existing `title` field becomes the user-editable version. Migration: for existing links, copy `title` into `original_title` so every link has a baseline to revert to.
- **API route:** `PATCH /api/links/[id]` to update title, description.
- **API route:** `PATCH /api/links/[id]/rating` to update rating (creates/updates link_facet).
- **API route:** `POST /api/links/[id]/tags` and `DELETE /api/links/[id]/tags/[tagId]` for tag management.

---

## 5. Theme-Aware Slide-out Panels

### Problem

The settings panel (`settings-panel.tsx`) currently uses hardcoded dark-mode classes (`text-white`, `border-white/10`, `bg-white/5`) and the static `--sb-*` CSS variables which are dark-only. When the user switches to glass-light theme, the settings panel stays dark.

### Solution

Both the settings panel and the new edit panel receive the current `GlassTheme` as a prop and use its colors for all styling via inline styles.

- **Panel background:** solid opaque surface (not glass-styled, no backdrop-blur on the panel itself).
  - Dark mode: `#111620`
  - Light mode: `#f8f9fa`
- **Text colors:** from `glass.text`, `glass.textSecondary`, `glass.textMuted`.
- **Border colors:** from `glass.cardBorder`.
- **Input backgrounds:** from `glass.cardItemBg`.
- **Hover states:** from `glass.hoverBg`.

### Scope

- Refactor `settings-panel.tsx` to accept `GlassTheme` prop and replace hardcoded values.
- Build `link-edit-panel.tsx` using `GlassTheme` from the start.

---

## 6. Updated Display Defaults

### New Defaults

| Setting         | Old Default | New Default |
|-----------------|-------------|-------------|
| showFavicon     | true        | true        |
| showTitle       | true        | true        |
| showDescription | false       | **true**    |
| showRating      | false       | **true**    |
| showVisitCount  | false       | **true**    |
| showDates       | false       | **true**    |
| showSource      | false       | false       |
| size            | sm          | sm          |
| viewMode        | icons       | icons       |

### Migration

- Update the default JSON string in `schema.ts` for the `display_settings` column default.
- Update the TypeScript default object in `types/index.ts`.
- Write a one-time SQL migration to update existing collection rows whose `display_settings` still match the old defaults (all four fields were `false`). Collections with user-customized settings are left alone.
- Update the search view's default display settings in `page.tsx`.

---

## Context Menu

### Items

When right-clicking a link:
1. **Edit** -- opens the edit panel
2. **Open in new tab** -- `window.open(url, '_blank')`
3. **Copy URL** -- copies to clipboard
4. Separator
5. **Delete** -- removes the link (with confirmation)

### Implementation

- New component: `src/components/link-context-menu.tsx`
- Positioned at click coordinates.
- Closes on click outside, Escape, or scroll.
- Theme-aware (uses GlassTheme colors).

---

## Files Changed / Created

### New Files
- `src/components/link-item.tsx` -- unified link display component
- `src/components/star-rating.tsx` -- SVG star rating component
- `src/components/link-edit-panel.tsx` -- right slide-out edit panel
- `src/components/link-context-menu.tsx` -- right-click context menu

### Modified Files
- `src/components/collection-card.tsx` -- remove inline link rendering, use LinkItem
- `src/app/page.tsx` (`DashboardResultsList`) -- remove inline link rendering, use LinkItem
- `src/components/settings-panel.tsx` -- accept GlassTheme prop, replace hardcoded dark colors
- `src/types/index.ts` -- rename `faviconSize` to `size` in DisplaySettings, update defaults
- `src/db/schema.ts` -- add `original_title` column to links, update display_settings default JSON
- `src/lib/starboard-db.ts` -- add `originalTitle` to LinkRecord type
- `src/lib/starboard-context.tsx` -- add mutation handlers for link editing (title, description, rating, tags)
- `src/lib/omnibar-parser.ts` -- accept `size` as alias for `faviconSize`
- `src/lib/omnibar-compiler.ts` -- emit `size` instead of `faviconSize`
- `src/lib/glass-theme.ts` -- add panel surface colors for dark/light
- `src/db/migrations/` -- new migration for `original_title` column and display defaults update
