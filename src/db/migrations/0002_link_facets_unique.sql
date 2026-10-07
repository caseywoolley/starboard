CREATE UNIQUE INDEX IF NOT EXISTS "link_facets_link_facet_uniq" ON "link_facets" ("link_id", "facet_definition_id") WHERE "target_link_id" IS NULL;
