import type {
  GazetteerImportBatch,
  GazetteerImportBoundingBox,
  GazetteerImportDuplicate,
  GazetteerImportFailure,
  GazetteerImportProvenance,
  GazetteerImportProgress,
} from "../entities/gazetteer-import.entity";

export interface GazetteerRecordResumeBatch {
  batchNumber: number;
  lastSourceKey: string;
}

export interface GazetteerRecordResume {
  completedBatches: number;
  batchCheckpoints: GazetteerRecordResumeBatch[];
}

export interface GazetteerRecordReadOptions {
  filePath: string;
  importBatchId: string;
  provenance: GazetteerImportProvenance;
  batchSize: number;
  maxBatches: number;
  maxRecords: number;
  /** Optional inclusive coordinate filter; candidates outside it are never queued. */
  bbox?: GazetteerImportBoundingBox;
  /**
   * Opt-in named way/relation extraction. Node coordinates are indexed so way
   * geometry can be reconstructed; original geometries are never collapsed
   * into their representative points.
   */
  extractGeometry?: boolean;
  /** Index node coordinates but emit only way/relation candidates. */
  geometryOnly?: boolean;
  /** Bounded node coordinate index; defaults to a safe in-process cap. */
  maxGeometryNodes?: number;
  /** Replays the archived dataset and skips batches already recorded in a checkpoint. */
  resume?: GazetteerRecordResume;
  onBatch: (batch: GazetteerImportBatch) => Promise<void> | void;
}

export interface GazetteerRecordReadResult {
  progress: GazetteerImportProgress;
  failures: GazetteerImportFailure[];
  failuresTruncated: boolean;
  duplicates: GazetteerImportDuplicate[];
}

/** Bounded reader for one archived source dataset version. */
export interface IGazetteerRecordReader {
  read(options: GazetteerRecordReadOptions): Promise<GazetteerRecordReadResult>;
}
