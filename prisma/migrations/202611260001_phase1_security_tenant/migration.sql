-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "PlaceSource" AS ENUM ('OPEN_STREET_MAP', 'PHOTON', 'NOMINATIM', 'GOOGLE_PLACES', 'MAPBOX', 'HERE', 'PELIAS', 'GEOAPIFY', 'APPLE_MAPS', 'MANUAL', 'PACKMAN', 'IMPORTED_DATASET', 'SCRAPER');

-- CreateEnum
CREATE TYPE "LocationType" AS ENUM ('APARTMENT', 'CONDOMINIUM', 'OFFICE', 'OFFICE_BUILDING', 'SHOPPING_MALL', 'HOTEL', 'HOSPITAL', 'SCHOOL', 'UNIVERSITY', 'RESTAURANT', 'WAREHOUSE', 'FACTORY', 'GOVERNMENT_OFFICE', 'BANK', 'PHARMACY', 'FUEL_STATION', 'PARKING', 'HOUSE', 'VILLA', 'ROAD', 'STREET', 'INTERSECTION', 'LANDMARK', 'BUS_STATION', 'AIRPORT', 'SMART_LOCKER', 'DORMITORY', 'SHOP', 'POLICE', 'FIRE_STATION', 'TAXI_STAND', 'PARK', 'CONSTRUCTION_SITE', 'OTHER');

-- CreateEnum
CREATE TYPE "ConfidenceLevel" AS ENUM ('VERY_LOW', 'LOW', 'MEDIUM', 'HIGH', 'VERY_HIGH');

-- CreateEnum
CREATE TYPE "ProviderStatus" AS ENUM ('HEALTHY', 'DEGRADED', 'UNHEALTHY', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "ImportJobStatus" AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'PARTIAL');

-- CreateEnum
CREATE TYPE "ScraperRunStatus" AS ENUM ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED');

-- CreateTable
CREATE TABLE "Location" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "locationType" "LocationType",
    "category" TEXT,
    "subcategory" TEXT,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "formattedAddress" TEXT,
    "street" TEXT,
    "houseNumber" TEXT,
    "district" TEXT,
    "subcity" TEXT,
    "city" TEXT,
    "region" TEXT,
    "country" TEXT NOT NULL DEFAULT 'Ethiopia',
    "postalCode" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Location_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocationProviderRecord" (
    "id" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "source" "PlaceSource" NOT NULL DEFAULT 'PACKMAN',
    "providerPlaceId" TEXT,
    "providerName" TEXT,
    "providerMetadata" JSONB,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LocationProviderRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocationAlias" (
    "id" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "alias" TEXT NOT NULL,
    "language" TEXT,
    "isPreferred" BOOLEAN NOT NULL DEFAULT false,
    "source" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LocationAlias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocationGeometry" (
    "id" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "geometryType" TEXT NOT NULL DEFAULT 'point',
    "coordinates" JSONB NOT NULL,
    "precision" DOUBLE PRECISION,
    "source" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LocationGeometry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocationHierarchy" (
    "id" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "parentId" TEXT NOT NULL,
    "relationType" TEXT NOT NULL DEFAULT 'contains',
    "depth" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "LocationHierarchy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocationAccess" (
    "id" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "hasGate" BOOLEAN NOT NULL DEFAULT false,
    "hasSecurity" BOOLEAN NOT NULL DEFAULT false,
    "hasElevator" BOOLEAN NOT NULL DEFAULT false,
    "hasParking" BOOLEAN NOT NULL DEFAULT false,
    "accessHours" TEXT,
    "accessNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LocationAccess_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocationEnrichment" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default',
    "locationId" TEXT,
    "userId" TEXT,
    "suggestedName" TEXT,
    "finalName" TEXT NOT NULL,
    "locationType" "LocationType",
    "extraDetails" JSONB,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "coordHash" TEXT NOT NULL,
    "savePlace" BOOLEAN NOT NULL DEFAULT false,
    "savedLabel" TEXT,
    "sourceProvider" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LocationEnrichment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocationConfidence" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default',
    "locationId" TEXT,
    "coordHash" TEXT NOT NULL,
    "successfulDeliveries" INTEGER NOT NULL DEFAULT 0,
    "failedDeliveries" INTEGER NOT NULL DEFAULT 0,
    "driverCorrections" INTEGER NOT NULL DEFAULT 0,
    "driverHelpRequests" INTEGER NOT NULL DEFAULT 0,
    "successfulFirstAttempt" INTEGER NOT NULL DEFAULT 0,
    "customerCorrections" INTEGER NOT NULL DEFAULT 0,
    "confirmationCount" INTEGER NOT NULL DEFAULT 0,
    "editCount" INTEGER NOT NULL DEFAULT 0,
    "confidenceScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "confidenceLevel" "ConfidenceLevel" NOT NULL DEFAULT 'VERY_LOW',
    "lastSuccessfulDelivery" TIMESTAMP(3),
    "lastConfirmedAt" TIMESTAMP(3),
    "lastUpdatedAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LocationConfidence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocationRecommendation" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default',
    "locationId" TEXT,
    "coordHash" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "recommendedName" TEXT NOT NULL,
    "acceptedNames" TEXT[],
    "enrichmentCount" INTEGER NOT NULL DEFAULT 0,
    "deliveryCount" INTEGER NOT NULL DEFAULT 0,
    "lastUsedAt" TIMESTAMP(3),
    "providerScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "locationType" "LocationType",
    "acceptedProvider" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "LocationRecommendation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LocationSearchHistory" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default',
    "locationId" TEXT,
    "query" TEXT NOT NULL,
    "normalizedQuery" TEXT NOT NULL,
    "userId" TEXT,
    "source" TEXT NOT NULL,
    "responseTimeMs" INTEGER NOT NULL,
    "resultCount" INTEGER NOT NULL,
    "provider" TEXT NOT NULL,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LocationSearchHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SavedPlace" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default',
    "userId" TEXT NOT NULL,
    "locationId" TEXT,
    "label" TEXT NOT NULL,
    "name" TEXT,
    "address" TEXT,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "city" TEXT,
    "locationType" "LocationType",
    "extraDetails" JSONB,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "SavedPlace_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Place" (
    "id" TEXT NOT NULL,
    "officialName" TEXT,
    "displayName" TEXT,
    "shortName" TEXT,
    "normalizedName" TEXT NOT NULL,
    "aliases" TEXT[],
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "formattedAddress" TEXT,
    "street" TEXT,
    "houseNumber" TEXT,
    "building" TEXT,
    "block" TEXT,
    "floor" TEXT,
    "unit" TEXT,
    "district" TEXT,
    "subcity" TEXT,
    "city" TEXT,
    "region" TEXT,
    "country" TEXT NOT NULL DEFAULT 'Ethiopia',
    "postalCode" TEXT,
    "locationType" "LocationType",
    "category" TEXT,
    "subcategory" TEXT,
    "source" "PlaceSource" NOT NULL DEFAULT 'PACKMAN',
    "providerPlaceId" TEXT,
    "providerMetadata" JSONB,
    "popularity" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "searchCount" INTEGER NOT NULL DEFAULT 0,
    "selectionCount" INTEGER NOT NULL DEFAULT 0,
    "verified" BOOLEAN NOT NULL DEFAULT false,
    "recommendationConfidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "recommendationCount" INTEGER NOT NULL DEFAULT 0,
    "confirmationCount" INTEGER NOT NULL DEFAULT 0,
    "editCount" INTEGER NOT NULL DEFAULT 0,
    "lastConfirmedAt" TIMESTAMP(3),
    "lastEditedAt" TIMESTAMP(3),
    "sourceProvider" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Place_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecommendCache" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default',
    "coordHash" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "recommendedName" TEXT NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "enrichmentCount" INTEGER NOT NULL DEFAULT 0,
    "editCount" INTEGER NOT NULL DEFAULT 0,
    "providerMetadata" JSONB,
    "locationType" "LocationType",
    "acceptedProvider" TEXT,
    "lastEnrichedAt" TIMESTAMP(3),
    "lastEditedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RecommendCache_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PlaceConfirmation" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default',
    "placeId" TEXT,
    "coordHash" TEXT,
    "userId" TEXT,
    "acceptedName" TEXT NOT NULL,
    "locationType" "LocationType",
    "extraDetails" JSONB,
    "isEdit" BOOLEAN NOT NULL DEFAULT false,
    "sourceProvider" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PlaceConfirmation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SearchHistory" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default',
    "query" TEXT NOT NULL,
    "normalizedQuery" TEXT NOT NULL,
    "selectedPlaceId" TEXT,
    "userId" TEXT,
    "source" TEXT NOT NULL,
    "responseTimeMs" INTEGER NOT NULL,
    "resultCount" INTEGER NOT NULL,
    "provider" TEXT NOT NULL,
    "ipAddress" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SearchHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RouteHistory" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default',
    "originLat" DOUBLE PRECISION NOT NULL,
    "originLng" DOUBLE PRECISION NOT NULL,
    "destLat" DOUBLE PRECISION NOT NULL,
    "destLng" DOUBLE PRECISION NOT NULL,
    "profile" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "distanceM" DOUBLE PRECISION NOT NULL,
    "durationS" DOUBLE PRECISION NOT NULL,
    "cacheStatus" TEXT NOT NULL,
    "processingTimeMs" INTEGER NOT NULL,
    "requestHash" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "sessionId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RouteHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProviderHealth" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "status" "ProviderStatus" NOT NULL DEFAULT 'UNKNOWN',
    "latencyMs" INTEGER,
    "lastSuccessAt" TIMESTAMP(3),
    "lastFailureAt" TIMESTAMP(3),
    "failureCount" INTEGER NOT NULL DEFAULT 0,
    "consecutiveFailures" INTEGER NOT NULL DEFAULT 0,
    "uptimePercent" DOUBLE PRECISION,
    "metadata" JSONB,
    "lastCheckedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProviderHealth_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TrafficSegment" (
    "id" TEXT NOT NULL,
    "segmentId" TEXT NOT NULL,
    "profile" TEXT NOT NULL,
    "averageSpeed" DOUBLE PRECISION,
    "historicalSpeed" DOUBLE PRECISION,
    "congestion" DOUBLE PRECISION,
    "source" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "recordedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),

    CONSTRAINT "TrafficSegment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CacheStatistics" (
    "id" TEXT NOT NULL,
    "cacheKey" TEXT NOT NULL,
    "cacheType" TEXT NOT NULL,
    "hitCount" INTEGER NOT NULL DEFAULT 0,
    "missCount" INTEGER NOT NULL DEFAULT 0,
    "ttlSeconds" INTEGER NOT NULL,
    "lastAccessedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CacheStatistics_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportJob" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "status" "ImportJobStatus" NOT NULL DEFAULT 'PENDING',
    "totalRecords" INTEGER NOT NULL DEFAULT 0,
    "importedRecords" INTEGER NOT NULL DEFAULT 0,
    "failedRecords" INTEGER NOT NULL DEFAULT 0,
    "config" JSONB,
    "errorLog" JSONB,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ImportJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScraperRun" (
    "id" TEXT NOT NULL,
    "scraper" TEXT NOT NULL,
    "status" "ScraperRunStatus" NOT NULL DEFAULT 'PENDING',
    "urlsVisited" INTEGER NOT NULL DEFAULT 0,
    "placesFound" INTEGER NOT NULL DEFAULT 0,
    "placesImported" INTEGER NOT NULL DEFAULT 0,
    "startedAt" TIMESTAMP(3),
    "completedAt" TIMESTAMP(3),
    "errorLog" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ScraperRun_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportAudit" (
    "id" TEXT NOT NULL,
    "importer" TEXT NOT NULL,
    "durationMs" INTEGER NOT NULL,
    "totalRecords" INTEGER NOT NULL,
    "importedRecords" INTEGER NOT NULL,
    "skippedRecords" INTEGER NOT NULL,
    "failedRecords" INTEGER NOT NULL,
    "errorLog" JSONB,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ImportAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScraperAudit" (
    "id" TEXT NOT NULL,
    "scraper" TEXT NOT NULL,
    "pagesVisited" INTEGER NOT NULL DEFAULT 0,
    "placesFound" INTEGER NOT NULL DEFAULT 0,
    "placesImported" INTEGER NOT NULL DEFAULT 0,
    "failures" INTEGER NOT NULL DEFAULT 0,
    "durationMs" INTEGER,
    "errorLog" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ScraperAudit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RouteSession" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default',
    "deliveryId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "profile" TEXT NOT NULL,
    "originLat" DOUBLE PRECISION NOT NULL,
    "originLng" DOUBLE PRECISION NOT NULL,
    "destLat" DOUBLE PRECISION NOT NULL,
    "destLng" DOUBLE PRECISION NOT NULL,
    "distanceMeters" DOUBLE PRECISION NOT NULL,
    "durationSeconds" INTEGER NOT NULL,
    "geometry" JSONB NOT NULL,
    "instructions" JSONB,
    "routeHash" TEXT NOT NULL,
    "currentRevision" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RouteSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RouteRevision" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default',
    "sessionId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "previous_revision_id" TEXT,
    "provider" TEXT NOT NULL,
    "profile" TEXT NOT NULL,
    "geometry" JSONB NOT NULL,
    "distanceMeters" DOUBLE PRECISION NOT NULL,
    "durationSeconds" INTEGER NOT NULL,
    "instructions" JSONB,
    "reason" TEXT NOT NULL DEFAULT 'INITIAL',
    "processingTimeMs" INTEGER,
    "cacheHit" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RouteRevision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiKey" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "keyPrefix" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'service',
    "permissions" TEXT[],
    "rateLimit" INTEGER NOT NULL DEFAULT 600,
    "allowedOrigins" TEXT[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "expiresAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApiKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiKeyUsage" (
    "id" TEXT NOT NULL,
    "apiKeyId" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "statusCode" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApiKeyUsage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiKeyAudit" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL,
    "apiKeyId" TEXT,
    "action" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "details" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ApiKeyAudit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Location_normalizedName_idx" ON "Location"("normalizedName");

-- CreateIndex
CREATE INDEX "Location_latitude_longitude_idx" ON "Location"("latitude", "longitude");

-- CreateIndex
CREATE INDEX "Location_city_subcity_idx" ON "Location"("city", "subcity");

-- CreateIndex
CREATE INDEX "Location_locationType_idx" ON "Location"("locationType");

-- CreateIndex
CREATE INDEX "Location_category_idx" ON "Location"("category");

-- CreateIndex
CREATE INDEX "LocationProviderRecord_locationId_idx" ON "LocationProviderRecord"("locationId");

-- CreateIndex
CREATE INDEX "LocationProviderRecord_source_idx" ON "LocationProviderRecord"("source");

-- CreateIndex
CREATE INDEX "LocationProviderRecord_providerPlaceId_idx" ON "LocationProviderRecord"("providerPlaceId");

-- CreateIndex
CREATE INDEX "LocationAlias_locationId_idx" ON "LocationAlias"("locationId");

-- CreateIndex
CREATE INDEX "LocationAlias_alias_idx" ON "LocationAlias"("alias");

-- CreateIndex
CREATE INDEX "LocationGeometry_locationId_idx" ON "LocationGeometry"("locationId");

-- CreateIndex
CREATE INDEX "LocationHierarchy_locationId_idx" ON "LocationHierarchy"("locationId");

-- CreateIndex
CREATE INDEX "LocationHierarchy_parentId_idx" ON "LocationHierarchy"("parentId");

-- CreateIndex
CREATE UNIQUE INDEX "LocationAccess_locationId_key" ON "LocationAccess"("locationId");

-- CreateIndex
CREATE INDEX "LocationEnrichment_coordHash_idx" ON "LocationEnrichment"("coordHash");

-- CreateIndex
CREATE INDEX "LocationEnrichment_userId_idx" ON "LocationEnrichment"("userId");

-- CreateIndex
CREATE INDEX "LocationEnrichment_locationId_idx" ON "LocationEnrichment"("locationId");

-- CreateIndex
CREATE INDEX "LocationEnrichment_tenantId_coordHash_idx" ON "LocationEnrichment"("tenantId", "coordHash");

-- CreateIndex
CREATE UNIQUE INDEX "LocationConfidence_locationId_key" ON "LocationConfidence"("locationId");

-- CreateIndex
CREATE INDEX "LocationConfidence_coordHash_idx" ON "LocationConfidence"("coordHash");

-- CreateIndex
CREATE INDEX "LocationConfidence_locationId_idx" ON "LocationConfidence"("locationId");

-- CreateIndex
CREATE UNIQUE INDEX "LocationConfidence_tenantId_coordHash_key" ON "LocationConfidence"("tenantId", "coordHash");

-- CreateIndex
CREATE INDEX "LocationRecommendation_coordHash_idx" ON "LocationRecommendation"("coordHash");

-- CreateIndex
CREATE INDEX "LocationRecommendation_locationId_idx" ON "LocationRecommendation"("locationId");

-- CreateIndex
CREATE UNIQUE INDEX "LocationRecommendation_tenantId_coordHash_key" ON "LocationRecommendation"("tenantId", "coordHash");

-- CreateIndex
CREATE INDEX "LocationSearchHistory_normalizedQuery_idx" ON "LocationSearchHistory"("normalizedQuery");

-- CreateIndex
CREATE INDEX "LocationSearchHistory_locationId_idx" ON "LocationSearchHistory"("locationId");

-- CreateIndex
CREATE INDEX "LocationSearchHistory_createdAt_idx" ON "LocationSearchHistory"("createdAt");

-- CreateIndex
CREATE INDEX "LocationSearchHistory_tenantId_idx" ON "LocationSearchHistory"("tenantId");

-- CreateIndex
CREATE INDEX "SavedPlace_userId_idx" ON "SavedPlace"("userId");

-- CreateIndex
CREATE INDEX "SavedPlace_userId_deletedAt_idx" ON "SavedPlace"("userId", "deletedAt");

-- CreateIndex
CREATE INDEX "SavedPlace_tenantId_userId_deletedAt_idx" ON "SavedPlace"("tenantId", "userId", "deletedAt");

-- CreateIndex
CREATE INDEX "SavedPlace_locationId_idx" ON "SavedPlace"("locationId");

-- CreateIndex
CREATE INDEX "Place_normalizedName_idx" ON "Place"("normalizedName");

-- CreateIndex
CREATE INDEX "Place_city_subcity_idx" ON "Place"("city", "subcity");

-- CreateIndex
CREATE INDEX "Place_category_idx" ON "Place"("category");

-- CreateIndex
CREATE INDEX "Place_source_idx" ON "Place"("source");

-- CreateIndex
CREATE INDEX "Place_verified_popularity_idx" ON "Place"("verified", "popularity");

-- CreateIndex
CREATE INDEX "Place_searchCount_idx" ON "Place"("searchCount");

-- CreateIndex
CREATE INDEX "Place_latitude_longitude_idx" ON "Place"("latitude", "longitude");

-- CreateIndex
CREATE INDEX "Place_locationType_idx" ON "Place"("locationType");

-- CreateIndex
CREATE INDEX "Place_confidence_idx" ON "Place"("confidence");

-- CreateIndex
CREATE INDEX "Place_recommendationConfidence_idx" ON "Place"("recommendationConfidence");

-- CreateIndex
CREATE INDEX "RecommendCache_coordHash_idx" ON "RecommendCache"("coordHash");

-- CreateIndex
CREATE UNIQUE INDEX "RecommendCache_tenantId_coordHash_key" ON "RecommendCache"("tenantId", "coordHash");

-- CreateIndex
CREATE INDEX "PlaceConfirmation_placeId_idx" ON "PlaceConfirmation"("placeId");

-- CreateIndex
CREATE INDEX "PlaceConfirmation_coordHash_idx" ON "PlaceConfirmation"("coordHash");

-- CreateIndex
CREATE INDEX "PlaceConfirmation_userId_idx" ON "PlaceConfirmation"("userId");

-- CreateIndex
CREATE INDEX "PlaceConfirmation_tenantId_coordHash_idx" ON "PlaceConfirmation"("tenantId", "coordHash");

-- CreateIndex
CREATE INDEX "SearchHistory_normalizedQuery_idx" ON "SearchHistory"("normalizedQuery");

-- CreateIndex
CREATE INDEX "SearchHistory_selectedPlaceId_idx" ON "SearchHistory"("selectedPlaceId");

-- CreateIndex
CREATE INDEX "SearchHistory_createdAt_idx" ON "SearchHistory"("createdAt");

-- CreateIndex
CREATE INDEX "SearchHistory_tenantId_normalizedQuery_idx" ON "SearchHistory"("tenantId", "normalizedQuery");

-- CreateIndex
CREATE INDEX "RouteHistory_requestHash_idx" ON "RouteHistory"("requestHash");

-- CreateIndex
CREATE INDEX "RouteHistory_profile_idx" ON "RouteHistory"("profile");

-- CreateIndex
CREATE INDEX "RouteHistory_createdAt_idx" ON "RouteHistory"("createdAt");

-- CreateIndex
CREATE INDEX "RouteHistory_tenantId_requestHash_idx" ON "RouteHistory"("tenantId", "requestHash");

-- CreateIndex
CREATE UNIQUE INDEX "ProviderHealth_provider_key" ON "ProviderHealth"("provider");

-- CreateIndex
CREATE INDEX "TrafficSegment_segmentId_profile_idx" ON "TrafficSegment"("segmentId", "profile");

-- CreateIndex
CREATE INDEX "TrafficSegment_recordedAt_idx" ON "TrafficSegment"("recordedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CacheStatistics_cacheKey_key" ON "CacheStatistics"("cacheKey");

-- CreateIndex
CREATE INDEX "RouteSession_deliveryId_idx" ON "RouteSession"("deliveryId");

-- CreateIndex
CREATE INDEX "RouteSession_tenantId_deliveryId_idx" ON "RouteSession"("tenantId", "deliveryId");

-- CreateIndex
CREATE INDEX "RouteSession_routeHash_idx" ON "RouteSession"("routeHash");

-- CreateIndex
CREATE UNIQUE INDEX "RouteSession_tenantId_deliveryId_key" ON "RouteSession"("tenantId", "deliveryId");

-- CreateIndex
CREATE INDEX "RouteRevision_sessionId_idx" ON "RouteRevision"("sessionId");

-- CreateIndex
CREATE INDEX "RouteRevision_previous_revision_id_idx" ON "RouteRevision"("previous_revision_id");

-- CreateIndex
CREATE UNIQUE INDEX "RouteRevision_sessionId_version_key" ON "RouteRevision"("sessionId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "ApiKey_keyPrefix_key" ON "ApiKey"("keyPrefix");

-- CreateIndex
CREATE INDEX "ApiKey_tenantId_idx" ON "ApiKey"("tenantId");

-- CreateIndex
CREATE INDEX "ApiKey_tenantId_isActive_idx" ON "ApiKey"("tenantId", "isActive");

-- CreateIndex
CREATE INDEX "ApiKeyUsage_apiKeyId_createdAt_idx" ON "ApiKeyUsage"("apiKeyId", "createdAt");

-- CreateIndex
CREATE INDEX "ApiKeyUsage_tenantId_createdAt_idx" ON "ApiKeyUsage"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "ApiKeyAudit_tenantId_createdAt_idx" ON "ApiKeyAudit"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "ApiKeyAudit_apiKeyId_createdAt_idx" ON "ApiKeyAudit"("apiKeyId", "createdAt");

-- AddForeignKey
ALTER TABLE "LocationProviderRecord" ADD CONSTRAINT "LocationProviderRecord_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocationAlias" ADD CONSTRAINT "LocationAlias_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocationGeometry" ADD CONSTRAINT "LocationGeometry_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocationHierarchy" ADD CONSTRAINT "LocationHierarchy_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocationHierarchy" ADD CONSTRAINT "LocationHierarchy_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Location"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocationAccess" ADD CONSTRAINT "LocationAccess_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocationEnrichment" ADD CONSTRAINT "LocationEnrichment_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocationConfidence" ADD CONSTRAINT "LocationConfidence_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocationRecommendation" ADD CONSTRAINT "LocationRecommendation_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LocationSearchHistory" ADD CONSTRAINT "LocationSearchHistory_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SavedPlace" ADD CONSTRAINT "SavedPlace_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlaceConfirmation" ADD CONSTRAINT "PlaceConfirmation_placeId_fkey" FOREIGN KEY ("placeId") REFERENCES "Place"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SearchHistory" ADD CONSTRAINT "SearchHistory_selectedPlaceId_fkey" FOREIGN KEY ("selectedPlaceId") REFERENCES "Place"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RouteRevision" ADD CONSTRAINT "RouteRevision_previous_revision_id_fkey" FOREIGN KEY ("previous_revision_id") REFERENCES "RouteRevision"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RouteRevision" ADD CONSTRAINT "RouteRevision_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "RouteSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiKeyUsage" ADD CONSTRAINT "ApiKeyUsage_apiKeyId_fkey" FOREIGN KEY ("apiKeyId") REFERENCES "ApiKey"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiKeyAudit" ADD CONSTRAINT "ApiKeyAudit_apiKeyId_fkey" FOREIGN KEY ("apiKeyId") REFERENCES "ApiKey"("id") ON DELETE SET NULL ON UPDATE CASCADE;
