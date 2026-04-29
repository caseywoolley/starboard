# ADR 001: Local-First Architecture

## Status
Accepted

## Context
Need efficient queries for smart collections (facet filtering, text search, social feeds) while respecting solo-dev constraints.

## Decision
SQLite local-first with optional Turso sync layer.

## Consequences
- Complex JOINs and FTS5 search available
- User owns data completely
- Works offline
- Sync complexity deferred to later phase
