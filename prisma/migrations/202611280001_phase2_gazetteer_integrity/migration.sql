-- Phase 2 gazetteer integrity. No columns are dropped or rewritten. The
-- checks below fail closed if legacy data already violates the new invariants;
-- operators must resolve those rows before applying this migration.

-- Per-source external IDs must identify one canonical Location row. NULL
-- providerPlaceId values remain allowed because Prisma/Postgres unique indexes
-- permit multiple NULLs.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM "LocationProviderRecord"
    WHERE "providerPlaceId" IS NOT NULL
    GROUP BY "source", "providerPlaceId"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION
      'Duplicate LocationProviderRecord source/providerPlaceId values found; resolve before applying Phase 2 migration.';
  END IF;
END $$;

DROP INDEX IF EXISTS "LocationProviderRecord_source_providerPlaceId_idx";
CREATE UNIQUE INDEX IF NOT EXISTS "LocationProviderRecord_source_providerPlaceId_key"
  ON "LocationProviderRecord"("source", "providerPlaceId");

-- Hierarchy edges must be unique and must never point at the same row.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "LocationHierarchy" WHERE "locationId" = "parentId"
  ) THEN
    RAISE EXCEPTION
      'LocationHierarchy self-parent rows found; resolve before applying Phase 2 migration.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM "LocationHierarchy"
    GROUP BY "locationId", "parentId", "relationType"
    HAVING COUNT(*) > 1
  ) THEN
    RAISE EXCEPTION
      'Duplicate LocationHierarchy edges found; resolve before applying Phase 2 migration.';
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS "LocationHierarchy_edge_key"
  ON "LocationHierarchy"("locationId", "parentId", "relationType");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'LocationHierarchy_no_self_parent'
      AND conrelid = '"LocationHierarchy"'::regclass
  ) THEN
    ALTER TABLE "LocationHierarchy"
      ADD CONSTRAINT "LocationHierarchy_no_self_parent"
      CHECK ("locationId" <> "parentId");
  END IF;
END $$;
