-- Phase 3 provider foundation: add additive provider identities for the
-- permanent local gazetteer. Existing enum values and rows are untouched.
ALTER TYPE "PlaceSource" ADD VALUE IF NOT EXISTS 'OVERTURE';
ALTER TYPE "PlaceSource" ADD VALUE IF NOT EXISTS 'WIKIDATA';
ALTER TYPE "PlaceSource" ADD VALUE IF NOT EXISTS 'ETHIOPIAN_OFFICIAL_DATA';
