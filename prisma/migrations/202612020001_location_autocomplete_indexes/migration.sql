-- Autocomplete candidate lookup uses `lower(column) LIKE '%term%'` on Location
-- names and LocationAlias aliases. The existing btree indexes cannot serve a
-- leading-wildcard match, so every keystroke scanned the whole table.
-- Trigram GIN indexes make both the name and alias candidate branches indexable.

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS "Location_name_trgm_idx"
  ON "Location" USING gin (lower("name") gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "Location_normalizedName_trgm_idx"
  ON "Location" USING gin (lower("normalizedName") gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "LocationAlias_alias_trgm_idx"
  ON "LocationAlias" USING gin (lower("alias") gin_trgm_ops);

CREATE INDEX IF NOT EXISTS "LocationAlias_normalizedAlias_trgm_idx"
  ON "LocationAlias" USING gin (lower("normalizedAlias") gin_trgm_ops);

-- City filters are common on autocomplete and reverse lookups.
CREATE INDEX IF NOT EXISTS "Location_city_lower_idx"
  ON "Location" (lower("city"));
