import path from "path";
import { createHash } from "crypto";

import {
  GAZETTEER_RECONCILIATION_SCHEMA_VERSION,
  type GazetteerInputFailure,
  type GazetteerReconciliationApplied,
  type GazetteerReconciliationRecord,
  type GazetteerReconciliationReport,
} from "../../../domain/entities/gazetteer-reconciliation.entity";
import type {
  GazetteerReconciliationSinkResult,
  IGazetteerReconciliationSink,
} from "../../../domain/interfaces/gazetteer-reconciliation-sink.interface";
import {
  GazetteerReconciliationService,
  type GazetteerReconciliationConfig,
} from "../../../domain/services/reconciliation/gazetteer-reconciliation.service";
import {
  gazetteerReconciliationReportPath,
  writeGazetteerReconciliationReport,
} from "../../../infrastructure/geodata/report";

export interface ReconcileGazetteerOptions {
  root: string;
  inputName: string;
  existingRecords: readonly GazetteerReconciliationRecord[];
  incomingRecords: readonly GazetteerReconciliationRecord[];
  failures?: GazetteerInputFailure[];
  inputTruncated?: boolean;
  maxRecords?: number;
  maxComparisons?: number;
  maxResults?: number;
  linkedThreshold?: number;
  reviewThreshold?: number;
  maxLinkDistanceMeters?: number;
  maxReviewDistanceMeters?: number;
  maxConflictingScoreGap?: number;
  now?: () => Date;
  apply?: boolean;
  sink?: IGazetteerReconciliationSink;
  /** Reviewed dry-run report. Required by apply mode and never overwritten. */
  baseline?: GazetteerReconciliationReport;
  batchId?: string;
  writeReport?: (root: string, report: GazetteerReconciliationReport) => Promise<string>;
}

export interface ReconcileGazetteerResult {
  report: GazetteerReconciliationReport;
  reportPath: string;
  relativeReportPath: string;
}

/**
 * Reconciliation planner. Dry-run mode reports links/reviews but applies
 * nothing. Apply mode requires an exact reviewed dry-run baseline and an
 * injected sink; it never infers, aliases, merges, or deletes source records.
 */
export class ReconcileGazetteerUseCase {
  private readonly config: GazetteerReconciliationConfig;
  private readonly now: () => Date;
  private readonly writeReport: (root: string, report: GazetteerReconciliationReport) => Promise<string>;

  constructor(private readonly options: ReconcileGazetteerOptions) {
    this.config = {
      maxRecords: clampInt(options.maxRecords ?? 500, 1, 5000),
      maxComparisons: clampInt(options.maxComparisons ?? 100000, 1, 1000000),
      maxResults: clampInt(options.maxResults ?? 200, 1, 1000),
      linkedThreshold: clampFloat(options.linkedThreshold ?? 0.82, 0.5, 1),
      reviewThreshold: clampFloat(options.reviewThreshold ?? 0.55, 0.1, 0.95),
      maxLinkDistanceMeters: clampInt(options.maxLinkDistanceMeters ?? 25, 1, 1000),
      maxReviewDistanceMeters: clampInt(options.maxReviewDistanceMeters ?? 250, 25, 10000),
      maxConflictingScoreGap: clampFloat(options.maxConflictingScoreGap ?? 0.05, 0, 0.5),
    };
    if (this.config.reviewThreshold >= this.config.linkedThreshold) {
      throw new Error("reviewThreshold must be lower than linkedThreshold");
    }
    if (this.config.maxReviewDistanceMeters < this.config.maxLinkDistanceMeters) {
      throw new Error("maxReviewDistanceMeters must be at least maxLinkDistanceMeters");
    }
    this.now = options.now ?? (() => new Date());
    this.writeReport = options.writeReport ?? writeGazetteerReconciliationReport;
  }

  async execute(): Promise<ReconcileGazetteerResult> {
    const before = {
      existing: this.options.existingRecords.length,
      incoming: this.options.incomingRecords.length,
    };
    const service = new GazetteerReconciliationService(this.config);
    const { progress, results, resultsTruncated } = service.reconcile(
      this.options.existingRecords,
      this.options.incomingRecords,
    );
    const failures = [...(this.options.failures ?? [])];
    const inputName = path.basename(this.options.inputName);
    const apply = this.options.apply === true;

    if (apply) {
      if (!this.options.sink) {
        throw new Error("Applied reconciliation requires an explicitly injected sink");
      }
      if (!this.options.baseline) {
        throw new Error("Applied reconciliation requires the matching dry-run baseline report");
      }
      this.assertBaseline(this.options.baseline, inputName, failures, results, resultsTruncated);
    }

    const report: GazetteerReconciliationReport = {
      schemaVersion: GAZETTEER_RECONCILIATION_SCHEMA_VERSION,
      status: apply ? "applied" : "dry_run",
      inputName,
      config: this.reportConfig(),
      progress,
      failures,
      results,
      resultsTruncated,
      reviewQueue: results.filter((result) => result.decision === "review"),
      notes: apply
        ? [
            "Applied only reviewed linked outcomes to the reversible ledger and persisted review outcomes.",
            "Separate outcomes were not written; source records were not aliased, merged, deleted, or otherwise mutated.",
            "Every applied row carries an unlink reversal action keyed by matchId.",
            "Replay skips existing matchIds; reversal removes only the named link or review row.",
            "The reviewed dry-run baseline was verified before application and was not overwritten.",
            "Bounded comparison and result limits protect operator review; truncation is reported.",
          ]
        : [
            "Dry-run only: no link, alias, merge, or deletion was applied.",
            "Source records are preserved; every result includes a reversible unlink action.",
            "Source ID agreement is authoritative only within the same source namespace.",
            "Missing type or admin-parent evidence is neutral, not a fabricated match.",
            "Bounded comparison and result limits protect operator review; truncation is reported.",
            "This is not a live database reconciliation, nationwide coverage claim, or verified recovery record.",
          ],
      generatedAt: this.now().toISOString(),
    };

    if (apply && this.options.baseline && this.options.sink) {
      const batchId = this.options.batchId ?? this.deriveBatchId(inputName, this.options.baseline, results);
      const sinkResult = await this.options.sink.apply({
        batchId,
        inputName,
        results,
      });
      report.applied = this.buildApplied(sinkResult, inputName, this.options.baseline, batchId);
      if (sinkResult.failed > 0) {
        throw new Error(`Applied reconciliation failed for ${sinkResult.failed} result(s); no report was written`);
      }
    }

    if (
      before.existing !== this.options.existingRecords.length ||
      before.incoming !== this.options.incomingRecords.length
    ) {
      throw new Error("Reconciliation inputs were mutated");
    }

    const reportPath = await this.writeReport(this.options.root, report);
    return {
      report,
      reportPath,
      relativeReportPath: path.relative(path.resolve(this.options.root), reportPath),
    };
  }

  private reportConfig(): GazetteerReconciliationReport["config"] {
    return {
      maxRecords: this.config.maxRecords,
      maxComparisons: this.config.maxComparisons,
      linkedThreshold: this.config.linkedThreshold,
      reviewThreshold: this.config.reviewThreshold,
      maxLinkDistanceMeters: this.config.maxLinkDistanceMeters,
      maxReviewDistanceMeters: this.config.maxReviewDistanceMeters,
      maxConflictingScoreGap: this.config.maxConflictingScoreGap,
    };
  }

  private assertBaseline(
    baseline: GazetteerReconciliationReport,
    inputName: string,
    failures: GazetteerInputFailure[],
    results: GazetteerReconciliationReport["results"],
    resultsTruncated: boolean,
  ): void {
    if (baseline.status !== "dry_run") {
      throw new Error("Applied reconciliation baseline must have status dry_run");
    }
    if (path.basename(baseline.inputName) !== inputName) {
      throw new Error("Applied reconciliation baseline inputName does not match the supplied input");
    }
    if (JSON.stringify(baseline.config) !== JSON.stringify(this.reportConfig())) {
      throw new Error("Applied reconciliation baseline config does not match the current config");
    }
    if (baseline.failures.length !== failures.length || baseline.resultsTruncated !== resultsTruncated) {
      throw new Error("Applied reconciliation baseline bounds or failures do not match the current planning run");
    }
    if (baseline.results.length !== results.length) {
      throw new Error("Applied reconciliation baseline result count does not match the current planning run");
    }
    for (let index = 0; index < results.length; index += 1) {
      const expected = results[index];
      const actual = baseline.results[index];
      if (
        actual.matchId !== expected.matchId ||
        actual.decision !== expected.decision ||
        actual.existingRecordId !== expected.existingRecordId ||
        actual.incomingRecordId !== expected.incomingRecordId
      ) {
        throw new Error("Applied reconciliation baseline results do not match the current planning run");
      }
    }
    const reviewIds = results.filter((result) => result.decision === "review").map((result) => result.matchId);
    const baselineReviewIds = baseline.reviewQueue.map((result) => result.matchId);
    if (JSON.stringify(reviewIds) !== JSON.stringify(baselineReviewIds)) {
      throw new Error("Applied reconciliation baseline review queue does not match the current planning run");
    }
  }

  private deriveBatchId(
    inputName: string,
    baseline: GazetteerReconciliationReport,
    results: GazetteerReconciliationReport["results"],
  ): string {
    return createHash("sha256")
      .update(
        [
          inputName,
          baseline.generatedAt,
          JSON.stringify(this.reportConfig()),
          results.map((result) => result.matchId).join(","),
        ].join("|"),
      )
      .digest("hex")
      .slice(0, 24);
  }

  private buildApplied(
    sinkResult: GazetteerReconciliationSinkResult,
    inputName: string,
    baseline: GazetteerReconciliationReport,
    batchId: string,
  ): GazetteerReconciliationApplied {
    return {
      batchId,
      sinkConfigured: true,
      baseline: {
        generatedAt: baseline.generatedAt,
        reportName: path.basename(gazetteerReconciliationReportPath(this.options.root, inputName, "dry_run")),
        matchCount: baseline.results.length,
      },
      linksInserted: sinkResult.linksInserted,
      linksSkipped: sinkResult.linksSkipped,
      reviewsInserted: sinkResult.reviewsInserted,
      reviewsSkipped: sinkResult.reviewsSkipped,
      failed: sinkResult.failed,
      reversed: false,
    };
  }
}

function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.trunc(value)));
}

function clampFloat(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.round(Math.max(min, Math.min(max, value)) * 10000) / 10000;
}
