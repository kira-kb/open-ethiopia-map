/**
 * Bounded, path-free projections of dry-run gazetteer report artifacts.
 * These views are operator evidence only; they never include source paths,
 * report paths, mutation links, or apply instructions.
 */

export type GazetteerImportReportStatusView = "dry_run";

export interface GazetteerImportReportSummary {
  schemaVersion: number;
  status: GazetteerImportReportStatusView;
  datasetId: string;
  version: string;
  importBatchId: string;
  archiveVerified: boolean;
  generatedAt: string;
  config: {
    batchSize: number;
    maxBatches: number;
    maxRecords: number;
    maxConcurrency?: number;
  };
  progress: {
    blocksScanned: number;
    blocksDecompressed: number;
    primitiveGroupsScanned: number;
    nodesScanned: number;
    nodesWithNames: number;
    candidatesQueued: number;
    duplicatesSuppressed: number;
    failureCount: number;
    lastBlockNumber: number;
    stoppedByLimit: boolean;
  };
  batchCount: number;
  failureCount: number;
  duplicateCount: number;
  truncated: boolean;
  scope: string;
}

export interface GazetteerReconciliationReviewEvidenceView {
  sourceIdMatch: boolean;
  distanceMeters: number | null;
  distanceScore: number;
  nameScore: number;
  aliasScore: number;
  typeMatch: boolean | null;
  adminParentMatch: boolean | null;
  score: number;
  reasons: string[];
}

export interface GazetteerReconciliationReviewItem {
  matchId: string;
  decision: "linked" | "review" | "separate";
  existingRecordId: string;
  incomingRecordId: string;
  evidence: GazetteerReconciliationReviewEvidenceView;
  competingRecordIds: string[];
}

export interface GazetteerReconciliationReviewSummary {
  schemaVersion: number;
  status: "dry_run";
  inputName: string;
  generatedAt: string;
  config: {
    maxRecords: number;
    maxComparisons: number;
    linkedThreshold: number;
    reviewThreshold: number;
    maxLinkDistanceMeters: number;
    maxReviewDistanceMeters: number;
    maxConflictingScoreGap: number;
  };
  progress: {
    existingRecordsLoaded: number;
    incomingRecordsLoaded: number;
    recordsEvaluated: number;
    comparisonsEvaluated: number;
    linked: number;
    review: number;
    separate: number;
    conflicted: number;
    stoppedByLimit: boolean;
  };
  failureCount: number;
  resultsTruncated: boolean;
  pagination: {
    total: number;
    limit: number;
    offset: number;
  };
  items: GazetteerReconciliationReviewItem[];
  note: string;
  scope: string;
}
