# ADR 002: Composable Facet System

## Status
Accepted (revised 2026-04-29)

## Context
Users need to annotate, rate, review, and tag links in ways that are personal, flexible, and shareable. A fixed rating system (e.g., just 5 stars) is too rigid. Different users have different mental models for categorization.

## Decision
Facets are user-defined annotation dimensions with four types: `rating`, `tag`, `text`, `rating_text`. The numeric input method is decoupled into a separate **ValueInterface** entity — an ordered set of options, each mapping an icon+label to an integer value in the range -100 to 100.

### Key separations:
- **FacetDefinition** = what dimension is being measured (name, type)
- **ValueInterface** = how the numeric value is input (widget with N options)
- **LinkFacet** = an instance of a facet attached to a link by a user

### Value range: -100 to 100
Supports positive scales (0-100), negative scales (0 to -100), and bipolar scales (-100 to 100). This accommodates 5-star ratings, thumbs up/down, heart toggles, custom N-point scales, and creative negative-only scales.

### Default value interfaces provided:
- 5-Star (20/40/60/80/100)
- Thumbs Up/Down (-100/100)
- Heart Toggle (0/100)

Users create custom interfaces with any number of options, custom icons (emoji/images), and freely assigned values.

### Shareability:
- FacetDefinitions can be public (other users adopt them)
- ValueInterfaces can be public (other users browse and use them)
- LinkFacets from followed users appear in social feeds

## Schema
- facet_definitions: id, user_id, name, type, default_value_interface_id, color, icon, description, is_public, use_count
- value_interfaces: id, user_id, name, is_public
- value_interface_options: id, value_interface_id, label, icon, value (-100 to 100), sort_order
- link_facets: id, link_id, facet_definition_id, user_id, value_interface_id, numeric_value (-100 to 100), text_content, created_at, updated_at

## Consequences
- Maximum flexibility for user expression
- Value interfaces are composable and shareable independently of facets
- Numeric range enables meaningful aggregation and filtering across different scales
- Requires facet management UI and value interface builder
- Browser extension can display aggregated facet data on visited pages
- Query complexity increases but SQLite handles the JOINs well
