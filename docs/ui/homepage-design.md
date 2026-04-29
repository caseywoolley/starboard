# Homepage & Collection UI Design

## Core Concept

Starboard's main page is the user's **browser homepage** — a personal launch pad. The design philosophy is minimal, beautiful, and functional. Users arrive on a clean canvas with a full-screen background image, and their saved collections float over it as translucent glass cards arranged in a customizable grid.

## Homepage Layout

### Background Layer
- Full-screen background image (covers viewport)
- User-customizable: upload their own image or choose from presets
- Subtle darkening overlay to ensure card readability
- Stored in user settings

### Collection Grid (Foreground)
- Collections displayed as **glassmorphism cards** floating over the background
- Cards arranged in a **fluid, multi-column snapping grid**
- Users can **drag to rearrange** and **resize** collection cards
- Grid positions and sizes persist per user
- Responsive — adapts to viewport but preserves relative layout

### Collection Card Anatomy
```
┌─────────────────────────────────┐
│ Collection Name          [edit] │  ← header with name + edit button
│─────────────────────────────────│
│                                 │
│  [favicon] [favicon] [favicon]  │  ← links rendered per display settings
│  [favicon] [favicon] [favicon]  │
│                                 │
│  or:                            │
│  ┌──────────────────────┐       │
│  │ Link Title           │       │  ← card view with more detail
│  │ description snippet  │       │
│  │ ★★★★☆  3 visits      │       │
│  └──────────────────────┘       │
│                                 │
└─────────────────────────────────┘
```

### Display Settings Per Collection
Each smart collection stores which metadata to show/hide:
- `showFavicon`: boolean (default true)
- `showTitle`: boolean (default true)
- `showDescription`: boolean (default false)
- `showRating`: boolean (default false)
- `showDates`: boolean (default false) — covers created, modified, last visited
- `showVisitCount`: boolean (default false)
- `showSource`: boolean (default false)
- `viewMode`: 'icons' | 'list' | 'cards' (default 'icons')

**Minimalist speed-dial example:** showFavicon=true, everything else off, viewMode='icons'
**Detailed review list:** showTitle=true, showDescription=true, showRating=true, viewMode='list'

### Empty State
- Blank page with background image
- Single "+" button (centered or corner-positioned)
- Clicking "+" navigates to the search/create page

### Quick Actions
- Clicking a link in a collection → opens that URL (and tracks the visit)
- Clicking the edit button on a collection → opens search page pre-loaded with that collection's filter criteria
- Long press or right-click on a collection card → context menu (rename, delete, resize options)

## Search / Collection Builder Page

This is where users:
1. Search and browse all their links
2. Apply filters and sorting to find specific content
3. Save the current search as a smart collection

### Search Interface
```
┌──────────────────────────────────────────────────────┐
│ [🔍 Search links...                              ]  │  ← text search
│                                                      │
│ Filters:                                             │
│ [Tags: cooking, ▼] [Rating: ≥ 60 ▼] [Source: any ▼] │
│ [Sort: Last Visited ▼] [Date Range: ▼]              │
│                                                      │
│ Display: [favicon ✓] [title ✓] [desc] [rating ✓]    │  ← toggle chips
│          [dates] [visits] [source]                   │
│                                                      │
│ View: [≡ List] [▦ Cards]   Results: 23 links         │
│──────────────────────────────────────────────────────│
│                                                      │
│  [search results rendered per display settings]      │
│                                                      │
│──────────────────────────────────────────────────────│
│ [Cancel]              [Save as Collection: ________] │
└──────────────────────────────────────────────────────┘
```

### Filter Criteria (maps to smart collection filterRules)
- **Text search**: query string matched against title, description, extracted content (via FTS5)
- **Tag search**: filter by tag-type facets attached to links
- **Rating filter**: min/max numeric value on specific rating facets
- **Source filter**: extension, manual, import_twitter, import_reddit, api
- **Date filters**: captured after/before, visited after/before, modified after/before
- **Visit count**: min/max visits
- **Sort**: by date captured, last visited, visit count, rating value, title alphabetical
- **Sort direction**: ascending/descending

### Display Toggles
Toggle chips that show/hide columns or metadata in the results. These toggles:
- Immediately affect the search results view
- Get saved as `displaySettings` on the smart collection
- Persist when viewing the collection on the homepage

### Save Flow
1. User builds their search (text, tags, filters, sort, display toggles)
2. Clicks "Save as Collection"
3. Enters a collection name
4. Smart collection is created with:
   - `filterRules`: the complete filter/sort criteria
   - `displaySettings`: which metadata toggles are on
   - `layoutPosition`: default position/size assigned on home grid
5. User is returned to homepage where the new collection appears

### Edit Flow
1. User clicks edit button on a collection card
2. Search page opens pre-populated with that collection's filterRules and displaySettings
3. User adjusts filters, sort, or display toggles
4. Clicks "Update Collection" to save changes
5. Homepage collection reflects updates

## Smart Collection FilterRules JSON Structure

```json
{
  "textQuery": "react hooks",
  "tags": ["educational", "dev-tools"],
  "ratingFilters": [
    { "facetName": "Overall Rating", "min": 60, "max": 100 }
  ],
  "sources": ["manual", "extension"],
  "dateFilters": {
    "capturedAfter": "2026-01-01",
    "capturedBefore": null,
    "visitedAfter": null,
    "lastModifiedAfter": null
  },
  "visitCount": { "min": 3, "max": null },
  "sort": { "field": "last_visited", "direction": "desc" }
}
```

## Smart Collection DisplaySettings JSON Structure

```json
{
  "viewMode": "icons",
  "showFavicon": true,
  "showTitle": false,
  "showDescription": false,
  "showRating": false,
  "showDates": false,
  "showVisitCount": false,
  "showSource": false
}
```

## Homepage Layout Position JSON Structure

```json
{
  "x": 0,
  "y": 0,
  "w": 2,
  "h": 2
}
```
- x, y: grid column/row position
- w, h: span in grid columns/rows
- Grid is responsive — column count adapts to viewport width

## User Settings

```json
{
  "backgroundImage": "url or preset name",
  "backgroundOverlayOpacity": 0.4,
  "gridColumns": 6,
  "theme": "glass-dark"
}
```

## Visual Design

### Glassmorphism Style
- Cards: `backdrop-filter: blur(16px)`, semi-transparent background
- Background: `rgba(255, 255, 255, 0.08)` on dark images, `rgba(0, 0, 0, 0.3)` on light
- Subtle border: `1px solid rgba(255, 255, 255, 0.1)`
- Soft shadow for depth
- Text: white/light with good contrast against blurred background

### Minimal Aesthetic
- No heavy chrome — the background IS the design
- Collection cards are the primary UI elements
- The "+" button is the only persistent control on the homepage
- Search page is clean and functional, not decorative

### Interaction Design
- Cards snap to grid on drag release
- Resize handles on card corners/edges
- Smooth transitions when rearranging
- Hover state: slight brightness increase on glass
- Links within collections: simple click-to-open, no extra confirmation
