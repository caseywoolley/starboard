# Starboard TODO

## Now (Active Sprint)
- [ ] Build browser extension capture popup
- [ ] Implement FTS5 full-text search (currently using LIKE + post-filter)
- [ ] Create link capture API endpoint (browser extension)
- [ ] Facet rating UI component (inline / modal)

## Next
- [ ] Value interface builder UI
- [ ] Facet management UI (create, edit, delete)
- [ ] Smart collections query builder (visual)
- [ ] Curated collection UI (manual ordering, drag-and-drop)

## Later
- [ ] Social following system
- [ ] Auto-import from social platforms (Twitter, Reddit)
- [ ] Browser extension page enrichment (ratings on visited URLs)
- [ ] Mobile app (React Native or PWA)

## Completed
- [x] Project documentation structure
- [x] Initialize Next.js 16 with TypeScript
- [x] Install Drizzle ORM + better-sqlite3
- [x] Create database schema migration (9 tables)
- [x] Set up src/ directory structure
- [x] Database connection (WAL, foreign keys)
- [x] Seed default value interfaces
- [x] TypeScript type exports for all entities
- [x] Local-first data layer (src/lib/starboard-db.ts + starboard-context.tsx) — synchronous, zero loading spinners
- [x] Starboard Context (src/lib/starboard-context.tsx) — global state, optimistic mutations, rollback
- [x] Remove TanStack Query entirely (replaced with direct SQLite access)
- [x] Dead code removal (6 unused components, next-auth, motion, TanStack packages)
- [x] SSR hydration removed (no more dehydrate / prefetchQuery races)
- [x] Optimistic mutations with automatic rollback on error
- [x] Global skeleton on cold boot only (<100ms)
- [x] Sub-50ms search/filter via direct data layer + useMemo
