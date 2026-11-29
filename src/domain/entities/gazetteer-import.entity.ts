export const GAZETTEER_IMPORT_SCHEMA_VERSION = 1 as const;
export const GAZETTEER_IMPORT_CHECKPOINT_SCHEMA_VERSION = 1 as const;

export type GazetteerImportNameType =
  | "primary"
  | "alternate"
  | "historical"
  | "transliteration";

export interface GazetteerImportName {
  value: string;
  normalizedValue: string;
  language?: string;
  nameType: GazetteerImportNameType;
}

export type GazetteerProviderSource =
  | "OPEN_STREET_MAP"
  | "OVERTURE"
  | "WIKIDATA"
  | "ETHIOPIAN_OFFICIAL_DATA";

export const GAZETTEER_PROVIDER_SOURCES: readonly GazetteerProviderSource[] = [
  "OPEN_STREET_MAP",
  "OVERTURE",
  "WIKIDATA",
  "ETHIOPIAN_OFFICIAL_DATA",
];

export function normalizeGazetteerProviderSource(
  value?: string | null,
): GazetteerProviderSource {
  if (value === undefined || value === null || value === "") return "OPEN_STREET_MAP";
  if (GAZETTEER_PROVIDER_SOURCES.includes(value as GazetteerProviderSource)) {
    return value as GazetteerProviderSource;
  }
  throw new Error(`Unsupported gazetteer provider source: ${value}`);
}

export type GazetteerImportGeometryType =
  | "Point"
  | "LineString"
  | "Polygon"
  | "MultiPolygon"
  | "GeometryCollection";

export const GAZETTEER_IMPORT_GEOMETRY_TYPES: readonly GazetteerImportGeometryType[] = [
  "Point",
  "LineString",
  "Polygon",
  "MultiPolygon",
  "GeometryCollection",
];

export interface GazetteerImportGeometry {
  type: GazetteerImportGeometryType;
  /** RFC 7946-style coordinate arrays or GeometryCollection members. */
  coordinates?: unknown;
  geometries?: GazetteerImportGeometry[];
}

export type GazetteerRepresentativePointDerivation =
  | "source_point"
  | "label_node"
  | "polygon_centroid"
  | "line_midpoint"
  | "manual";

export interface GazetteerImportRepresentativePoint {
  latitude: number;
  longitude: number;
  derivation: GazetteerRepresentativePointDerivation;
}

export function normalizeGazetteerGeometry(
  geometry: GazetteerImportGeometry | undefined,
  latitude: number,
  longitude: number,
): GazetteerImportGeometry {
  if (!geometry) {
    return { type: "Point", coordinates: [longitude, latitude] };
  }
  if (!GAZETTEER_IMPORT_GEOMETRY_TYPES.includes(geometry.type)) {
    throw new Error(`Unsupported gazetteer geometry type: ${String(geometry.type)}`);
  }
  if (geometry.type !== "GeometryCollection" && geometry.coordinates === undefined) {
    throw new Error(`Gazetteer ${geometry.type} geometry is missing coordinates`);
  }
  if (geometry.type === "GeometryCollection" && !Array.isArray(geometry.geometries)) {
    throw new Error("Gazetteer GeometryCollection geometry is missing member geometries");
  }
  return geometry;
}

export interface GazetteerImportProvenance {
  datasetId: string;
  version: string;
  source: string;
  sourceUrl: string;
  license: string;
  licenseUrl?: string;
  attribution?: string;
  checksum: string;
}

/**
 * Optional inclusive coordinate filter. Coordinates are expressed as
 * latitude/longitude degrees; no administrative-boundary claim is implied.
 */
export interface GazetteerImportBoundingBox {
  minLatitude: number;
  minLongitude: number;
  maxLatitude: number;
  maxLongitude: number;
}

export function normalizeGazetteerBoundingBox(
  value?: GazetteerImportBoundingBox | null,
): GazetteerImportBoundingBox | undefined {
  if (value === undefined || value === null) return undefined;
  const { minLatitude, minLongitude, maxLatitude, maxLongitude } = value;
  if (
    !Number.isFinite(minLatitude) ||
    !Number.isFinite(minLongitude) ||
    !Number.isFinite(maxLatitude) ||
    !Number.isFinite(maxLongitude)
  ) {
    throw new Error("Invalid gazetteer bounding box: all coordinates must be finite numbers");
  }
  if (
    minLatitude < -90 ||
    maxLatitude > 90 ||
    minLongitude < -180 ||
    maxLongitude > 180 ||
    minLatitude > maxLatitude ||
    minLongitude > maxLongitude
  ) {
    throw new Error(
      "Invalid gazetteer bounding box: expected minLatitude,minLongitude,maxLatitude,maxLongitude within -90/-180 to 90/180",
    );
  }
  return { minLatitude, minLongitude, maxLatitude, maxLongitude };
}

export function gazetteerBoundingBoxKey(
  bbox?: GazetteerImportBoundingBox | null,
): string {
  if (!bbox) return "";
  return [bbox.minLatitude, bbox.minLongitude, bbox.maxLatitude, bbox.maxLongitude].join(",");
}

export interface GazetteerImportCandidate {
  schemaVersion: typeof GAZETTEER_IMPORT_SCHEMA_VERSION;
  importBatchId: string;
  /** Stable across replays of the same archived dataset version. */
  sourceKey: string;
  /** Normalized name + rounded coordinate; used to suppress probable duplicates. */
  duplicateKey: string;
  /** Canonical source identity. Absent values are treated as legacy OSM candidates. */
  provider?: GazetteerProviderSource;
  objectType: "node" | "way" | "relation";
  objectId: string;
  name: string;
  normalizedName: string;
  names: GazetteerImportName[];
  latitude: number;
  longitude: number;
  /** Original geometry. Representative coordinates are stored separately. */
  geometry?: GazetteerImportGeometry;
  representativePoint?: GazetteerImportRepresentativePoint;
  category?: string;
  locationType?: string;
  tags: Record<string, string>;
  provenance: GazetteerImportProvenance;
}

export interface GazetteerImportFailure {
  blockNumber: number;
  objectType?: string;
  objectId?: string;
  reason: string;
}

export interface GazetteerImportDuplicate {
  blockNumber: number;
  candidateSourceKey: string;
  existingSourceKey: string;
  duplicateKey: string;
}

export interface GazetteerImportProgress {
  blocksScanned: number;
  blocksDecompressed: number;
  primitiveGroupsScanned: number;
  nodesScanned: number;
  nodesWithNames: number;
  /** Candidates emitted during this execution segment only. */
  candidatesQueued: number;
  duplicatesSuppressed: number;
  failureCount: number;
  lastBlockNumber: number;
  lastSourceKey: string;
  stoppedByLimit: boolean;
  /** Optional v1 field: named nodes excluded by an inclusive coordinate bbox. */
  namedNodesOutsideBbox?: number;
  /** Optional v1 fields: present when a resume checkpoint was replayed. */
  resumedBatchesSkipped?: number;
  resumedCandidatesSkipped?: number;
  resumedDuplicatesSkipped?: number;
  resumedFailuresSkipped?: number;
  /** Optional v1 fields: present when geometry extraction is explicitly enabled. */
  waysScanned?: number;
  waysWithNames?: number;
  relationsScanned?: number;
  relationsWithNames?: number;
  geometryNodesStored?: number;
  geometryNodesDropped?: number;
  geometryWaysStored?: number;
  objectsWithIncompleteGeometry?: number;
  geometryCandidatesQueued?: number;
}

/**
 * Opt-in geometry extraction settings. They are part of the checkpoint and
 * import-batch identity so a geometry run can never silently resume into a
 * node-only plan (or vice versa).
 */
export interface GazetteerImportGeometryConfig {
  extractGeometry: boolean;
  geometryOnly: boolean;
  maxGeometryNodes: number;
}

export interface GazetteerImportBatch {
  batchNumber: number;
  importBatchId: string;
  createdAt: string;
  candidates: GazetteerImportCandidate[];
}

export interface GazetteerImportBatchSummary {
  batchNumber: number;
  candidateCount: number;
  firstSourceKey: string;
  lastSourceKey: string;
}

export interface GazetteerImportAppliedCounts {
  sinkConfigured: boolean;
  inserted: number;
  skipped: number;
  failed: number;
}

export interface GazetteerImportBatchCheckpoint {
  batchNumber: number;
  candidateCount: number;
  firstSourceKey: string;
  lastSourceKey: string;
}

/**
 * File-based resume evidence. It never contains source paths or live database
 * state; replay is deterministic for one archived dataset version and config.
 */
export interface GazetteerImportCheckpoint {
  schemaVersion: typeof GAZETTEER_IMPORT_CHECKPOINT_SCHEMA_VERSION;
  kind: "gazetteer-import-checkpoint";
  datasetId: string;
  version: string;
  datasetChecksum: string;
  importBatchId: string;
  dryRun: boolean;
  config: {
    batchSize: number;
    maxBatches: number;
    maxRecords: number;
    maxConcurrency: number;
    /** Optional v1 field: inclusive coordinate filter used for this bounded run. */
    bbox?: GazetteerImportBoundingBox;
    /** Optional v1 fields: geometry extraction settings for this bounded run. */
    extractGeometry?: boolean;
    geometryOnly?: boolean;
    maxGeometryNodes?: number;
  };
  completedBatches: GazetteerImportBatchCheckpoint[];
  candidatesCompleted: number;
  applied: GazetteerImportAppliedCounts;
  updatedAt: string;
}

export interface GazetteerImportResumeInfo {
  resumed: boolean;
  checkpointValidated: boolean;
  completedBatchesBeforeResume: number;
  candidatesCompletedBeforeResume: number;
  skippedBatches: number;
  skippedCandidates: number;
  skippedDuplicates: number;
  skippedFailures: number;
  noNewCandidates: boolean;
}

export interface GazetteerImportReport {
  schemaVersion: typeof GAZETTEER_IMPORT_SCHEMA_VERSION;
  status: "dry_run" | "applied";
  datasetId: string;
  version: string;
  importBatchId: string;
  datasetChecksum: string;
  source: string;
  sourceUrl: string;
  license: string;
  attribution?: string;
  archiveVerified: boolean;
  config: {
    batchSize: number;
    maxBatches: number;
    maxRecords: number;
    /** Optional so schema-version 1 reports remain readable. */
    maxConcurrency?: number;
    /** Optional so schema-version 1 reports remain readable. */
    bbox?: GazetteerImportBoundingBox;
    /** Optional so schema-version 1 reports remain readable. */
    extractGeometry?: boolean;
    /** Optional so schema-version 1 reports remain readable. */
    geometryOnly?: boolean;
    /** Optional so schema-version 1 reports remain readable. */
    maxGeometryNodes?: number;
  };
  progress: GazetteerImportProgress;
  batches: GazetteerImportBatchSummary[];
  failures: GazetteerImportFailure[];
  duplicates: GazetteerImportDuplicate[];
  failuresTruncated: boolean;
  applied: GazetteerImportAppliedCounts;
  /** Optional v1 field: present only when resume was explicitly enabled. */
  resume?: GazetteerImportResumeInfo;
  notes: string[];
  generatedAt: string;
}
