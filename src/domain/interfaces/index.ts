export { IRouteProvider, type RouteRequest, type RouteResult } from "./route-provider.interface";
export { IGeocodeProvider, type AutocompleteRequest, type ReverseGeocodeRequest } from "./geocode-provider.interface";
export { IPlaceRepository, type SearchOptions, type NearbyOptions, type SavedPlaceRecord } from "./place-repository.interface";
export { ICache, type CacheOptions } from "./cache.interface";
export { IEventBus, type EventHandler } from "./event-bus.interface";
export { Logger } from "./logger.interface";
export type { HierarchyLookupOptions, IHierarchyReader } from "./hierarchy-reader.interface";
export type { PaginationOptions } from "./pagination.interface";
export type {
  GazetteerImportReportQuery,
  GazetteerReconciliationReviewQuery,
  IGazetteerReportReader,
} from "./gazetteer-report-reader.interface";
export {
  GazetteerReportNotFoundError,
  GazetteerReportUnavailableError,
  GazetteerReportInvalidError,
} from "./gazetteer-report-reader.interface";
export { IMetricsRegistry } from "./metrics.interface";
export { IRecommendationCache, type CachedRecommendation } from "./recommendation-cache.interface";
export { IRecommendationEngine, type RecommendationResult } from "./recommendation-engine.interface";
export { ISearchSource, type SearchSourceQuery } from "./search-source.interface";
export type {
  GazetteerLocationRecord,
  IGazetteerLocationReader,
} from "./gazetteer-location-reader.interface";
export { IRouteSessionRepository, type SaveRouteSessionData, type SaveRouteRevisionData } from "./route-session-repository.interface";
export {
  ITelemetryAggregator,
  type TelemetryAggregationInput,
  type TelemetryAggregate,
} from "./telemetry.interface";
export type { IGeoArchive } from "./geo-archive.interface";
export type { IGeoDownloadAdapter } from "./geo-download-adapter.interface";
export type { IGeoCoverageScanner } from "./geo-coverage-scanner.interface";
export type {
  GazetteerRecordReadOptions,
  GazetteerRecordReadResult,
  GazetteerRecordResume,
  GazetteerRecordResumeBatch,
  IGazetteerRecordReader,
} from "./gazetteer-record-reader.interface";
export type {
  GazetteerImportSinkBatchInput,
  GazetteerImportSinkResult,
  IGazetteerImportSink,
} from "./gazetteer-import-sink.interface";
export type {
  GazetteerReconciliationSinkInput,
  GazetteerReconciliationSinkResult,
  IGazetteerReconciliationSink,
} from "./gazetteer-reconciliation-sink.interface";
export type {
  GeoSecondaryArtifactInput,
  GeoSecondaryCopyInput,
  IGeoSecondaryCopier,
} from "./geo-secondary-copier.interface";
export type {
  CommandRunResult,
  CommandRunSpec,
  ICommandRunner,
  PostgresConnectionSettings,
} from "./postgres-backup.interface";
