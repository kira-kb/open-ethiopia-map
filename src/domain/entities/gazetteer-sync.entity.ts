/**
 * Portable gazetteer snapshot and sync contracts.
 *
 * The snapshot contains only reference/location data. Authentication, admin,
 * delivery, saved-place, route-session, and audit tables are deliberately
 * excluded. Names are copied from the source database; this module never
 * translates, invents, or infers a name.
 */

export const GAZETTEER_SYNC_TABLES = [
  "Location",
  "LocationProviderRecord",
  "LocationAlias",
  "LocationGeometry",
  "LocationHierarchy",
  "LocationAccess",
  "LocationConfidence",
  "LocationRecommendation",
  "Place",
] as const;

export type GazetteerSyncTable = (typeof GAZETTEER_SYNC_TABLES)[number];

export const GAZETTEER_SYNC_COLUMNS: Record<GazetteerSyncTable, readonly string[]> = {
  Location: [
    "id",
    "name",
    "normalizedName",
    "primaryLanguage",
    "latitude",
    "longitude",
    "locationType",
    "category",
    "subcategory",
    "countryCode",
    "population",
    "elevationMeters",
    "adminLevel",
    "sourceAdminClassification",
    "isActive",
    "verified",
    "verifiedAt",
    "verifiedBy",
    "verificationSource",
    "importBatchId",
    "sourceDataset",
    "sourceDatasetVersion",
    "licenseRef",
    "attribution",
    "lastUpdatedAt",
    "formattedAddress",
    "street",
    "houseNumber",
    "district",
    "subcity",
    "city",
    "region",
    "country",
    "postalCode",
    "createdAt",
    "updatedAt",
  ],
  LocationProviderRecord: [
    "id",
    "locationId",
    "source",
    "providerPlaceId",
    "providerName",
    "originalName",
    "importBatchId",
    "datasetVersion",
    "sourceUrl",
    "licenseRef",
    "attribution",
    "providerMetadata",
    "importedAt",
    "lastUpdatedAt",
  ],
  LocationAlias: [
    "id",
    "locationId",
    "alias",
    "normalizedAlias",
    "language",
    "nameType",
    "isPreferred",
    "source",
    "sourceReference",
    "verified",
    "verifiedAt",
    "createdAt",
  ],
  LocationGeometry: [
    "id",
    "locationId",
    "geometryType",
    "coordinates",
    "precision",
    "source",
    "importBatchId",
    "datasetVersion",
    "licenseRef",
    "attribution",
    "createdAt",
  ],
  LocationHierarchy: [
    "id",
    "locationId",
    "parentId",
    "relationType",
    "depth",
    "levelType",
    "sourceClassification",
    "confidence",
    "isAuthoritative",
    "validFrom",
    "validTo",
  ],
  LocationAccess: [
    "id",
    "locationId",
    "hasGate",
    "hasSecurity",
    "hasElevator",
    "hasParking",
    "accessHours",
    "accessNotes",
    "createdAt",
    "updatedAt",
  ],
  LocationConfidence: [
    "id",
    "tenantId",
    "locationId",
    "coordHash",
    "successfulDeliveries",
    "failedDeliveries",
    "driverCorrections",
    "driverHelpRequests",
    "successfulFirstAttempt",
    "customerCorrections",
    "confirmationCount",
    "editCount",
    "confidenceScore",
    "confidenceLevel",
    "confidenceReason",
    "lastSuccessfulDelivery",
    "lastConfirmedAt",
    "lastEventAt",
    "lastUpdatedAt",
    "createdAt",
  ],
  LocationRecommendation: [
    "id",
    "tenantId",
    "locationId",
    "coordHash",
    "latitude",
    "longitude",
    "recommendedName",
    "acceptedNames",
    "enrichmentCount",
    "deliveryCount",
    "lastUsedAt",
    "providerScore",
    "locationType",
    "acceptedProvider",
    "createdAt",
    "updatedAt",
  ],
  Place: [
    "id",
    "officialName",
    "displayName",
    "shortName",
    "normalizedName",
    "aliases",
    "latitude",
    "longitude",
    "formattedAddress",
    "street",
    "houseNumber",
    "building",
    "block",
    "floor",
    "unit",
    "district",
    "subcity",
    "city",
    "region",
    "country",
    "postalCode",
    "locationType",
    "category",
    "subcategory",
    "source",
    "providerPlaceId",
    "providerMetadata",
    "popularity",
    "confidence",
    "searchCount",
    "selectionCount",
    "verified",
    "recommendationConfidence",
    "recommendationCount",
    "confirmationCount",
    "editCount",
    "lastConfirmedAt",
    "lastEditedAt",
    "sourceProvider",
    "metadata",
    "locationId",
    "createdAt",
    "updatedAt",
  ],
};

export const GAZETTEER_SYNC_FILES: Record<GazetteerSyncTable, string> = {
  Location: "location.csv",
  LocationProviderRecord: "location-provider-record.csv",
  LocationAlias: "location-alias.csv",
  LocationGeometry: "location-geometry.csv",
  LocationHierarchy: "location-hierarchy.csv",
  LocationAccess: "location-access.csv",
  LocationConfidence: "location-confidence.csv",
  LocationRecommendation: "location-recommendation.csv",
  Place: "place.csv",
};

export interface GazetteerNamePattern {
  id: string;
  description: string;
  /** JavaScript regular expression source. */
  pattern: string;
  /** Equivalent PostgreSQL POSIX regular expression source. */
  sqlPattern: string;
}

export interface GazetteerRefineRules {
  country: string;
  minLatitude: number;
  maxLatitude: number;
  minLongitude: number;
  maxLongitude: number;
  minNameLength: number;
  rejectPatterns: GazetteerNamePattern[];
  dedupe: {
    keys: string[];
    orderBy: string;
  };
}

export const DEFAULT_GAZETTEER_REFINE_RULES: GazetteerRefineRules = {
  country: "Ethiopia",
  minLatitude: 3,
  maxLatitude: 15,
  minLongitude: 32,
  maxLongitude: 45,
  minNameLength: 3,
  rejectPatterns: [
    {
      id: "numeric-only",
      description: "A name made only of digits is not a usable label.",
      pattern: "^[0-9]+$",
      sqlPattern: "^[0-9]+$",
    },
    {
      id: "hex-only",
      description: "A long hexadecimal identifier is not a source label.",
      pattern: "^[0-9a-f]{16,}$",
      sqlPattern: "^[0-9a-f]{16,}$",
    },
    {
      id: "coordinate-pair",
      description: "A bare latitude/longitude pair is not a source label.",
      pattern: "^-?[0-9]+(?:\\.[0-9]+)?\\s*,\\s*-?[0-9]+(?:\\.[0-9]+)?$",
      sqlPattern: "^-?[0-9]+(\\.[0-9]+)?[[:space:]]*,[[:space:]]*-?[0-9]+(\\.[0-9]+)?$",
    },
    {
      id: "plus-code",
      description: "A single plus code is not a human-facing place name.",
      pattern: "^[0-9a-z]{2}[0-9a-z2-9]{6,}$",
      sqlPattern: "^[0-9a-z]{2}[0-9a-z2-9]{6,}$",
    },
    {
      id: "multi-plus-code",
      description: "One or more whitespace-separated plus codes are not human-facing place names.",
      pattern: "^[0-9a-z]+(?:\\+[0-9a-z]+)+(?:\\s+[0-9a-z]+(?:\\+[0-9a-z]+)+)*$",
      sqlPattern: "^[0-9a-z]+(\\+[0-9a-z]+)+(?:[[:space:]]+[0-9a-z]+(\\+[0-9a-z]+)+)*$",
    },
  ],
  dedupe: {
    keys: ["normalizedName", "round(latitude,5)", "round(longitude,5)"],
    orderBy: '"searchCount" DESC, "selectionCount" DESC, "id"',
  },
};

/** Sanitization only rejects source rows; it never rewrites a name. */
export function isSanitizedPlaceName(name: string, rules: GazetteerRefineRules = DEFAULT_GAZETTEER_REFINE_RULES): boolean {
  const trimmed = name.trim();
  if (trimmed.length < rules.minNameLength) return false;
  return !rules.rejectPatterns.some((rule) => new RegExp(rule.pattern).test(trimmed));
}

export function isGazetteerSyncTable(value: string): value is GazetteerSyncTable {
  return (GAZETTEER_SYNC_TABLES as readonly string[]).includes(value);
}

export interface GazetteerSnapshotTableEntry {
  table: GazetteerSyncTable;
  file: string;
  columns: readonly string[];
  rows: number;
  bytes: number;
  sha256: string;
  query: string;
}

export interface GazetteerSnapshotManifest {
  schemaVersion: 1;
  backupId: string;
  createdAt: string;
  sourceLabel: string;
  sourceCounts: Record<GazetteerSyncTable, number>;
  tables: GazetteerSnapshotTableEntry[];
  refineRules: GazetteerRefineRules;
  exclusions: string[];
  notes: string[];
  noCredentials: true;
}

export type GazetteerSyncStatus = "dry_run" | "completed" | "failed";

export interface GazetteerSnapshotReport {
  schemaVersion: 1;
  backupId: string;
  status: GazetteerSyncStatus;
  execute: boolean;
  root: string;
  manifestPath: string | null;
  checksumPath: string | null;
  tables: Array<{
    table: GazetteerSyncTable;
    file: string;
    rows: number;
    bytes: number;
    sha256: string;
  }>;
  sourceCounts: Record<GazetteerSyncTable, number> | null;
  notes: string[];
}

export interface GazetteerSyncReport {
  schemaVersion: 1;
  backupId: string;
  status: GazetteerSyncStatus;
  execute: boolean;
  targetLabel: string;
  targetHost: string | null;
  targetDatabase: string | null;
  manifestPath: string;
  tables: GazetteerSyncTable[];
  expectedRows: Record<GazetteerSyncTable, number>;
  stagedRows: Record<GazetteerSyncTable, number> | null;
  beforeRows: Record<GazetteerSyncTable, number> | null;
  afterRows: Record<GazetteerSyncTable, number> | null;
  preservedTables: string[];
  notes: string[];
}

export const GAZETTEER_SYNC_EXCLUSIONS = [
  "ApiKey",
  "ApiKeyUsage",
  "ApiKeyAudit",
  "AdminUser",
  "AdminSession",
  "ProcessedDeliveryEvent",
  "LocationEnrichment",
  "LocationSearchHistory",
  "SavedPlace",
  "SearchHistory",
  "RouteSession",
  "RouteRevision",
  "RouteHistory",
  "ProviderHealth",
  "CacheStatistics",
  "ImportJob",
  "ImportAudit",
  "ScraperRun",
  "ScraperAudit",
  "TrafficSegment",
  "GazetteerReconciliationLink",
  "GazetteerReconciliationReview",
  "RecommendCache",
  "PlaceConfirmation",
] as const;

export const GAZETTEER_SYNC_NOTES = [
  "Only source-provided names and aliases are copied; no translations or inferred names are created.",
  "No credentials, .env files, absolute paths, Redis data, or generated tile cache are stored in the snapshot.",
  "The snapshot is portable CSV with a SHA-256 manifest and checksum sidecar.",
  "Sync uses staging tables and upserts inside one transaction; it never drops or cleans live tables.",
  "Operational and authentication tables are excluded and are never written by the sync.",
] as const;
