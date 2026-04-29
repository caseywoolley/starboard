# CLAUDE.md — Starboard

Read this file at the start of every session. Update it as we progress.

## Project Overview
| Attribute | Value |
|-----------|-------|
| **Name** | Starboard |
| **Tagline** | Capture, curate, and rate the internet — your way |
| **Status** | MVP Development |
| **Architecture** | Local-first SQLite + optional sync layer |
| **Timeline** | 3-12 months, bootstrapped |

## Core Concepts (Immutable)
- **Links:** URLs from any source (browser, Twitter/X, Reddit, YouTube, Spotify, etc.)
- **Facets:** User-defined annotation dimensions (rating, tag, text, rating+text) with pluggable value interfaces (-100 to 100 range)
- **Smart Collections:** User-defined filters combining facets, sources, dates, and social graph
- **Curation Layer:** Public sharing, following feeds, facet-based discovery

## Tech Stack Decided
| Layer | Technology | Rationale |
|-------|------------|-----------|
| Frontend | Next.js 14 App Router | SSR, API routes, efficient |
| Extension | Manifest V3, TypeScript | Cross-platform |
| Database | SQLite local-first + Turso sync | Complex queries, user owns data |
| ORM | Drizzle | Type-safe, migration-friendly |
| Auth | NextAuth.js | Email magic links, social |
| Search | SQLite FTS5 | Full-text without external service |

## Active Sprint
UI foundation — link management interface and facet rating components

## Completed Milestones
- [x] Project documentation initialized
- [x] Database schema (9 tables, all core entities)
- [x] Drizzle ORM migration and seed data (default value interfaces)
- [x] CRUD API routes (links, facets, value interfaces, link-facet attachments)
- [x] FTS5 full-text search with auto-sync triggers
- [x] TypeScript type exports for all entities

## Decisions Log
| Date | Decision | Context |
|------|----------|---------|
| 2026-04-29 | Local-first SQLite architecture | Enables offline, fast queries, user data ownership |
| 2026-04-29 | SQLite FTS5 over external search | Avoid dependency, sufficient for MVP |
| 2026-04-29 | Composable facet system with decoupled value interfaces | Facets define what; ValueInterfaces define how; -100 to 100 range; all shareable |
| 2026-04-29 | Link-type facets for link-to-link connections | Reviews, duplicates, similar content — facets can reference another link via targetLinkId |
| 2026-04-29 | Curated collections (manual ordering) alongside smart collections | Playlists, listicles, top-10 lists need explicit user-controlled ordering |

## File Map
```
src/
  app/
    api/
      links/          # CRUD + visit tracking + facet attachments
      facets/         # Facet definition CRUD
      value-interfaces/ # Value interface CRUD
      search/         # FTS5 full-text search
    page.tsx          # Landing page
    layout.tsx        # Root layout
  components/         # Shared UI components
  lib/
    db.ts             # Database connection (WAL, FK, FTS init)
  db/
    schema.ts         # Drizzle table definitions (9 tables)
    fts.ts            # FTS5 virtual table + sync triggers
    seed.ts           # Migration runner + default value interfaces
    migrations/       # Generated SQL migrations
  types/
    index.ts          # Inferred types for all entities
extension/            # Browser extension (Manifest V3, future)
docs/
  adr/                # Architecture Decision Records
  api/                # API contract specs
  schema/             # Database entity documentation
  brainstorm/         # Design docs, ideas, user stories
.claude/
  instructions.md     # Auto-documentation rules
```

## Available Commands
When I type these, execute the described actions:

/plan — Read this file and summarize: what was completed, current active sprint, top 3 next tasks, any blockers

/context — Read this file + todo.md + recent git changes. Provide: project state summary, open questions, files changed since last session

/commit — Stage all changes, show diff, suggest conventional commit message, ask confirmation, then commit

/docs — Review recent changes, update this file's Decisions Log if architectural changes occurred, sync todo.md completions

/session end — Run /docs, summarize session accomplishments, update Active Sprint with next precise task, run /commit if uncommitted changes exist

/tech — Review Decisions Log and ADRs, suggest optimizations for current implementation

## Open Questions
- Single SQLite file vs per-user databases for sync?
- Facet rating UI: inline vs modal vs panel?
- Import APIs: rate limiting strategy for Twitter/Reddit?
- Value interface builder: how much customization in MVP vs later?
- Browser extension enrichment: sidebar overlay vs badge vs inline injection?
- Aggregation strategy for public facet data across users on same URL?

## Documentation Maintenance Rules (For Claude)
After these events, silently update docs:
- Significant file changes → Update Decisions Log if architectural
- Tests passing → Check off milestone if feature complete
- Git commits → Update Completed Milestones
- Session ending → Run /session end workflow automatically

Ask me before editing if changes are ambiguous.
