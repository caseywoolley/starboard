# Facet System Design

## Overview

Facets are the core annotation primitive in Starboard. A facet is a user-defined dimension that can be attached to any link. Facets decouple **what** is being measured (the facet definition) from **how** the value is input (the value interface).

This separation enables a composable system where:
- Users create facets with custom names and purposes
- Users create or choose value interfaces (input widgets) independently
- Facets can carry numeric values, text, or just act as tags
- Both facets and value interfaces are shareable between users

## Links

Links are the foundational entity — a captured URL with metadata.

**Core fields:**
- URL (normalized, deduplicated)
- Title, description, favicon
- Source (extension, import, manual, API)
- Timestamps: capturedAt, lastVisitedAt, lastModifiedAt
- visitCount (incremented on each visit)
- userId (creator/owner)
- isPublic (visibility for social features)
- extractedContent (for full-text search)

**Key behaviors:**
- A link belongs to a user but can be public
- Multiple users can capture the same URL — each has their own link record
- Links are the anchor point for all facet attachments

## Facet Definitions

A facet definition describes a reusable dimension that users create.

**Core fields:**
- name (e.g., "Overall Rating", "Review", "Humor", "Educational")
- userId (creator)
- type: one of `rating`, `tag`, `text`, `rating+text`
- defaultValueInterfaceId (optional — suggested input widget)
- color, icon (UI customization)
- isPublic (shareable to other users)

**Types explained:**
- `rating` — numeric value only (uses a value interface for input)
- `tag` — no value, just a label attached to a link (like a hashtag)
- `text` — text content attached (e.g., a written review)
- `rating+text` — both a numeric value and text (e.g., star rating + written review)
- `link` — references another link (connects two links together, e.g., review video → product)

**Examples:**
- "Overall Rating" (type: rating, default interface: 5-star)
- "Humor" (type: rating, default interface: 5-emoji)
- "Review" (type: rating+text, default interface: 5-star + text box)
- "Read Later" (type: tag, no value needed)
- "Trash" (type: rating, default interface: 5-poop-emoji spanning 0 to -100)
- "Video Review" (type: link, connects a review video URL to a product URL)
- "Duplicate" (type: link, marks a link as a duplicate of another)
- "Similar" (type: link, connects related/similar content)

## Value Interfaces

A value interface defines **how** a user inputs a numeric value. It is independent of any specific facet and can be reused across facets or shared with other users.

**Core fields:**
- name (e.g., "5-Star Rating", "Thumbs Up/Down", "Heart Toggle")
- userId (creator)
- options: ordered list of selectable values, each with:
  - label (display text)
  - icon (emoji, image URL, or icon name)
  - value (integer from -100 to 100)
- isPublic (shareable)

**Numeric value range: -100 to 100**

This range enables:
- Positive-only scales (0 to 100)
- Negative-only scales (0 to -100)
- Bipolar scales (-100 to 100)
- Any granularity the user wants

**Built-in default interfaces:**

### 5-Star Rating
| Selection | Icon | Value |
|-----------|------|-------|
| 1 star | ★ | 20 |
| 2 stars | ★★ | 40 |
| 3 stars | ★★★ | 60 |
| 4 stars | ★★★★ | 80 |
| 5 stars | ★★★★★ | 100 |

### Thumbs Up/Down
| Selection | Icon | Value |
|-----------|------|-------|
| Thumbs down | 👎 | -100 |
| Thumbs up | 👆 | 100 |

### Heart Toggle
| Selection | Icon | Value |
|-----------|------|-------|
| Not hearted | 🤍 | 0 |
| Hearted | ❤️ | 100 |

### User-Created Example: "Poop Scale"
| Selection | Icon | Value |
|-----------|------|-------|
| 1 poop | 💩 | -20 |
| 2 poops | 💩💩 | -40 |
| 3 poops | 💩💩💩 | -60 |
| 4 poops | 💩💩💩💩 | -80 |
| 5 poops | 💩💩💩💩💩 | -100 |

**Customization:**
- Users can create interfaces with any number of options (2, 3, 5, 10, etc.)
- Each option has a custom icon (emoji, uploaded image, or icon library pick)
- Values are freely assigned within -100 to 100
- Interfaces are shareable — other users can browse and adopt them

## Link-Facet Attachments

When a user attaches a facet to a link, a link_facet record is created.

**Core fields:**
- linkId
- facetDefinitionId
- userId (who attached it — may differ from link owner)
- valueInterfaceId (which interface was used to set the value)
- numericValue (integer, -100 to 100, nullable for tags/text-only)
- textContent (nullable, for review/text facets)
- createdAt, updatedAt

**Key behaviors:**
- Multiple users can attach the same facet type to the same link
- Each attachment records which value interface was used
- A user can change their rating (updates numericValue + updatedAt)
- Tag-type facets have null numericValue
- Text-type facets have null numericValue but populated textContent
- Rating+text facets populate both
- Link-type facets populate targetLinkId to reference another link in the system

### Link-to-Link Connections

When a facet has type `link`, the attachment includes a `targetLinkId` pointing to another link. This enables:

- **Reviews:** A YouTube review video link connected to a product link via a "Video Review" facet
- **Duplicates:** Mark content as a duplicate of another link via a "Duplicate" facet
- **Similar/Related:** Connect similar content with a "Similar" facet
- **Source/Origin:** Connect a link to its original source

Link-type facets can also carry a numericValue (e.g., "how similar is this?" on a scale) and/or textContent (e.g., a note explaining the relationship). This makes the connection typed, directional, and annotatable.

The link graph that emerges from these connections enables:
- "Show me all reviews attached to this product"
- "Show me all links marked as duplicates of this one"
- "Show me the network of related content around this link"
- Deduplication assistance (suggest merges when users mark duplicates)

## Social Layer

### User Following
- Users follow other users
- Can filter follows by specific facet types ("show me only their educational ratings")
- Following creates a feed of the followed user's link activity and facet attachments

### Feeds
- Default feed: all activity from followed users
- Custom feeds: user-defined filters combining:
  - Specific followed users
  - Specific facet types
  - Minimum/maximum rating thresholds
  - Source types
  - Date ranges
  - Text search

### Shared Curation
- When visiting a link, users see aggregated facet data:
  - Average ratings across all public facet attachments
  - Individual reviews from followed users
  - Tag clouds from community facets
- The browser extension can surface this on-page (e.g., overlay showing community ratings/reviews when visiting a URL)

### Discoverability
- Public facet definitions are browsable — users discover new ways to categorize
- Public value interfaces are browsable — users discover creative rating widgets
- Links with high engagement across facets surface in discovery feeds

## Browser Extension Integration

The Manifest V3 extension serves dual purposes:

### Capture
- Quick-capture current page as a link
- Attach facets inline from extension popup
- Right-click context menu for capture

### Enrichment
- When visiting a URL that exists in Starboard:
  - Show a subtle indicator (badge, sidebar, or overlay)
  - Display the user's own facet attachments
  - Display followed users' reviews and ratings
  - Show aggregate community data for public links
- This creates the "shared curation layer for the internet" — every page you visit is enriched with Starboard data

## Collections

Starboard supports two types of collections:

### Smart Collections (Dynamic)
Saved queries that dynamically filter links:
- Filter by facet type + value range ("show me everything rated 80+ on Educational")
- Combine multiple facet filters with AND/OR/NOT logic
- Include/exclude followed users' links
- Sort by various criteria (date, rating, visit count, random)
- Pin to dashboard for quick access

### Curated Collections (Manual)
User-ordered lists for playlists, listicles, and hand-picked groupings:
- Explicit ordering — user controls the sequence (drag-and-drop reorder)
- Optional description per item (why this link is in position #3)
- Can combine with facet data (e.g., a "Top 10 Educational Videos" list where each item also shows its ratings)
- Shareable and followable like any other content
- Can be collaborative (multiple users contribute to a shared list, future)

**Use cases:**
- Favorite song playlists (ordered by preference)
- "Top 10 Best Horror Movies" listicle
- "My Recommended Learning Path" with ordered resources
- Gift idea lists with notes per item
- Reading lists in intended order

## User Stories

### Simple Bookmark Manager
A user captures links they find interesting. They use an "Overall Rating" facet with a 5-star interface to flag their favorites. They use tag facets ("recipes", "dev tools", "inspiration") to organize by topic. That's it — simple, personal, effective.

### Product Reviewer
A creator reviews products on YouTube. They capture product links and attach:
- A "Video Review" link-type facet connecting their YouTube review to the product
- A "Product Rating" rating facet with their score
- A "Written Review" text facet with a summary

Followers see new reviews in their feed. When any user visits that product URL, the browser extension shows the reviewer's rating and linked video review.

### Meme Curator / Deduplication
A user collecting memes finds duplicates across the internet. They use:
- A "Duplicate" link-type facet to connect copies to an original
- A "Similar" link-type facet for related-but-different versions

Over time this builds a graph of connected meme content, useful for deduplication and discovery.

### Playlist / Listicle Creator
A user wants to share their favorite songs. They create a curated collection "Best Indie Songs 2026" with manually ordered links. Each link can also have rating facets attached. Other users follow the collection and see updates as songs are added.

Another user creates "Top 10 Sci-Fi Movies" as an ordered listicle with a note per item explaining their ranking.

### Social Curation Feed
A user follows several people whose taste they trust. They create custom feeds:
- "Educational picks from @alice" — filtered to only Alice's "Educational" facet ratings above 80
- "All reviews from people I follow" — any followed user's "Review" facets
- "High-rated anything" — any facet with numericValue > 80 from followed users

## Design Principles

1. **Separation of concerns**: Facet definitions, value interfaces, and link attachments are independent entities that compose together
2. **User empowerment**: Users own their data, define their vocabulary, design their interfaces
3. **Progressive complexity**: Simple by default (5-star rating), powerful when needed (custom scales, review text, social feeds)
4. **Shareability**: Facets, interfaces, and curated collections can all be shared
5. **Composability**: Any facet + any value interface + any link = valid combination
