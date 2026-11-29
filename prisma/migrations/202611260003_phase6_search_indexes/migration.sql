-- Trigram and full-text indexes for place autocomplete search.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- concat_ws and array_to_string are STABLE, so PostgreSQL rejects them directly
-- in index expressions. These wrappers declare the same deterministic behavior
-- as IMMUTABLE; the repository query uses the same functions so the planner can
-- match the expression indexes.
CREATE OR REPLACE FUNCTION map_concat_ws(separator text, VARIADIC parts text[])
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$ SELECT concat_ws(separator, VARIADIC parts) $$;

CREATE OR REPLACE FUNCTION map_array_to_string(parts text[], delimiter text)
RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE
AS $$ SELECT array_to_string(parts, delimiter) $$;

CREATE INDEX "Place_search_text_trgm_idx"
  ON "Place" USING gin (
    lower(map_concat_ws(
      ' ',
      COALESCE("displayName", ''),
      COALESCE("officialName", ''),
      COALESCE("normalizedName", ''),
      COALESCE("formattedAddress", ''),
      COALESCE("subcity", ''),
      COALESCE("city", ''),
      COALESCE(map_array_to_string("aliases", ' '), '')
    )) gin_trgm_ops
  );

CREATE INDEX "Place_search_text_tsv_idx"
  ON "Place" USING gin (
    to_tsvector(
      'simple',
      map_concat_ws(
        ' ',
        COALESCE("normalizedName", ''),
        COALESCE("displayName", ''),
        COALESCE("officialName", ''),
        COALESCE("subcity", '')
      )
    )
  );

-- Bounding-box prefilter for nearby search; the existing
-- Place_latitude_longitude_idx serves uncategorized queries.
CREATE INDEX "Place_category_latitude_longitude_idx"
  ON "Place"("category", "latitude", "longitude");
