import type { GazetteerMatchResult } from "../entities/gazetteer-reconciliation.entity";

export interface GazetteerReconciliationSinkInput {
  batchId: string;
  inputName: string;
  results: readonly GazetteerMatchResult[];
}

export interface GazetteerReconciliationSinkResult {
  linksInserted: number;
  linksSkipped: number;
  reviewsInserted: number;
  reviewsSkipped: number;
  failed: number;
}

/**
 * Applied persistence boundary for reviewed reconciliation outcomes. Only
 * linked outcomes and review entries are written. Separate outcomes, source
 * records, aliases, and hierarchies are never modified.
 */
export interface IGazetteerReconciliationSink {
  apply(input: GazetteerReconciliationSinkInput): Promise<GazetteerReconciliationSinkResult>;
}
