import type { Logger } from "../../domain/interfaces";
import { config } from "../config";
import { GeoArchive, type GeoArchiveOptions } from "./geo-archive";

export { GeoArchive, type GeoArchiveOptions } from "./geo-archive";
export { GeoStorageMonitor, type GeoStorageMonitorOptions } from "./storage-monitor";
export { downloadToFile, type GeoDownloadOptions, type GeoDownloadResult } from "./downloader";
export {
  validateArchivedFile,
  GeoValidationError,
  type GeoFileValidationOptions,
  type GeoFileValidationResult,
} from "./validate";
export { sha256File, normalizeEtag, extractProvidedSha256 } from "./checksum";
export {
  datasetDirectory,
  manifestPath,
  readAllManifests,
  readManifest,
  writeManifest,
} from "./manifest";
export { safeFilename, safeSegment, assertWithinRoot } from "./path-utils";
export {
  GeofabrikEthiopiaAdapter,
  GEOFABRIK_ETHIOPIA_DATASET_ID,
  GEOFABRIK_ETHIOPIA_SOURCE_URL,
  type GeofabrikEthiopiaAdapterOptions,
} from "./adapters/geofabrik-ethiopia.adapter";
export { downloadReportPath, writeDownloadReport } from "./report";
export {
  coverageReportPath,
  writeCoverageReport,
} from "./report";
export {
  PbfCoverageScanner,
  ADDIS_ABABA_BBOX,
} from "./coverage/pbf-coverage-scanner";
export {
  decodeProto,
  readVarint,
  bytesFields,
  varintFields,
  packedVarints,
  zigzag,
  type ProtoField,
  type ProtoWireType,
} from "./coverage/protobuf";
export {
  LocalSecondaryCopier,
  type LocalSecondaryCopierOptions,
} from "./secondary/local-secondary-copier";
export {
  secondaryCopyReportPath,
  writeSecondaryCopyReport,
} from "./report";
export {
  gazetteerImportCheckpointPath,
  gazetteerImportReportPath,
  readGazetteerImportCheckpoint,
  writeGazetteerImportCheckpoint,
  writeGazetteerImportReport,
} from "./report";
export {
  gazetteerReconciliationReportPath,
  readGazetteerReconciliationReport,
  writeGazetteerReconciliationReport,
} from "./report";
export { PbfGazetteerReader } from "./import/pbf-gazetteer-reader";
export {
  loadGazetteerReconciliationInput,
  type GazetteerReconciliationFile,
} from "./reconciliation/json-record-source";

/** Builds the archive from the single configured storage root. */
export function createGeoArchive(logger?: Logger, overrides: Partial<GeoArchiveOptions> = {}): GeoArchive {
  return new GeoArchive({
    root: config.geoArchive.root,
    maxDatasetBytes: config.geoArchive.maxDatasetBytes,
    maxRootBytes: config.geoArchive.maxRootBytes,
    alertUsagePercent: config.geoArchive.alertUsagePercent,
    rejectUsagePercent: config.geoArchive.rejectUsagePercent,
    downloadTimeoutMs: config.geoArchive.downloadTimeoutMs,
    maxDownloadAttempts: config.geoArchive.maxDownloadAttempts,
    retryDelayMs: config.geoArchive.retryDelayMs,
    logger,
    ...overrides,
  });
}
