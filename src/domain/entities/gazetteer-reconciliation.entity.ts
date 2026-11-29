export const GAZETTEER_RECONCILIATION_SCHEMA_VERSION = 1 as const;

export type GazetteerReconciliationDecision = "linked" | "review" | "separate";

/** A source-preserving input record. Missing fields stay missing; nothing is inferred. */
export interface GazetteerReconciliationRecord {
  recordId: string;
  source: string;
  sourceRecordId?: string;
  name: string;
  normalizedName: string;
  aliases: string[];
  latitude: number;
  longitude: number;
  locationType?: string;
  adminParentId?: string;
  verified?: boolean;
  confidence?: number;
}

export interface GazetteerMatchEvidence {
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

export interface GazetteerMatchResult {
  schemaVersion: typeof GAZETTEER_RECONCILIATION_SCHEMA_VERSION;
  matchId: string;
  decision: GazetteerReconciliationDecision;
  existingRecordId: string;
  incomingRecordId: string;
  evidence: GazetteerMatchEvidence;
  competingRecordIds: string[];
  reversal: {
    reversible: true;
    action: "unlink";
    matchId: string;
    note: string;
  };
}

export interface GazetteerInputFailure {
  section: "existingRecords" | "incomingRecords" | "root";
  index: number;
  reason: string;
}

export interface GazetteerReconciliationProgress {
  existingRecordsLoaded: number;
  incomingRecordsLoaded: number;
  recordsEvaluated: number;
  comparisonsEvaluated: number;
  linked: number;
  review: number;
  separate: number;
  conflicted: number;
  stoppedByLimit: boolean;
}

export interface GazetteerReconciliationApplied {
  batchId: string;
  sinkConfigured: true;
  baseline: {
    generatedAt: string;
    reportName: string;
    matchCount: number;
  };
  linksInserted: number;
  linksSkipped: number;
  reviewsInserted: number;
  reviewsSkipped: number;
  failed: number;
  reversed: false;
}

export interface GazetteerReconciliationReport {
  schemaVersion: typeof GAZETTEER_RECONCILIATION_SCHEMA_VERSION;
  status: "dry_run" | "applied";
  inputName: string;
  config: {
    maxRecords: number;
    maxComparisons: number;
    linkedThreshold: number;
    reviewThreshold: number;
    maxLinkDistanceMeters: number;
    maxReviewDistanceMeters: number;
    maxConflictingScoreGap: number;
  };
  progress: GazetteerReconciliationProgress;
  failures: GazetteerInputFailure[];
  results: GazetteerMatchResult[];
  resultsTruncated: boolean;
  reviewQueue: GazetteerMatchResult[];
  applied?: GazetteerReconciliationApplied;
  notes: string[];
  generatedAt: string;
}
