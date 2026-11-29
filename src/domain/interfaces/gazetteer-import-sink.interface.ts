import type { GazetteerImportBatch, GazetteerImportProvenance } from "../entities/gazetteer-import.entity";

export interface GazetteerImportSinkBatchInput {
  batch: GazetteerImportBatch;
  provenance: GazetteerImportProvenance;
}

export interface GazetteerImportSinkResult {
  inserted: number;
  skipped: number;
  failed: number;
}

/**
 * Applied persistence boundary. The CLI supplies an implementation only when
 * an explicit apply confirmation is present; dry-run still calls no sink.
 */
export interface IGazetteerImportSink {
  applyBatch(input: GazetteerImportSinkBatchInput): Promise<GazetteerImportSinkResult>;
}
