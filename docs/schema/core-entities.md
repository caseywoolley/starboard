# Core Entities

> Updated 2026-04-29 to reflect the composable facet system design.
> See docs/brainstorm/facet-system-design.md for full rationale.

## Link
- id: UUID
- userId: string (owner/creator)
- url: string (indexed, normalized, unique per user)
- title: string
- description?: string
- faviconUrl?: string
- capturedAt: Date
- lastVisitedAt?: Date
- lastModifiedAt?: Date
- visitCount: number (default 0)
- source: 'extension' | 'import_twitter' | 'import_reddit' | 'manual' | 'api'
- extractedContent?: string (for FTS5 indexing)
- isPublic: boolean (default false)

## FacetDefinition
- id: UUID
- userId: string (creator)
- name: string (unique per user)
- type: 'rating' | 'tag' | 'text' | 'rating_text' | 'link'
- defaultValueInterfaceId?: string (FK to ValueInterface)
- color?: string (UI hint)
- icon?: string (UI hint)
- description?: string
- isPublic: boolean (default false)
- useCount: number (for auto-suggest ordering)
- createdAt: Date

## ValueInterface
- id: UUID
- userId: string (creator)
- name: string (e.g., "5-Star Rating", "Thumbs Up/Down")
- isPublic: boolean (default false)
- createdAt: Date

## ValueInterfaceOption
- id: UUID
- valueInterfaceId: string (FK to ValueInterface)
- label: string (display text)
- icon: string (emoji, image URL, or icon name)
- value: integer (-100 to 100)
- sortOrder: integer (display ordering)

## LinkFacet
- id: UUID
- linkId: string (FK to Link)
- facetDefinitionId: string (FK to FacetDefinition)
- userId: string (who attached it — may differ from link owner)
- valueInterfaceId?: string (FK to ValueInterface, which interface was used)
- numericValue?: integer (-100 to 100, null for tag/text-only facets)
- textContent?: string (null for rating-only/tag facets)
- targetLinkId?: string (FK to Link, for link-type facets connecting two links)
- createdAt: Date
- updatedAt: Date

## SmartCollection
- id: UUID
- userId: string
- name: string
- description?: string
- filterRules: JSON (see docs/ui/homepage-design.md for structure — textQuery, tags, ratingFilters, sources, dateFilters, visitCount, sort)
- displaySettings: JSON (viewMode, showFavicon, showTitle, showDescription, showRating, showDates, showVisitCount, showSource)
- layoutPosition: JSON (x, y, w, h — position and size on homepage grid)
- includeFollowing: boolean
- isPinned: boolean
- createdAt: Date
- updatedAt: Date

## UserSettings
- id: UUID
- userId: string (unique)
- backgroundImage?: string (URL or preset name)
- backgroundOverlayOpacity: number (default 0.4)
- gridColumns: number (default 6)
- theme: string (default 'glass-dark')
- createdAt: Date
- updatedAt: Date

## CuratedCollection
- id: UUID
- userId: string (creator)
- name: string
- description?: string
- coverImage?: string
- isPublic: boolean (default false)
- createdAt: Date
- updatedAt: Date

## CuratedCollectionItem
- id: UUID
- collectionId: string (FK to CuratedCollection)
- linkId: string (FK to Link)
- sortOrder: integer (explicit user-defined ordering)
- note?: string (why this item is here, context for the position)
- addedAt: Date

## UserFollowing
- id: UUID
- followerId: string
- followingId: string
- createdAt: Date
- filterByFacets?: string[] (optional: only see specific facet types from this user)
