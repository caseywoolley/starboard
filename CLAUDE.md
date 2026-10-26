# CLAUDE.md — Starboard

Read this file at the start of every session. Update it as we progress.

## Project Overview
| Attribute | Value |
|-----------|-------|
| **Name** | Starboard |
| **Tagline** | Capture, curate, and rate the internet — your way |
| **Status** | MVP Development — Local-First Native Feel |
| **Architecture** | Local-first SQLite (direct access) + optional sync layer |
| **Timeline** | 3-12 months, bootstrapped |

## Core Concepts (Immutable)
- **Links:** URLs from any source (browser, Twitter/X, Reddit, YouTube, Spotify, etc.)
- **Facets:** User-defined annotation dimensions (rating, tag, text, rating+text) with pluggable value interfaces (-100 to 100 range)
- **Smart Collections:** User-defined filters combining facets, sources, dates, and social graph
- **Curation Layer:** Public sharing, following feeds, facet-based discovery

## Tech Stack Decided
| Layer | Technology | Rationale |
|-------|------------|-----------|
| Frontend | Next.js 16 App Router | SSR, API routes, efficient |
| Extension | Manifest V3, TypeScript | Cross-platform |
| Database | SQLite local-first (direct better-sqlite3 + Drizzle) | Zero-latency reads, user owns data |
| ORM | Drizzle | Type-safe, migration-friendly |
| Auth | Deferred (future) | Email magic links, social |
| Search | SQLite FTS5 (future) + current LIKE + post-filter | Sufficient for MVP; FTS5 planned |

## Active Sprint
UI foundation — link management interface, facet rating components, infinite scroll search with sub-50ms filter performance.

## Completed Milestones
- [x] Project documentation initialized
- [x] Database schema (9 tables, all core entities)
- [x] Drizzle ORM migration and seed data (default value interfaces)
- [x] CRUD API routes (links, facets, value interfaces, link-facet attachments)
- [x] TypeScript type exports for all entities
- [x] Local-first data layer (`src/lib/data.ts`) — synchronous DB access, zero loading spinners
- [x] Starboard Context (`src/lib/starboard-context.tsx`) — global state, optimistic mutations with rollback, global skeleton on cold boot
- [x] Dead code removal (TanStack Query, unused components, next-auth, motion)
- [x] Polish pass 3: per-dashboard appearance (inherits global), edit mode, favicon skeletons, modal exit animations, aligned row columns, larger stars
- [x] Chrome MV3 companion extension (`extension/`): device-code pairing, visit tracking for known links, two-way bookmark sync
- [x] Bulk Starmarks import (chunked inserts, unique link+facet index, summary response; 4.7k items in ~27 queries)
- [x] Dashboard polish: drag collections onto tabs, free placement, per-collection view toggles, Show menu, in-app confirms
- [x] UI fixes: favicon inline with the title on every card size, content-sized cards, reserved favicon slot, Show all/none, Sort menu, grab cursor on pills, Edit mode scoped to dashboard pages
- [x] Extension: visits matched via redirects and SPA navigations; every bookmark add/change/remove caught by per-sync tree reconciliation
- [x] Background color tint, live filter-value suggestions, smooth boot reveal + dashboard/search fade
- [x] Favicon route hardened: public in `src/proxy.ts`, no filesystem writes, `sharp` declared, always 200 image/png with generated fallback + cache headers (tests in `route.test.ts`)
- [x] Perf pass: parallel preload + IndexedDB boot, JSON-string IDB snapshot, shared subscriptions, memoized cards, lazy dnd-kit/overlays
- [x] Card create/save/edit flow: `N`/`/`/`Mod+K` focus search, `Mod+S` save, double-click card to edit, "Save as new", unsaved-changes guard (tests in `card-flow.test.tsx`)
- [x] Search bar as combo box: Tab accepts highlighted suggestion (input + pills), natural-language pills (`omnibar-natural.ts`), AND-by-default tag pills with an OR toggle (`FilterRules.tagGroups`), view/size segmented controls
- [x] Rules-based link layout (`link-layout.ts`) for row/card/masonry × S/M/L × every field combination; true column masonry
- [x] Search results scroll under the header and fade before the search bar
- [x] Dashboards: fixed 24×12 non-scrolling pages with tabs (Alt+1–9), `user_settings.dashboards` + `smart_collections.dashboard_id`, one-time legacy board migration on preload

## Key Architectural Decisions
| Date | Decision | Context |
|------|----------|---------|
| 2026-04-29 | Local-first SQLite architecture | Enables offline, fast queries, user data ownership |
| 2026-04-29 | SQLite FTS5 over external search | Avoid dependency, sufficient for MVP |
| 2026-04-29 | Composable facet system with decoupled value interfaces | Facets define what; ValueInterfaces define how; -100 to 100 range; all shareable |
| 2026-04-29 | Link-type facets for link-to-link connections | Reviews, duplicates, similar content — facets can reference another link via targetLinkId |
| 2026-04-29 | Curated collections (manual ordering) alongside smart collections | Playlists, listicles, top-10 lists need explicit user-controlled ordering |
| 2026-05-08 | Direct SQLite access layer (no TanStack Query) | Zero abstraction overhead, sub-50ms filters, native-app feel |
| 2026-05-08 | Optimistic mutations with rollback in Starboard Context | Local state always in sync with SQLite; errors surface gracefully |
| 2026-10-08 | Per-dashboard appearance lives in `user_settings.dashboards` JSONB | No migration; missing override = inherit global |
| 2026-10-08 | Extension auth = device-code pairing + hashed per-device bearer tokens | No Clerk session in the extension; revocable per device; `/api/ext/*` token routes bypass the Clerk proxy check |
| 2026-10-08 | Bookmark sync = full snapshot pull + LWW push, per-device `bookmark_mappings` | Additive tables (migration 0004); dedupe by normalized URL; visits sent as link ids only |
| 2026-10-07 | Staging host is `starboard-staging.vercel.app` | Replaces `starboard-smoky.vercel.app`; dashboard redirect URLs updated separately |
| 2026-10-07 | `/api/favicon/<domain>` never fails | Neon cache → Google → generated PNG fallback; custom icons served privately |
| 2026-10-07 | Dashboards are fixed pages, not a scrolling board | 24 cols × 12 rows stretched to the viewport; page list in settings (local-first LWW), card→page via `dashboard_id` |
| 2026-10-07 | Tag pills AND by default; OR via `tagGroups` | Saved rules without `tagGroups` keep their legacy any-of `tags` meaning |
| 2026-10-07 | Dev-only auth bypass (`STARBOARD_DEV_AUTH_BYPASS=1`) | Local runs without Clerk keys; ignored when `NODE_ENV=production` |

## File Map
```
src/
  app/
    api/                    # API routes (still available for external use)
      collections/          # CRUD + preview (filter execution) + layout + display
      links/                # CRUD + visit tracking + facet attachments
      facets/               # Facet definition CRUD
      value-interfaces/     # Value interface CRUD
      search/               # Future FTS5 endpoint
      import/               # Starmarks import
      settings/             # User settings
    page.tsx                # Dashboard (collections grid + search mode)
    search/page.tsx         # Dedicated search page with infinite scroll
    layout.tsx              # Root layout (fonts + globals only)
    import/page.tsx         # Import UI
  components/
    collection-card.tsx     # Collection card (receives links via props)
    settings-panel.tsx      # Glass + background settings
    background-picker.tsx   # Unsplash picker
    icons.tsx               # Icon set
    # (link-card, link-detail, add-link-modal, facet-rating, sidebar, glass-panel — deleted)
  lib/
    db.ts                   # Database connection (WAL, FK, FTS init)
    data.ts                 # Synchronous data access layer (getCollections, searchLinks, mutations)
    starboard-context.tsx   # StarboardProvider + useStarboard hook (global state, optimistic updates)
    query-builder.ts        # executeFilterRules, countFilterRules, enrichWithFacets (shared by data.ts + API)
    import-starmarks.ts     # Starmarks import logic
  db/
    schema.ts               # Drizzle table definitions (9 tables)
    fts.ts                  # FTS5 virtual table + sync triggers (future)
    seed.ts                 # Migration runner + default value interfaces
    migrations/             # Generated SQL migrations
  types/
    index.ts                # Inferred types for all entities
extension/                  # Browser extension (Manifest V3, future)
docs/
  adr/                      # Architecture Decision Records (001-local-first, 002-multi-faceted-ratings, 003-local-first-data-layer)
  schema/                   # Database entity documentation
  brainstorm/               # Design docs, ideas, user stories
.claude/
  instructions.md           # Auto-documentation rules
```

## Performance Contract (Local-First Native Feel)
- **Cold boot:** Single global skeleton (<100ms) while preloading collections/settings/facets
- **Core data:** Always in-memory after first render — zero loading spinners ever
- **Search/filter:** `searchLinks(filters, limit=50)` via `useMemo` — sub-50ms even on 10k+ items (above-the-fold only)
- **Infinite scroll:** Pre-fetches next page when sentinel is ~300px from bottom; no visible loading state for appends
- **Mutations:** Optimistic update + SQLite persist + rollback on error (local state never diverges)
- **Tag/rating filters:** Post-filter in JS (acceptable <50k items); future optimization pushes to SQL JOINs

## Available Commands
When I type these, execute the described actions:
- `/plan` — Read this file and summarize: what was completed, current active sprint, top 3 next tasks, any blockers
- `/context` — Read this file + todo.md + recent git changes. Provide: project state summary, open questions, files changed since last session
- `/commit` — Stage all changes, show diff, suggest conventional commit message, ask confirmation, then commit
- `/docs` — Review recent changes, update this file's Decisions Log if architectural changes occurred, sync todo.md completions
- `/session end` — Run /docs, summarize session accomplishments, update Active Sprint with next precise task, run /commit if uncommitted changes exist
- `/tech` — Review Decisions Log and ADRs, suggest optimizations for current implementation

## Open Questions
- Single SQLite file vs per-user databases for sync?
- Facet rating UI: inline vs modal vs panel?
- Import APIs: rate limiting strategy for Twitter/Reddit?
- Value interface builder: how much customization in MVP vs later?
- Browser extension enrichment: sidebar overlay vs badge vs inline injection?
- Aggregation strategy for public facet data across users on same URL?
- When to implement FTS5 (currently using LIKE + post-filter)?

## Documentation Maintenance Rules (For Claude)
After these events, silently update docs:
- Significant file changes → Update Decisions Log if architectural
- Tests passing → Check off milestone if feature complete
- Git commits → Update Completed Milestones
- Session ending → Run /session end workflow automatically

Ask me before editing if changes are ambiguous.
