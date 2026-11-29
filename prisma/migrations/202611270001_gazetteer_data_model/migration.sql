-- Gazetteer data-model strengthening. Additive only: no existing column is
-- dropped, renamed, or rewritten. Administrative levels are stored as text so
-- source-specific classifications and special structures remain configurable.

-- Canonical place identity, lifecycle, verification evidence, and provenance.
ALTER TABLE "Location"
  ADD COLUMN IF NOT EXISTS "primaryLanguage" TEXT,
  ADD COLUMN IF NOT EXISTS "countryCode" TEXT NOT NULL DEFAULT 'ET',
  ADD COLUMN IF NOT EXISTS "population" INTEGER,
  ADD COLUMN IF NOT EXISTS "elevationMeters" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "adminLevel" TEXT,
  ADD COLUMN IF NOT EXISTS "sourceAdminClassification" TEXT,
  ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS "verifiedAt" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "verifiedBy" TEXT,
  ADD COLUMN IF NOT EXISTS "verificationSource" TEXT,
  ADD COLUMN IF NOT EXISTS "importBatchId" TEXT,
  ADD COLUMN IF NOT EXISTS "sourceDataset" TEXT,
  ADD COLUMN IF NOT EXISTS "sourceDatasetVersion" TEXT,
  ADD COLUMN IF NOT EXISTS "licenseRef" TEXT,
  ADD COLUMN IF NOT EXISTS "attribution" TEXT,
  ADD COLUMN IF NOT EXISTS "lastUpdatedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "Location_isActive_verified_idx" ON "Location"("isActive", "verified");
CREATE INDEX IF NOT EXISTS "Location_adminLevel_idx" ON "Location"("adminLevel");
CREATE INDEX IF NOT EXISTS "Location_importBatchId_idx" ON "Location"("importBatchId");
CREATE INDEX IF NOT EXISTS "Location_sourceDataset_version_idx" ON "Location"("sourceDataset", "sourceDatasetVersion");

-- Per-source provenance. providerPlaceId remains the original source record ID.
ALTER TABLE "LocationProviderRecord"
  ADD COLUMN IF NOT EXISTS "originalName" TEXT,
  ADD COLUMN IF NOT EXISTS "importBatchId" TEXT,
  ADD COLUMN IF NOT EXISTS "datasetVersion" TEXT,
  ADD COLUMN IF NOT EXISTS "sourceUrl" TEXT,
  ADD COLUMN IF NOT EXISTS "licenseRef" TEXT,
  ADD COLUMN IF NOT EXISTS "attribution" TEXT,
  ADD COLUMN IF NOT EXISTS "lastUpdatedAt" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "LocationProviderRecord_importBatchId_idx" ON "LocationProviderRecord"("importBatchId");
CREATE INDEX IF NOT EXISTS "LocationProviderRecord_source_providerPlaceId_idx" ON "LocationProviderRecord"("source", "providerPlaceId");

-- Structured multilingual names. Original alias text is preserved; the
-- normalized column is searchable and backfilled from existing rows.
ALTER TABLE "LocationAlias"
  ADD COLUMN IF NOT EXISTS "normalizedAlias" TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS "nameType" TEXT NOT NULL DEFAULT 'alias',
  ADD COLUMN IF NOT EXISTS "sourceReference" TEXT,
  ADD COLUMN IF NOT EXISTS "verified" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "verifiedAt" TIMESTAMP(3);

UPDATE "LocationAlias"
  SET "normalizedAlias" = lower(btrim("alias"))
  WHERE "normalizedAlias" = '';

CREATE INDEX IF NOT EXISTS "LocationAlias_normalizedAlias_idx" ON "LocationAlias"("normalizedAlias");
CREATE INDEX IF NOT EXISTS "LocationAlias_language_nameType_idx" ON "LocationAlias"("language", "nameType");

-- Geometry provenance; geometryType remains text to preserve source semantics.
ALTER TABLE "LocationGeometry"
  ADD COLUMN IF NOT EXISTS "importBatchId" TEXT,
  ADD COLUMN IF NOT EXISTS "datasetVersion" TEXT,
  ADD COLUMN IF NOT EXISTS "licenseRef" TEXT,
  ADD COLUMN IF NOT EXISTS "attribution" TEXT;

CREATE INDEX IF NOT EXISTS "LocationGeometry_importBatchId_idx" ON "LocationGeometry"("importBatchId");

-- Configurable administrative/source hierarchy evidence.
ALTER TABLE "LocationHierarchy"
  ADD COLUMN IF NOT EXISTS "levelType" TEXT,
  ADD COLUMN IF NOT EXISTS "sourceClassification" TEXT,
  ADD COLUMN IF NOT EXISTS "confidence" DOUBLE PRECISION,
  ADD COLUMN IF NOT EXISTS "isAuthoritative" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "validFrom" TIMESTAMP(3),
  ADD COLUMN IF NOT EXISTS "validTo" TIMESTAMP(3);

CREATE INDEX IF NOT EXISTS "LocationHierarchy_levelType_idx" ON "LocationHierarchy"("levelType");

-- Backward-compatible bridge from active legacy Place rows to the canonical
-- Location record. Nullable, so existing ingest/search paths keep working.
ALTER TABLE "Place"
  ADD COLUMN IF NOT EXISTS "locationId" TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'Place_locationId_fkey'
      AND conrelid = '"Place"'::regclass
  ) THEN
    ALTER TABLE "Place"
      ADD CONSTRAINT "Place_locationId_fkey"
      FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "Place_locationId_idx" ON "Place"("locationId");
