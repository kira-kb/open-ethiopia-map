export { PackManRoute, type RouteStep, type RouteWaypoint, type RouteGeometry } from "./route.entity";
export { Place, PlaceSource, LOCATION_TYPE_EXTRA_FIELDS, type PlaceAddress, type PlaceConstructor } from "./place.entity";
export { PackManAddress } from "./address.entity";

// New Location Intelligence Platform entities
export { Location, LocationType, type LocationConstructor } from "./location.entity";
export { LocationProviderRecord, type LocationProviderRecordConstructor } from "./location-provider-record.entity";
export {
  LocationAlias,
  SUPPORTED_LOCATION_LANGUAGES,
  isSupportedLocationLanguage,
  normalizeLocationAlias,
  type LocationAliasConstructor,
  type LocationNameType,
  type SupportedLocationLanguage,
} from "./location-alias.entity";
export {
  HIERARCHY_EVIDENCE_META,
  LocationHierarchy,
  type HierarchyEvidenceMeta,
  type HierarchyEvidenceStatus,
  type LocationHierarchyConstructor,
  type VerifiedAdminLevel,
} from "./location-hierarchy.entity";
export {
  LocationGeometry,
  type LocationCoordinates,
  type LocationGeometryConstructor,
} from "./location-geometry.entity";
export { LocationAccess, type LocationAccessConstructor } from "./location-access.entity";
export { LocationRecommendation, type LocationRecommendationConstructor } from "./location-recommendation.entity";
export { LocationEnrichment, type EnrichmentExtraDetails, type LocationEnrichmentConstructor } from "./location-enrichment.entity";
export { LocationConfidence, ConfidenceLevel, type LocationConfidenceConstructor } from "./location-confidence.entity";
export { ILocationEnrichmentRepository, ILocationConfidenceRepository } from "./location-enrichment-repository.interface";
export { SearchResult, type SearchSource } from "./search-result.entity";
export { LocationIdentity, type LocationIdentityInput } from "./location-identity.entity";
export {
  GAZETTEER_IMPORT_CHECKPOINT_SCHEMA_VERSION,
  GAZETTEER_IMPORT_GEOMETRY_TYPES,
  GAZETTEER_IMPORT_SCHEMA_VERSION,
  GAZETTEER_PROVIDER_SOURCES,
  gazetteerBoundingBoxKey,
  normalizeGazetteerBoundingBox,
  normalizeGazetteerGeometry,
  normalizeGazetteerProviderSource,
  type GazetteerImportAppliedCounts,
  type GazetteerImportBoundingBox,
  type GazetteerImportBatch,
  type GazetteerImportBatchCheckpoint,
  type GazetteerImportBatchSummary,
  type GazetteerImportCandidate,
  type GazetteerImportCheckpoint,
  type GazetteerImportDuplicate,
  type GazetteerImportFailure,
  type GazetteerImportGeometry,
  type GazetteerImportGeometryConfig,
  type GazetteerImportGeometryType,
  type GazetteerImportName,
  type GazetteerImportNameType,
  type GazetteerImportProgress,
  type GazetteerImportProvenance,
  type GazetteerImportReport,
  type GazetteerImportResumeInfo,
  type GazetteerProviderSource,
  type GazetteerRepresentativePointDerivation,
  type GazetteerImportRepresentativePoint,
} from "./gazetteer-import.entity";
export {
  GAZETTEER_RECONCILIATION_SCHEMA_VERSION,
  type GazetteerReconciliationApplied,
  type GazetteerInputFailure,
  type GazetteerMatchEvidence,
  type GazetteerMatchResult,
  type GazetteerReconciliationDecision,
  type GazetteerReconciliationProgress,
  type GazetteerReconciliationRecord,
  type GazetteerReconciliationReport,
} from "./gazetteer-reconciliation.entity";
export type {
  GazetteerImportReportStatusView,
  GazetteerImportReportSummary,
  GazetteerReconciliationReviewEvidenceView,
  GazetteerReconciliationReviewItem,
  GazetteerReconciliationReviewSummary,
} from "./gazetteer-report-view.entity";
export { RouteSession, RouteRevision, ReplanReason } from "./route-session.entity";
export type { RouteInstruction, RouteSessionStatus } from "./route-session.entity";
export type {
  GeoArchiveFormat,
  GeoDatasetDescriptor,
  GeoDatasetManifest,
  GeoDatasetStatus,
  GeoImportStatus,
  GeoSecondaryCopyStatus,
  GeoVerificationResult,
  GeoArchiveInventoryItem,
  GeoDatasetDownloadReport,
  GeoDownloadAdapterResult,
  GeoStorageReport,
} from "./geo-dataset.entity";
export type {
  GeoBoundingBox,
  GeoCoverageReport,
  GeoCoverageScanResult,
  GeoCoverageScanStats,
} from "./geo-coverage.entity";
export type {
  GeoSecondaryArtifactCopy,
  GeoSecondaryArtifactStatus,
  GeoSecondaryCopyReport,
  GeoSecondaryReplicationStatus,
} from "./geo-secondary-copy.entity";
export type {
  PostgresBackupFormat,
  PostgresBackupMetadata,
  PostgresBackupReport,
  PostgresBackupStatus,
} from "./postgres-backup.entity";
export type {
  PostgresRestoreReport,
  PostgresRestoreStatus,
  PostgresRestoreVerification,
} from "./postgres-restore.entity";
