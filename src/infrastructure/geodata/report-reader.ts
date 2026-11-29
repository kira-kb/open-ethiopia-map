import fs from "fs/promises";

import type {
  GazetteerImportReportSummary,
  GazetteerReconciliationReviewItem,
  GazetteerReconciliationReviewSummary,
} from "../../domain/entities/gazetteer-report-view.entity";
import {
  GazetteerReportInvalidError,
  GazetteerReportNotFoundError,
  GazetteerReportUnavailableError,
  type GazetteerImportReportQuery,
  type GazetteerReconciliationReviewQuery,
  type IGazetteerReportReader,
} from "../../domain/interfaces/gazetteer-report-reader.interface";
import { assertWithinRoot, safeFilename, safeSegment } from "./path-utils";
import {
  gazetteerImportReportPath,
  gazetteerReconciliationReportPath,
} from "./report";

const MAX_REPORT_BYTES = 4 * 1024 * 1024;
const MAX_COMPETING_IDS = 10;
const MAX_REASONS = 10;
const MAX_COUNT = 1_000_000;

type JsonObject = Record<string, unknown>;

const IMPORT_SCOPE =
  "Bounded dry-run evidence only; not a database import, nationwide coverage claim, or verified restore.";
const REVIEW_SCOPE =
  "Bounded dry-run review evidence only; not a live reconciliation, nationwide coverage claim, or verified restore.";
const REVIEW_NOTE = "Dry-run only: no link, alias, merge, or deletion was applied.";

/**
 * Reads existing import-log artifacts through the same logical path helpers as
 * the writers. It never accepts a path, never returns a path, and exposes only
 * fixed projections. Invalid artifacts fail closed with path-free errors.
 */
export class FileGazetteerReportReader implements IGazetteerReportReader {
  constructor(private readonly root: string) {}

  async readImportSummary(query: GazetteerImportReportQuery): Promise<GazetteerImportReportSummary> {
    const datasetId = safeSegment(query.datasetId, "datasetId");
    const version = safeSegment(query.version, "version");
    const report = await this.readReport(gazetteerImportReportPath(this.root, datasetId, version));

    if (report.status !== "dry_run") throw new GazetteerReportInvalidError();
    if (boundedString(report.datasetId) !== datasetId || boundedString(report.version) !== version) {
      throw new GazetteerReportInvalidError();
    }

    const progress = asObject(report.progress) ?? {};
    const config = asObject(report.config) ?? {};
    const batches = Array.isArray(report.batches) ? report.batches : [];
    const failures = Array.isArray(report.failures) ? report.failures : [];
    const duplicates = Array.isArray(report.duplicates) ? report.duplicates : [];
    const maxConcurrency = config.maxConcurrency;

    return {
      schemaVersion: boundedInt(report.schemaVersion, 100),
      status: "dry_run",
      datasetId,
      version,
      importBatchId: boundedString(report.importBatchId, 128),
      archiveVerified: report.archiveVerified === true,
      generatedAt: boundedString(report.generatedAt, 64),
      config: {
        batchSize: boundedInt(config.batchSize),
        maxBatches: boundedInt(config.maxBatches),
        maxRecords: boundedInt(config.maxRecords),
        ...(typeof maxConcurrency === "number" && Number.isFinite(maxConcurrency)
          ? { maxConcurrency: boundedInt(maxConcurrency) }
          : {}),
      },
      progress: {
        blocksScanned: boundedInt(progress.blocksScanned),
        blocksDecompressed: boundedInt(progress.blocksDecompressed),
        primitiveGroupsScanned: boundedInt(progress.primitiveGroupsScanned),
        nodesScanned: boundedInt(progress.nodesScanned),
        nodesWithNames: boundedInt(progress.nodesWithNames),
        candidatesQueued: boundedInt(progress.candidatesQueued),
        duplicatesSuppressed: boundedInt(progress.duplicatesSuppressed),
        failureCount: boundedInt(progress.failureCount),
        lastBlockNumber: boundedInt(progress.lastBlockNumber),
        stoppedByLimit: progress.stoppedByLimit === true,
      },
      batchCount: batches.length,
      failureCount: failures.length,
      duplicateCount: duplicates.length,
      truncated: report.failuresTruncated === true || progress.stoppedByLimit === true,
      scope: IMPORT_SCOPE,
    };
  }

  async readReconciliationReview(
    query: GazetteerReconciliationReviewQuery,
  ): Promise<GazetteerReconciliationReviewSummary> {
    const inputName = safeFilename(query.inputName);
    const report = await this.readReport(gazetteerReconciliationReportPath(this.root, inputName));

    if (report.status !== "dry_run") throw new GazetteerReportInvalidError();
    if (boundedString(report.inputName) !== inputName) throw new GazetteerReportInvalidError();

    const config = asObject(report.config) ?? {};
    const progress = asObject(report.progress) ?? {};
    const failures = Array.isArray(report.failures) ? report.failures : [];
    const results = Array.isArray(report.results) ? report.results : [];
    const reviewQueue = Array.isArray(report.reviewQueue) ? report.reviewQueue : [];
    const source = query.decision === "review" ? reviewQueue : results;
    const matching = query.decision
      ? source.filter((item) => asObject(item)?.decision === query.decision)
      : source;
    const items = matching
      .slice(query.offset, query.offset + query.limit)
      .map(projectReviewItem)
      .filter((item): item is GazetteerReconciliationReviewItem => item !== null);

    return {
      schemaVersion: boundedInt(report.schemaVersion, 100),
      status: "dry_run",
      inputName,
      generatedAt: boundedString(report.generatedAt, 64),
      config: {
        maxRecords: boundedInt(config.maxRecords),
        maxComparisons: boundedInt(config.maxComparisons),
        linkedThreshold: boundedNumber(config.linkedThreshold),
        reviewThreshold: boundedNumber(config.reviewThreshold),
        maxLinkDistanceMeters: boundedInt(config.maxLinkDistanceMeters),
        maxReviewDistanceMeters: boundedInt(config.maxReviewDistanceMeters),
        maxConflictingScoreGap: boundedNumber(config.maxConflictingScoreGap),
      },
      progress: {
        existingRecordsLoaded: boundedInt(progress.existingRecordsLoaded),
        incomingRecordsLoaded: boundedInt(progress.incomingRecordsLoaded),
        recordsEvaluated: boundedInt(progress.recordsEvaluated),
        comparisonsEvaluated: boundedInt(progress.comparisonsEvaluated),
        linked: boundedInt(progress.linked),
        review: boundedInt(progress.review),
        separate: boundedInt(progress.separate),
        conflicted: boundedInt(progress.conflicted),
        stoppedByLimit: progress.stoppedByLimit === true,
      },
      failureCount: failures.length,
      resultsTruncated: report.resultsTruncated === true,
      pagination: {
        total: matching.length,
        limit: query.limit,
        offset: query.offset,
      },
      items,
      note: REVIEW_NOTE,
      scope: REVIEW_SCOPE,
    };
  }

  private async readReport(target: string): Promise<JsonObject> {
    assertWithinRoot(this.root, target);

    let stats: Awaited<ReturnType<typeof fs.stat>>;
    try {
      stats = await fs.stat(target);
    } catch (err) {
      if (isMissingFileError(err)) throw new GazetteerReportNotFoundError();
      throw new GazetteerReportUnavailableError();
    }

    if (!stats.isFile() || stats.size > MAX_REPORT_BYTES) {
      throw new GazetteerReportUnavailableError();
    }

    let text: string;
    try {
      text = await fs.readFile(target, "utf8");
    } catch {
      throw new GazetteerReportUnavailableError();
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      throw new GazetteerReportInvalidError();
    }

    const report = asObject(parsed);
    if (!report) throw new GazetteerReportInvalidError();
    return report;
  }
}

function isMissingFileError(err: unknown): boolean {
  return Boolean(
    err &&
      typeof err === "object" &&
      "code" in err &&
      (err.code === "ENOENT" || err.code === "ENOTDIR"),
  );
}

function asObject(value: unknown): JsonObject | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonObject)
    : null;
}

function boundedString(value: unknown, maxLength = 256): string {
  if (typeof value !== "string") return "";
  return value.slice(0, maxLength);
}

function boundedInt(value: unknown, max = MAX_COUNT): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(max, Math.trunc(value)));
}

function boundedNumber(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function projectReviewItem(value: unknown): GazetteerReconciliationReviewItem | null {
  const item = asObject(value);
  if (!item) return null;

  const decision = item.decision;
  if (decision !== "linked" && decision !== "review" && decision !== "separate") return null;

  const evidence = asObject(item.evidence) ?? {};
  const reasons = Array.isArray(evidence.reasons)
    ? evidence.reasons.filter((reason): reason is string => typeof reason === "string").slice(0, MAX_REASONS).map((reason) => reason.slice(0, 256))
    : [];
  const competingRecordIds = Array.isArray(item.competingRecordIds)
    ? item.competingRecordIds
        .filter((id): id is string => typeof id === "string")
        .slice(0, MAX_COMPETING_IDS)
        .map((id) => id.slice(0, 128))
    : [];
  const distance = evidence.distanceMeters;

  return {
    matchId: boundedString(item.matchId, 128),
    decision,
    existingRecordId: boundedString(item.existingRecordId, 128),
    incomingRecordId: boundedString(item.incomingRecordId, 128),
    evidence: {
      sourceIdMatch: evidence.sourceIdMatch === true,
      distanceMeters:
        typeof distance === "number" && Number.isFinite(distance)
          ? Math.max(0, Math.min(MAX_COUNT, Math.trunc(distance)))
          : null,
      distanceScore: boundedNumber(evidence.distanceScore),
      nameScore: boundedNumber(evidence.nameScore),
      aliasScore: boundedNumber(evidence.aliasScore),
      typeMatch: typeof evidence.typeMatch === "boolean" ? evidence.typeMatch : null,
      adminParentMatch:
        typeof evidence.adminParentMatch === "boolean" ? evidence.adminParentMatch : null,
      score: boundedNumber(evidence.score),
      reasons,
    },
    competingRecordIds,
  };
}
