# Link Display & Edit System Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Unify link rendering across search and collection views with consistent sizing, inline star ratings, a link edit panel, and theme-aware UI.

**Architecture:** Extract a shared LinkItem component used by both search results and collection cards. Build a custom SVG StarRating component. Add a right slide-out LinkEditPanel reusing the settings panel pattern. Refactor DisplaySettings to use a unified size scale. Make all panels theme-aware via GlassTheme.

**Tech Stack:** React, TypeScript, TanStack DB (local-first), SVG, CSS Grid, Drizzle ORM/SQLite

**Spec:** docs/superpowers/specs/2026-06-04-link-display-edit-design.md

---

## File Map

### New Files
- src/components/star-rating.tsx -- Custom SVG star rating (read-only + interactive)
- src/components/link-item.tsx -- Unified link display component (list + grid modes)
- src/components/link-edit-panel.tsx -- Right slide-out edit panel
- src/components/link-context-menu.tsx -- Right-click context menu
- src/db/migrations/0003_add_original_title_and_defaults.sql -- Schema migration

### Modified Files
- src/types/index.ts -- Rename faviconSize to size, update defaults
- src/lib/glass-theme.ts -- Add panel surface colors
- src/db/schema.ts -- Add original_title column to links
- src/lib/starboard-db.ts -- Add originalTitle to LinkRecord, EnrichedLink
- src/lib/starboard-context.tsx -- Add link edit mutations, tag mutations
- src/lib/omnibar-parser.ts -- Accept "size" as field name
- src/lib/omnibar-compiler.ts -- Emit "size" instead of "faviconSize"
- src/components/collection-card.tsx -- Replace inline rendering with LinkItem
- src/app/page.tsx -- Replace DashboardResultsList inline rendering with LinkItem, update defaults
- src/components/settings-panel.tsx -- Accept GlassTheme prop, theme-aware colors
- src/lib/db.ts -- Add original_title to safe columns
- src/app/api/preload/route.ts -- Include originalTitle in link data
- src/lib/data.ts -- Add SettingsData.backgroundBlur if missing

---
## Task 1: Update Types and Size Scale

**Files:**
- Modify: src/types/index.ts (lines 49-61)

- [ ] **Step 1: Update DisplaySettings type**

In src/types/index.ts, replace the DisplaySettings type:

Old (lines 49-61):
  faviconSize?: "sm" | "md" | "lg";

New:
  size?: "sm" | "md" | "lg";

Keep faviconSize as an optional deprecated alias for backward compat with stored data:
  /** @deprecated Use size instead */
  faviconSize?: "sm" | "md" | "lg";

- [ ] **Step 2: Update default DisplaySettings**

Wherever defaultDisplay is defined, update to new defaults. The primary location is src/app/page.tsx lines 42-52. Change to:

  const defaultDisplay: DisplaySettings = {
    viewMode: "list",
    showFavicon: true,
    showTitle: true,
    showDescription: true,
    showRating: true,
    showDates: true,
    showVisitCount: true,
    showSource: false,
    size: "sm",
  };

Also update src/lib/starboard-context.tsx line 306 inside createCollection -- the inline displaySettings default:

  displaySettings: payload.displaySettings ?? {
    viewMode: "list",
    showFavicon: true,
    showTitle: true,
    showDescription: true,
    showRating: true,
    showDates: true,
    showVisitCount: true,
    showSource: false,
    size: "sm",
  },

- [ ] **Step 3: Update omnibar parser**

In src/lib/omnibar-parser.ts line 67, change:
  setting: "faviconSize",
to:
  setting: "size",

- [ ] **Step 4: Update omnibar compiler**

In src/lib/omnibar-compiler.ts around line 100, change:
  } else if (token.setting === "faviconSize") {
    display.faviconSize = token.value as DisplaySettings["faviconSize"];
to:
  } else if (token.setting === "size" || token.setting === "faviconSize") {
    display.size = token.value as DisplaySettings["size"];

- [ ] **Step 5: Add backward compat helper**

All code that reads faviconSize needs to fall through to size. Add a helper at the top of src/types/index.ts:

  export function getSize(ds: DisplaySettings): "sm" | "md" | "lg" {
    return ds.size ?? ds.faviconSize ?? "sm";
  }

- [ ] **Step 6: Verify build compiles**

Run: npm run build (or next build)
Fix any type errors from the rename.

- [ ] **Step 7: Commit**

  git add src/types/index.ts src/app/page.tsx src/lib/starboard-context.tsx src/lib/omnibar-parser.ts src/lib/omnibar-compiler.ts
  git commit -m "refactor: rename faviconSize to size, update display defaults"

---
## Task 2: Star Rating Component

**Files:**
- Create: src/components/star-rating.tsx

- [ ] **Step 1: Create the StarRating component**

Create src/components/star-rating.tsx with the following implementation:

Props:
  - value: number (0-5, integer)
  - onChange?: (value: number) => void
  - size?: number (px, default 14)
  - readOnly?: boolean
  - gap?: number (px, default 1)
  - className?: string

Constants:
  - STAR_PATH = "M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"
  - GRADIENT_ID = "star-gradient" (use a unique ID per instance to avoid SVG ID conflicts -- append a useId() or random suffix)
  - Gradient stops: offset 0% = #d97706 (warm orange), offset 100% = #fbbf24 (golden yellow), direction bottom-to-top (y1=1, y2=0)
  - Empty fill dark: rgba(255,255,255,0.08)
  - Empty fill light: rgba(0,0,0,0.06) -- accept via optional prop or detect from context

Behavior:
  - Render 5 SVG stars at the given size.
  - Filled stars (index < value) use the gradient fill.
  - Empty stars use the empty fill.
  - If onChange is provided and readOnly is not true:
    - onClick on star N: if value === N+1, call onChange(0) (clear). Else call onChange(N+1).
    - Call e.stopPropagation() and e.preventDefault() on click.
    - onMouseEnter on star N: set hoverIndex state to N. Stars 0..N show gradient (preview).
    - onMouseLeave on the container: clear hoverIndex.
  - Bounce animation: when a star is clicked, apply a CSS keyframe animation to that star:
    @keyframes star-bounce { 0% { transform: scale(1) } 50% { transform: scale(1.25) } 100% { transform: scale(1) } }
    Duration: 200ms. Apply via a transient className or inline style.
  - The component should be a flex container with the configured gap.

- [ ] **Step 2: Verify it renders**

Import StarRating temporarily in page.tsx or a test page and render at different sizes (10, 14, 18, 24) with different values to verify gradient, sizing, bounce animation, and click behavior all work.

- [ ] **Step 3: Commit**

  git add src/components/star-rating.tsx
  git commit -m "feat: add custom SVG star rating component"

---
## Task 3: Schema Migration -- original_title + Display Defaults

**Files:**
- Create: src/db/migrations/0003_add_original_title_and_defaults.sql
- Modify: src/db/schema.ts (lines 6-34)
- Modify: src/lib/db.ts (safe columns array)
- Modify: src/lib/starboard-db.ts (LinkRecord type, lines 12-23)
- Modify: src/app/api/preload/route.ts

- [ ] **Step 1: Add original_title to schema.ts**

In src/db/schema.ts, after the `title` column in the links table (around line 11), add:
  originalTitle: text("original_title"),

- [ ] **Step 2: Create the migration SQL**

Create src/db/migrations/0003_add_original_title_and_defaults.sql:

  ALTER TABLE links ADD COLUMN original_title TEXT;--> statement-breakpoint
  UPDATE links SET original_title = title WHERE original_title IS NULL;--> statement-breakpoint
  UPDATE smart_collections SET display_settings = '{"viewMode":"icons","showFavicon":true,"showTitle":true,"showDescription":true,"showRating":true,"showDates":true,"showVisitCount":true,"showSource":false}' WHERE display_settings = '{"viewMode":"icons","showFavicon":true,"showTitle":true,"showDescription":false,"showRating":false,"showDates":false,"showVisitCount":false,"showSource":false}';

This migration:
  1. Adds the original_title column
  2. Backfills it with the current title for all existing links
  3. Updates existing collections that still have the OLD default display settings to the NEW defaults (only touches unmodified collections)

- [ ] **Step 3: Update safe columns in db.ts**

In src/lib/db.ts, add to the safeColumns array:
  ["links", "original_title", "TEXT"],

- [ ] **Step 4: Update LinkRecord type**

In src/lib/starboard-db.ts, add to the LinkRecord type (after title):
  originalTitle: string | null;

- [ ] **Step 5: Update preload route**

In src/app/api/preload/route.ts, the links query already selects all columns, so originalTitle will be included automatically via the Drizzle schema. No code change needed here, but verify the serialized output includes the field.

- [ ] **Step 6: Update schema default JSON**

In src/db/schema.ts, find the display_settings column default on smart_collections (line ~153) and update it:

Old default JSON: '{"viewMode":"icons","showFavicon":true,"showTitle":true,"showDescription":false,"showRating":false,"showDates":false,"showVisitCount":false,"showSource":false}'

New default JSON: '{"viewMode":"icons","showFavicon":true,"showTitle":true,"showDescription":true,"showRating":true,"showDates":true,"showVisitCount":true,"showSource":false}'

Also update the same string in migration 0001 if it defines the column default.

- [ ] **Step 7: Verify migration runs**

Delete the local dev database (data/starboard.db), restart the app, and verify:
  1. Tables are created with the original_title column
  2. The app boots without errors
  3. /api/preload returns links with originalTitle field

- [ ] **Step 8: Commit**

  git add src/db/schema.ts src/db/migrations/0003_add_original_title_and_defaults.sql src/lib/db.ts src/lib/starboard-db.ts
  git commit -m "feat: add original_title column, update display defaults migration"

---
## Task 4: Glass Theme -- Panel Surface Colors

**Files:**
- Modify: src/lib/glass-theme.ts

- [ ] **Step 1: Add panel surface colors to GlassTheme type**

In src/lib/glass-theme.ts, add to the GlassTheme type (around line 44):

  panelBg: string;
  panelBorder: string;
  panelText: string;
  panelTextSecondary: string;
  panelTextMuted: string;
  panelInputBg: string;
  panelInputBorder: string;

- [ ] **Step 2: Compute panel colors in getGlassTheme**

In the getGlassTheme function, add the panel color computations:

  panelBg: isLight ? "#f8f9fa" : "#111620",
  panelBorder: isLight ? "rgba(0,0,0,0.1)" : "rgba(255,255,255,0.08)",
  panelText: isLight ? "#1a1a2e" : "#e2e8f0",
  panelTextSecondary: isLight ? "rgba(0,0,0,0.6)" : "rgba(255,255,255,0.6)",
  panelTextMuted: isLight ? "rgba(0,0,0,0.35)" : "rgba(255,255,255,0.35)",
  panelInputBg: isLight ? "rgba(0,0,0,0.04)" : "rgba(255,255,255,0.04)",
  panelInputBorder: isLight ? "rgba(0,0,0,0.1)" : "rgba(255,255,255,0.08)",

- [ ] **Step 3: Commit**

  git add src/lib/glass-theme.ts
  git commit -m "feat: add panel surface colors to GlassTheme for dark/light"

---
## Task 5: Unified LinkItem Component

**Files:**
- Create: src/components/link-item.tsx

- [ ] **Step 1: Define the SIZE_SCALES constant**

At the top of src/components/link-item.tsx, define:

  export const SIZE_SCALES = {
    sm: {
      favicon: 16, title: 11, desc: 9, meta: 9, tag: 8,
      star: 10, starGap: 1,
      listPadding: "5px 10px", gridPadding: "6px 8px",
      gap: 4, faviconRadius: 3,
      ratingColMin: 56, visitsColMin: 44, dateColMin: 48,
    },
    md: {
      favicon: 32, title: 13, desc: 10, meta: 10, tag: 9,
      star: 14, starGap: 1,
      listPadding: "7px 12px", gridPadding: "8px 10px",
      gap: 6, faviconRadius: 4,
      ratingColMin: 80, visitsColMin: 50, dateColMin: 52,
    },
    lg: {
      favicon: 64, title: 14, desc: 11, meta: 11, tag: 10,
      star: 18, starGap: 1.5,
      listPadding: "9px 14px", gridPadding: "10px 12px",
      gap: 8, faviconRadius: 6,
      ratingColMin: 100, visitsColMin: 56, dateColMin: 56,
    },
  } as const;

- [ ] **Step 2: Define the LinkItem props**

  import { EnrichedLink } from "@/lib/starboard-db";
  import { DisplaySettings, getSize } from "@/types";
  import { GlassTheme } from "@/lib/glass-theme";
  import { StarRating } from "@/components/star-rating";
  import { FaviconImage } from "@/components/favicon";

  type LinkItemProps = {
    link: EnrichedLink;
    display: DisplaySettings;
    glass: GlassTheme;
    onRatingChange: (linkId: string, rating: number) => void;
    onEdit?: (linkId: string) => void;
    onContextMenu?: (e: React.MouseEvent, linkId: string) => void;
  };

- [ ] **Step 3: Implement list mode rendering**

The list mode uses CSS grid for column alignment:

  function LinkItemList({ link, display, glass, scale, onRatingChange, onEdit, onContextMenu }: InternalProps) {
    const gridCols = buildGridTemplate(display, scale);
    return (
      <a
        href={link.url}
        target="_blank"
        rel="noopener noreferrer"
        onContextMenu={(e) => { e.preventDefault(); onContextMenu?.(e, link.id); }}
        className="group transition-colors"
        style={{
          display: "grid",
          gridTemplateColumns: gridCols,
          alignItems: "start",
          padding: scale.listPadding,
          gap: "8px",
          borderBottom: `1px solid ${glass.dividerColor}`,
        }}
      >
        {display.showFavicon && (
          <FaviconImage url={link.url} size={scale.favicon} className="rounded-sm" style={{ borderRadius: scale.faviconRadius, marginTop: 1 }} />
        )}
        <div style={{ minWidth: 0 }}>
          {display.showTitle && (
            <div style={{ fontSize: scale.title, color: glass.titleColor, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {link.title}
            </div>
          )}
          {display.showDescription && link.description && (
            <div style={{ fontSize: scale.desc, color: glass.descColor, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", marginTop: 1 }}>
              {link.description}
            </div>
          )}
        </div>
        {display.showRating && (
          <div style={{ minWidth: scale.ratingColMin, display: "flex", justifyContent: "center" }}
               onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}>
            <StarRating
              value={link.rating}
              size={scale.star}
              gap={scale.starGap}
              onChange={(v) => onRatingChange(link.id, v)}
            />
          </div>
        )}
        {display.showVisitCount && (
          <div style={{ fontSize: scale.meta, color: glass.metaColor, textAlign: "right", minWidth: scale.visitsColMin }}>
            {link.visitCount > 0 ? `${link.visitCount} visits` : "\u2014"}
          </div>
        )}
        {display.showDates && (
          <div style={{ fontSize: scale.meta, color: glass.metaColor, textAlign: "right", minWidth: scale.dateColMin }}>
            {link.lastVisitedAt ? new Date(link.lastVisitedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : link.capturedAt ? new Date(link.capturedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}
          </div>
        )}
        <div
          className="opacity-0 group-hover:opacity-100 transition-opacity"
          style={{ width: 16, height: 16, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onEdit?.(link.id); }}
        >
          {/* Pencil icon SVG */}
        </div>
      </a>
    );
  }

The buildGridTemplate function dynamically constructs the grid-template-columns string based on which display flags are on:

  function buildGridTemplate(display: DisplaySettings, scale: typeof SIZE_SCALES["sm"]): string {
    const cols: string[] = [];
    if (display.showFavicon) cols.push(`${scale.favicon}px`);
    cols.push("1fr"); // title+desc always present
    if (display.showRating) cols.push("auto");
    if (display.showVisitCount) cols.push("auto");
    if (display.showDates) cols.push("auto");
    cols.push("auto"); // edit icon
    return cols.join(" ");
  }

- [ ] **Step 4: Implement grid/card mode rendering**

Grid mode uses vertical stacking (Layout B from design):

  function LinkItemCard({ link, display, glass, scale, onRatingChange, onEdit, onContextMenu }: InternalProps) {
    return (
      <a
        href={link.url}
        target="_blank"
        rel="noopener noreferrer"
        onContextMenu={(e) => { e.preventDefault(); onContextMenu?.(e, link.id); }}
        className="group block rounded-lg transition-colors min-w-0 relative"
        style={{ padding: scale.gridPadding, background: glass.cardItemBg, border: `1px solid ${glass.cardItemBorder}` }}
        onMouseEnter={(e) => { e.currentTarget.style.background = glass.cardItemHoverBg; }}
        onMouseLeave={(e) => { e.currentTarget.style.background = glass.cardItemBg; }}
      >
        {/* Row 1: favicon + title */}
        <div style={{ display: "flex", alignItems: "flex-start", gap: 6 }}>
          {display.showFavicon && (
            <FaviconImage url={link.url} size={scale.favicon} style={{ borderRadius: scale.faviconRadius, flexShrink: 0 }} />
          )}
          {display.showTitle && (
            <span style={{ fontSize: scale.title, color: glass.titleColor, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", flex: 1, minWidth: 0 }}>
              {link.title}
            </span>
          )}
        </div>

        {/* Row 2: description */}
        {display.showDescription && link.description && (
          <p style={{ fontSize: scale.desc, color: glass.descColor, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden", marginTop: 4, marginBottom: 0 }}>
            {link.description}
          </p>
        )}

        {/* Row 3: rating + tags + metadata */}
        <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap", marginTop: 4 }}>
          {display.showRating && (
            <div onClick={(e) => { e.preventDefault(); e.stopPropagation(); }}>
              <StarRating value={link.rating} size={scale.star} gap={scale.starGap} onChange={(v) => onRatingChange(link.id, v)} />
            </div>
          )}
          {link.tags.map((tag) => (
            <span key={tag} style={{ fontSize: scale.tag, color: glass.textSecondary, background: glass.cardItemBg, padding: "1px 5px", borderRadius: 3 }}>
              {tag}
            </span>
          ))}
          {(display.showVisitCount || display.showDates) && (
            <span style={{ fontSize: scale.meta, color: glass.metaColor, marginLeft: "auto" }}>
              {display.showVisitCount && link.visitCount > 0 ? `${link.visitCount}v` : ""}
              {display.showVisitCount && link.visitCount > 0 && display.showDates ? " \u00b7 " : ""}
              {display.showDates && (link.lastVisitedAt || link.capturedAt) ? new Date((link.lastVisitedAt || link.capturedAt)!).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""}
            </span>
          )}
        </div>

        {/* Hover edit icon */}
        <div
          className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity"
          style={{ cursor: "pointer" }}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); onEdit?.(link.id); }}
        >
          {/* Small pencil icon SVG */}
        </div>
      </a>
    );
  }

- [ ] **Step 5: Export the main LinkItem component**

  export function LinkItem(props: LinkItemProps) {
    const sizeKey = getSize(props.display);
    const scale = SIZE_SCALES[sizeKey];
    const isList = props.display.viewMode === "list";
    if (isList) return <LinkItemList {...props} scale={scale} />;
    return <LinkItemCard {...props} scale={scale} />;
  }

Also export a row height calculator for the virtualizer:

  export function getLinkItemHeight(display: DisplaySettings): number {
    const sizeKey = getSize(display);
    const s = SIZE_SCALES[sizeKey];
    const isList = display.viewMode === "list";
    if (isList) {
      const titleH = display.showTitle ? s.title + 4 : 0;
      const descH = display.showDescription ? s.desc + 2 : 0;
      const vertPad = parseInt(s.listPadding) * 2; // approximate
      return Math.max(s.favicon, titleH + descH) + vertPad;
    }
    const baseH = 16 + s.favicon;
    const titleH = display.showTitle ? s.title + 8 : 0;
    const descH = display.showDescription ? s.desc * 2 + 8 : 0;
    const metaH = (display.showRating || display.showVisitCount || display.showDates) ? s.meta + 12 : 0;
    return baseH + titleH + descH + metaH;
  }

- [ ] **Step 6: Verify it renders**

Temporarily import LinkItem in page.tsx and render a few test links in both list and grid modes. Verify column alignment in list mode across multiple rows with varying data.

- [ ] **Step 7: Commit**

  git add src/components/link-item.tsx
  git commit -m "feat: add unified LinkItem component with list/grid modes"

---
## Task 6: Integrate LinkItem into Collection Cards

**Files:**
- Modify: src/components/collection-card.tsx

- [ ] **Step 1: Remove inline link rendering**

In src/components/collection-card.tsx:
  - Remove the local `stars()` function (lines 12-14)
  - Remove the local `CARD_FAV_SIZES` and `LIST_FAV_SIZES` constants (lines 9-10)
  - Import LinkItem, getLinkItemHeight, SIZE_SCALES, getSize from link-item.tsx

- [ ] **Step 2: Replace list mode rendering**

Replace lines 197-222 (the list mode `<a>` rendering) with:

  <LinkItem
    link={rowItems[0]}
    display={ds}
    glass={glass!}
    onRatingChange={handleRatingChange}
    onEdit={handleEditLink}
    onContextMenu={handleContextMenu}
  />

Where handleRatingChange, handleEditLink, handleContextMenu are passed down from the parent (page.tsx) or defined locally. For now, handleRatingChange should call the starboard-context mutation (to be wired in Task 8).

- [ ] **Step 3: Replace grid mode rendering**

Replace lines 225-251 (the grid card rendering) with:

  {rowItems.map((link) => (
    <LinkItem
      key={link.id}
      link={link}
      display={ds}
      glass={glass!}
      onRatingChange={handleRatingChange}
      onEdit={handleEditLink}
      onContextMenu={handleContextMenu}
    />
  ))}

- [ ] **Step 4: Update row height calculation**

Replace lines 108-112 row height calculation with:
  const rowHeight = isList
    ? getLinkItemHeight(ds)
    : getLinkItemHeight(ds);

Or simplify to just: const rowHeight = getLinkItemHeight(ds);

Also update the column calculation to use SIZE_SCALES:
  const sizeKey = getSize(ds);
  const scale = SIZE_SCALES[sizeKey];
  const minCardWidth = (ds.showTitle || ds.showDescription || ds.showRating) ? 160 : scale.favicon + 24;

- [ ] **Step 5: Update CollectionCard props**

Add new props to CollectionCard for link editing callbacks:
  onRatingChange?: (linkId: string, rating: number) => void;
  onEditLink?: (linkId: string) => void;

- [ ] **Step 6: Verify collection cards render correctly**

Start the dev server, open the dashboard, verify collection cards display links using the new LinkItem component with proper alignment and star ratings.

- [ ] **Step 7: Commit**

  git add src/components/collection-card.tsx
  git commit -m "refactor: replace inline link rendering with LinkItem in collection cards"

---
## Task 7: Integrate LinkItem into Search Results (DashboardResultsList)

**Files:**
- Modify: src/app/page.tsx (lines 80-282, DashboardResultsList)

- [ ] **Step 1: Remove duplicate code from DashboardResultsList**

In src/app/page.tsx:
  - Remove the local `stars()` function (lines 154-156)
  - Remove `LIST_FAV_SIZES`, `CARD_FAV_SIZES` constants (lines 77-78)
  - Remove the `card()` function (lines 158-193)
  - Remove the `listCard()` function (lines 195-224)
  - Import LinkItem, getLinkItemHeight, SIZE_SCALES, getSize from link-item.tsx

- [ ] **Step 2: Add onRatingChange prop to DashboardResultsList**

The DashboardResultsList memo component needs a new prop:
  onRatingChange: (linkId: string, rating: number) => void;
  onEditLink: (linkId: string) => void;
  onLinkContextMenu: (e: React.MouseEvent, linkId: string) => void;

- [ ] **Step 3: Replace list mode rendering**

In the virtualizer rendering section (around lines 237-249), replace the listCard call with:

For list mode:
  <div style={{ ...glass wrapper styles (search card bg, border, shadow, backdrop-filter)... }}>
    <LinkItem
      link={results[virtualRow.index]}
      display={display}
      glass={glass}
      onRatingChange={onRatingChange}
      onEdit={onEditLink}
      onContextMenu={onLinkContextMenu}
    />
  </div>

The search-specific glass wrapper div stays (each search result in its own glass card), but the internal rendering is now LinkItem.

- [ ] **Step 4: Replace grid mode rendering**

For grid mode, each cell in the grid similarly wraps LinkItem in the search glass card:

  <div style={{ ...glass wrapper (searchCardBg, border, shadow, backdropFilter)..., padding: "3px" }}>
    <LinkItem
      link={results[...]}
      display={display}
      glass={glass}
      onRatingChange={onRatingChange}
      onEdit={onEditLink}
      onContextMenu={onLinkContextMenu}
    />
  </div>

- [ ] **Step 5: Update row height and column calculations**

Replace the existing height/column calculation (lines 129-138) with:

  const sizeKey = getSize(display);
  const scale = SIZE_SCALES[sizeKey];
  const isList = display.viewMode === "list";
  const searchRowHeight = getLinkItemHeight(display) + (isList ? 8 : 0); // extra for glass wrapper padding
  const searchGAP = scale.gap;
  const minCardWidth = (display.showTitle || display.showDescription || display.showRating) ? 160 : scale.favicon + 24;
  const searchColumns = isList ? 1 : Math.max(1, Math.floor((containerWidth - 24 + searchGAP) / (minCardWidth + searchGAP)));

- [ ] **Step 6: Verify search results render correctly**

Start the dev server, type a search query, verify:
  - List mode: columns align, ratings are clickable, edit icon appears on hover
  - Grid mode: cards render with vertical stacking layout
  - Both modes: glass card wrappers are present on search results
  - Star ratings can be clicked without navigating to the URL

- [ ] **Step 7: Commit**

  git add src/app/page.tsx
  git commit -m "refactor: replace inline search results rendering with LinkItem"

---
## Task 8: Link Edit Mutations in Starboard Context

**Files:**
- Modify: src/lib/starboard-context.tsx
- Create or modify: src/app/api/links/[id]/route.ts (PATCH endpoint)

- [ ] **Step 1: Add updateLink mutation**

In src/lib/starboard-context.tsx, add a new mutation after the existing saveSettings:

  const updateLink = useCallback(async (linkId: string, payload: { title?: string; description?: string }) => {
    // Optimistic update
    linksCollection.update(linkId, (draft) => {
      if (payload.title !== undefined) draft.title = payload.title;
      if (payload.description !== undefined) draft.description = payload.description;
    });
    // Persist
    await fetch(`/api/links/${linkId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  }, []);

- [ ] **Step 2: Add updateRating mutation**

  const updateRating = useCallback(async (linkId: string, rating: number) => {
    // Optimistic: update the enrichment index
    // Find existing rating facet for this link, or create one
    const facets = [...linkFacetsCollection.values()].filter(lf => lf.linkId === linkId);
    const ratingDefs = [...facetsCollection.values()].filter(d => d.type === "rating");
    const ratingDef = ratingDefs[0]; // Use first rating facet definition
    if (!ratingDef) return; // No rating facet type defined

    const existingRatingFacet = facets.find(lf => lf.facetDefinitionId === ratingDef.id);
    const numericValue = rating * 20; // RATING_SCALE = 20

    if (existingRatingFacet) {
      if (rating === 0) {
        linkFacetsCollection.delete(existingRatingFacet.id);
      } else {
        linkFacetsCollection.update(existingRatingFacet.id, (draft) => {
          draft.numericValue = numericValue;
        });
      }
    } else if (rating > 0) {
      linkFacetsCollection.insert({
        id: crypto.randomUUID(),
        linkId,
        facetDefinitionId: ratingDef.id,
        numericValue,
        textContent: null,
      });
    }

    // Invalidate enrichment index
    invalidateFacetIndexes();

    // Persist
    await fetch(`/api/links/${linkId}/rating`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rating }),
    });
  }, []);

Note: invalidateFacetIndexes() must be added to starboard-db.ts -- a function that sets linkFacetsByLinkId = null so it gets rebuilt on next enrichLink call.

- [ ] **Step 3: Add tag mutations**

  const addTag = useCallback(async (linkId: string, tagName: string) => {
    // Find or create the tag facet definition
    let tagDef = [...facetsCollection.values()].find(d => d.type === "tag" && d.name === tagName);
    if (!tagDef) {
      tagDef = { id: crypto.randomUUID(), name: tagName, type: "tag", color: null };
      facetsCollection.insert(tagDef);
    }
    // Create the link-facet association
    const lfId = crypto.randomUUID();
    linkFacetsCollection.insert({ id: lfId, linkId, facetDefinitionId: tagDef.id, numericValue: null, textContent: null });
    invalidateFacetIndexes();

    // Persist
    await fetch(`/api/links/${linkId}/tags`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tagName }),
    });
  }, []);

  const removeTag = useCallback(async (linkId: string, tagName: string) => {
    const tagDef = [...facetsCollection.values()].find(d => d.type === "tag" && d.name === tagName);
    if (!tagDef) return;
    const lf = [...linkFacetsCollection.values()].find(f => f.linkId === linkId && f.facetDefinitionId === tagDef.id);
    if (lf) {
      linkFacetsCollection.delete(lf.id);
      invalidateFacetIndexes();
    }
    await fetch(`/api/links/${linkId}/tags/${tagDef.id}`, { method: "DELETE" });
  }, []);

- [ ] **Step 4: Export new mutations in context value**

Add updateLink, updateRating, addTag, removeTag to the context value object.

- [ ] **Step 5: Create API routes for link editing**

Create src/app/api/links/[id]/route.ts with PATCH handler:
  - Accept { title?, description? } in body
  - Update the links table for that ID
  - Return the updated link

Create src/app/api/links/[id]/rating/route.ts with PATCH handler:
  - Accept { rating } in body (0-5)
  - Find or create a rating link_facet for this link
  - If rating === 0, delete the facet
  - Return success

Create src/app/api/links/[id]/tags/route.ts with POST handler:
  - Accept { tagName } in body
  - Find or create the tag facet_definition
  - Create the link_facet association
  - Return success

Create src/app/api/links/[id]/tags/[tagId]/route.ts with DELETE handler:
  - Delete the link_facet where linkId and facetDefinitionId match
  - Return success

- [ ] **Step 6: Add invalidateFacetIndexes to starboard-db.ts**

In src/lib/starboard-db.ts, export a function:

  export function invalidateFacetIndexes() {
    linkFacetsByLinkId = null;
    tagDefIds = null;
  }

- [ ] **Step 7: Verify mutations work**

Start the dev server, open a link's star rating, click to set a rating, verify:
  - Rating updates immediately in the UI (optimistic)
  - Rating persists after page reload (SQLite persistence)

- [ ] **Step 8: Commit**

  git add src/lib/starboard-context.tsx src/lib/starboard-db.ts src/app/api/links/
  git commit -m "feat: add link edit, rating, and tag mutations"

---
## Task 9: Link Edit Panel (Slide-out)

**Files:**
- Create: src/components/link-edit-panel.tsx

- [ ] **Step 1: Create the LinkEditPanel component**

Create src/components/link-edit-panel.tsx. It follows the same slide-out pattern as settings-panel.tsx:

Props:
  - open: boolean
  - linkId: string | null
  - glass: GlassTheme
  - onClose: () => void

The component reads the link data from TanStack DB collections (synchronous).

Structure:
  - Fixed position, right: 0, top: 0, height: 100%, width: 320px (w-80), z-40
  - translateX transition for open/close (same as settings panel)
  - Background: glass.panelBg (solid, not glass-styled)
  - Border-left: glass.panelBorder

Header:
  - Favicon (from FaviconImage) + "Edit Link" label + close button (X icon)
  - URL displayed below as small text (click to copy to clipboard)

Body (scrollable, vertical stack):
  - Title field: text input, glass.panelInputBg background, glass.panelInputBorder border. "Revert to original" button (only shown if title !== originalTitle). Calls updateLink on blur.
  - Description field: textarea, auto-grows. Same styling. Calls updateLink on blur.
  - Rating: StarRating at size 24, gap 2. Calls updateRating.
  - Tags: flex-wrap of tag pills. Each pill shows tag name + X button (calls removeTag). "Add tag" input at the end with autocomplete dropdown showing existing tag names from facetsCollection.

Footer:
  - Close button (or just click backdrop)

All text colors use glass.panelText, glass.panelTextSecondary, glass.panelTextMuted.

- [ ] **Step 2: Add backdrop overlay**

When open, render a fixed inset-0 backdrop div (same as settings panel) that closes the panel on click.

- [ ] **Step 3: Wire into page.tsx**

In src/app/page.tsx:
  - Add state: const [editingLinkId, setEditingLinkId] = useState<string | null>(null);
  - Render <LinkEditPanel open={!!editingLinkId} linkId={editingLinkId} glass={glass} onClose={() => setEditingLinkId(null)} />
  - Pass setEditingLinkId as the onEditLink callback to DashboardResultsList and through to CollectionCard.

- [ ] **Step 4: Verify the edit panel**

Start the dev server, hover over a link to see the edit icon, click it, verify:
  - Panel slides in from the right
  - Title, description, rating, tags are all displayed
  - Editing title and blurring saves it
  - Rating stars work
  - Tags can be added and removed
  - "Revert to original" restores the original title
  - Panel closes on Escape, backdrop click, or X button

- [ ] **Step 5: Commit**

  git add src/components/link-edit-panel.tsx src/app/page.tsx
  git commit -m "feat: add link edit slide-out panel"

---
## Task 10: Link Context Menu

**Files:**
- Create: src/components/link-context-menu.tsx
- Modify: src/app/page.tsx (wire context menu state)

- [ ] **Step 1: Create the LinkContextMenu component**

Create src/components/link-context-menu.tsx:

Props:
  - x: number (click x coordinate)
  - y: number (click y coordinate)
  - linkId: string
  - linkUrl: string
  - glass: GlassTheme
  - onEdit: (linkId: string) => void
  - onClose: () => void

Renders a positioned menu at (x, y) with items:
  1. "Edit" -- calls onEdit(linkId), then onClose()
  2. "Open in new tab" -- window.open(linkUrl, "_blank"), then onClose()
  3. "Copy URL" -- navigator.clipboard.writeText(linkUrl), then onClose()
  4. Divider
  5. "Delete" -- calls a delete handler (with confirmation), then onClose()

Styling:
  - Position: fixed, left: x, top: y
  - Background: glass.panelBg, border: glass.panelBorder, border-radius: 8px
  - Box-shadow for depth
  - Each item: hover uses glass.hoverBg, text uses glass.panelText
  - z-index: 50 (above edit panel)

Closes on: click outside (useEffect on document click), Escape key, scroll.

Ensure menu stays within viewport bounds (if near right/bottom edge, flip direction).

- [ ] **Step 2: Wire into page.tsx**

Add state:
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; linkId: string; linkUrl: string } | null>(null);

Pass handleContextMenu to DashboardResultsList and CollectionCard:
  const handleLinkContextMenu = (e: React.MouseEvent, linkId: string) => {
    const link = [...linksCollection.values()].find(l => l.id === linkId);
    if (link) setContextMenu({ x: e.clientX, y: e.clientY, linkId, linkUrl: link.url });
  };

Render:
  {contextMenu && (
    <LinkContextMenu
      {...contextMenu}
      glass={glass}
      onEdit={(id) => { setEditingLinkId(id); setContextMenu(null); }}
      onClose={() => setContextMenu(null)}
    />
  )}

- [ ] **Step 3: Verify context menu**

Right-click a link, verify menu appears at cursor position. Test each action: Edit opens the panel, Open in new tab works, Copy URL copies to clipboard.

- [ ] **Step 4: Commit**

  git add src/components/link-context-menu.tsx src/app/page.tsx
  git commit -m "feat: add link right-click context menu"

---
## Task 11: Theme-Aware Settings Panel

**Files:**
- Modify: src/components/settings-panel.tsx
- Modify: src/app/page.tsx (pass glass prop)

- [ ] **Step 1: Add GlassTheme prop to SettingsPanel**

In src/components/settings-panel.tsx, add to SettingsPanelProps:
  glass: GlassTheme;

Import GlassTheme from glass-theme.ts.

- [ ] **Step 2: Replace hardcoded dark colors**

Replace all hardcoded color references with glass theme values:

  - Panel background: style={{ background: "var(--sb-bg-surface)" }} becomes style={{ background: glass.panelBg }}
  - Panel border-left: style={{ borderLeft: "1px solid var(--sb-border)" }} becomes style={{ borderLeft: `1px solid ${glass.panelBorder}` }}
  - Header text: className="text-white" becomes style={{ color: glass.panelText }}
  - Section headings: className="text-white/30" becomes style={{ color: glass.panelTextMuted }}
  - Close button: className="text-white/40 hover:text-white/70" becomes inline styles with glass.panelTextMuted / glass.panelTextSecondary
  - Slider labels: className="text-white/40" becomes style={{ color: glass.panelTextMuted }}
  - Button backgrounds: "rgba(255,255,255,0.06)" becomes glass.panelInputBg
  - Button borders: "rgba(255,255,255,0.08)" becomes glass.panelInputBorder
  - Button text: var(--sb-text-secondary) becomes glass.panelTextSecondary

  Also update BackgroundPickerInline and its child elements.

- [ ] **Step 3: Pass glass prop from page.tsx**

In src/app/page.tsx where SettingsPanel is rendered, add the glass prop:
  <SettingsPanel glass={glass} ... />

- [ ] **Step 4: Verify theme switching**

Switch between dark and light themes. Verify:
  - Settings panel colors change appropriately
  - Text is readable in both themes
  - Sliders and buttons are visible

- [ ] **Step 5: Commit**

  git add src/components/settings-panel.tsx src/app/page.tsx
  git commit -m "refactor: make settings panel theme-aware via GlassTheme"

---
## Task 12: Final Integration and Cleanup

**Files:**
- Various (cleanup pass)

- [ ] **Step 1: Remove dead code**

Search for and remove:
  - Any remaining references to the old `stars()` unicode function in collection-card.tsx and page.tsx
  - Any remaining `CARD_FAV_SIZES` / `LIST_FAV_SIZES` constants that are no longer used (they've been replaced by SIZE_SCALES)
  - The `.search-result-link` CSS class in globals.css (lines 342-347) if no longer used (LinkItem uses inline styles)
  - Any `faviconSize` references that should now be `size` (except backward compat in getSize helper)

- [ ] **Step 2: Verify all view combinations**

Test the following matrix manually:

  View modes: list, icons/grid
  Sizes: sm, md, lg
  Data toggles: try various combinations of show/hide for description, rating, visits, dates
  Contexts: search results + collection cards

Verify in each combination:
  - Column alignment (list mode) is consistent across rows
  - Star ratings are clickable
  - Edit icon appears on hover
  - No layout overflow or text clipping issues
  - Tags display correctly in grid mode

- [ ] **Step 3: Verify omnibar commands work**

Test omnibar commands:
  - "size sm", "size md", "size lg" -- changes size
  - "size small", "size medium", "size large" -- also works
  - "show rating", "hide description" -- toggles fields
  - "list view", "grid view" -- switches modes

- [ ] **Step 4: Verify edit panel end-to-end**

  - Click edit icon on a link -> panel opens
  - Change title -> blurs -> title updates in both search and collection card
  - Click "Revert to original" -> title reverts
  - Change rating via panel stars -> rating updates inline
  - Add a tag -> tag appears on link items
  - Remove a tag -> tag disappears
  - Right-click a link -> context menu appears -> Edit opens panel

- [ ] **Step 5: Verify persistence**

  - Set a rating, reload page -> rating persists
  - Edit title, reload page -> title persists
  - Add tag, reload page -> tag persists

- [ ] **Step 6: Build check**

Run: npm run build
Fix any TypeScript errors or warnings.

- [ ] **Step 7: Commit**

  git add -A
  git commit -m "chore: cleanup dead code, verify all view combinations"
