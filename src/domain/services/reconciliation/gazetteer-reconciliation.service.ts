import { createHash } from "crypto";

import {
  GAZETTEER_RECONCILIATION_SCHEMA_VERSION,
  type GazetteerMatchEvidence,
  type GazetteerMatchResult,
  type GazetteerReconciliationDecision,
  type GazetteerReconciliationProgress,
  type GazetteerReconciliationRecord,
} from "../../entities/gazetteer-reconciliation.entity";
import { Coordinates } from "../../value-objects/coordinates.vo";

export interface GazetteerReconciliationConfig {
  maxRecords: number;
  maxComparisons: number;
  maxResults: number;
  linkedThreshold: number;
  reviewThreshold: number;
  maxLinkDistanceMeters: number;
  maxReviewDistanceMeters: number;
  maxConflictingScoreGap: number;
}

export interface GazetteerReconciliationServiceResult {
  progress: GazetteerReconciliationProgress;
  results: GazetteerMatchResult[];
  resultsTruncated: boolean;
}

interface ScoredCandidate {
  record: GazetteerReconciliationRecord;
  evidence: GazetteerMatchEvidence;
  decision: GazetteerReconciliationDecision;
}

/**
 * Pure, source-preserving reconciliation policy. It never mutates inputs and
 * writes no database records. Every result carries an explicit unlink action so
 * a future sink can reverse a link without deleting source records.
 */
export class GazetteerReconciliationService {
  constructor(private readonly config: GazetteerReconciliationConfig) {}

  reconcile(
    existingRecords: readonly GazetteerReconciliationRecord[],
    incomingRecords: readonly GazetteerReconciliationRecord[],
  ): GazetteerReconciliationServiceResult {
    const existing = existingRecords.slice(0, this.config.maxRecords);
    const incoming = incomingRecords.slice(0, this.config.maxRecords);
    const progress: GazetteerReconciliationProgress = {
      existingRecordsLoaded: existing.length,
      incomingRecordsLoaded: incoming.length,
      recordsEvaluated: 0,
      comparisonsEvaluated: 0,
      linked: 0,
      review: 0,
      separate: 0,
      conflicted: 0,
      stoppedByLimit:
        existingRecords.length > existing.length || incomingRecords.length > incoming.length,
    };
    const results: GazetteerMatchResult[] = [];
    let resultsTruncated = false;
    let comparisonsExhausted = false;

    for (const incomingRecord of incoming) {
      if (comparisonsExhausted) {
        progress.stoppedByLimit = true;
        break;
      }
      progress.recordsEvaluated += 1;
      const scored: ScoredCandidate[] = [];

      for (const existingRecord of existing) {
        if (progress.comparisonsEvaluated >= this.config.maxComparisons) {
          comparisonsExhausted = true;
          progress.stoppedByLimit = true;
          break;
        }
        progress.comparisonsEvaluated += 1;
        const evidence = this.buildEvidence(existingRecord, incomingRecord);
        const decision = this.decide(evidence);
        scored.push({ record: existingRecord, evidence, decision });
      }

      if (scored.length === 0) {
        if (comparisonsExhausted) break;
        continue;
      }

      scored.sort(
        (a, b) =>
          b.evidence.score - a.evidence.score ||
          a.record.recordId.localeCompare(b.record.recordId),
      );
      const best = scored[0];
      const competing = scored
        .slice(1)
        .filter(
          (candidate) =>
            candidate.evidence.score >= this.config.reviewThreshold &&
            candidate.evidence.score >=
              best.evidence.score - this.config.maxConflictingScoreGap,
        )
        .slice(0, 5);

      let decision = best.decision;
      const reasons = [...best.evidence.reasons];
      if (competing.length > 0 && decision === "linked") {
        decision = "review";
        reasons.push("competing_match");
      }
      if (competing.length > 0) {
        progress.conflicted += 1;
      }
      progress[decision] += 1;

      if (results.length >= this.config.maxResults) {
        resultsTruncated = true;
        continue;
      }
      results.push({
        schemaVersion: GAZETTEER_RECONCILIATION_SCHEMA_VERSION,
        matchId: this.matchId(best.record.recordId, incomingRecord.recordId),
        decision,
        existingRecordId: best.record.recordId,
        incomingRecordId: incomingRecord.recordId,
        evidence: { ...best.evidence, reasons },
        competingRecordIds: competing.map((candidate) => candidate.record.recordId),
        reversal: {
          reversible: true,
          action: "unlink",
          matchId: this.matchId(best.record.recordId, incomingRecord.recordId),
          note: "Remove only this match link; leave both source records intact.",
        },
      });
    }

    return { progress, results, resultsTruncated };
  }

  private buildEvidence(
    existing: GazetteerReconciliationRecord,
    incoming: GazetteerReconciliationRecord,
  ): GazetteerMatchEvidence {
    const reasons: string[] = [];
    const sourceIdMatch =
      existing.source === incoming.source &&
      Boolean(existing.sourceRecordId) &&
      existing.sourceRecordId === incoming.sourceRecordId;
    if (sourceIdMatch) reasons.push("source_id_match");

    const distanceMeters = this.distanceMeters(existing, incoming);
    const distanceScore = this.distanceScore(distanceMeters);
    if (distanceMeters !== null) {
      if (distanceMeters <= this.config.maxLinkDistanceMeters) reasons.push("distance_link_range");
      else if (distanceMeters <= this.config.maxReviewDistanceMeters) reasons.push("distance_review_range");
      else reasons.push("distance_over_review_limit");
    }

    const nameScore = nameSimilarity(existing.normalizedName, incoming.normalizedName);
    if (nameScore === 1) reasons.push("name_exact");
    else if (nameScore > 0) reasons.push("name_overlap");

    const aliasScore = aliasSimilarity(existing, incoming);
    if (aliasScore === 1) reasons.push("alias_exact");

    const typeMatch =
      existing.locationType && incoming.locationType
        ? normalizeText(existing.locationType) === normalizeText(incoming.locationType)
        : null;
    if (typeMatch === true) reasons.push("type_match");
    else if (typeMatch === false) reasons.push("type_conflict");

    const adminParentMatch =
      existing.adminParentId && incoming.adminParentId
        ? normalizeText(existing.adminParentId) === normalizeText(incoming.adminParentId)
        : null;
    if (adminParentMatch === true) reasons.push("admin_parent_match");
    else if (adminParentMatch === false) reasons.push("admin_parent_conflict");

    const typeContribution = typeMatch === true ? 0.1 : typeMatch === null ? 0.05 : 0;
    const adminContribution = adminParentMatch === true ? 0.1 : adminParentMatch === null ? 0.05 : 0;
    let score =
      distanceScore * 0.35 +
      nameScore * 0.3 +
      aliasScore * 0.15 +
      typeContribution +
      adminContribution;
    if (sourceIdMatch && distanceMeters !== null && distanceMeters <= this.config.maxLinkDistanceMeters) {
      score = 1;
    } else if (sourceIdMatch && distanceMeters !== null && distanceMeters > this.config.maxReviewDistanceMeters) {
      score = Math.max(score, this.config.reviewThreshold + 0.05);
    }

    return {
      sourceIdMatch,
      distanceMeters,
      distanceScore,
      nameScore,
      aliasScore,
      typeMatch,
      adminParentMatch,
      score: round(score),
      reasons,
    };
  }

  private decide(evidence: GazetteerMatchEvidence): GazetteerReconciliationDecision {
    if (evidence.sourceIdMatch) {
      if (
        evidence.distanceMeters !== null &&
        evidence.distanceMeters <= this.config.maxLinkDistanceMeters
      ) {
        return "linked";
      }
      return "review";
    }
    if (
      evidence.distanceMeters !== null &&
      evidence.distanceMeters > this.config.maxReviewDistanceMeters
    ) {
      return "separate";
    }
    if (evidence.score >= this.config.linkedThreshold) return "linked";
    if (evidence.score >= this.config.reviewThreshold) return "review";
    return "separate";
  }

  private distanceMeters(
    a: GazetteerReconciliationRecord,
    b: GazetteerReconciliationRecord,
  ): number | null {
    if (!Number.isFinite(a.latitude) || !Number.isFinite(a.longitude) ||
        !Number.isFinite(b.latitude) || !Number.isFinite(b.longitude)) {
      return null;
    }
    try {
      return round(new Coordinates(a.latitude, a.longitude).distanceTo(new Coordinates(b.latitude, b.longitude)));
    } catch {
      return null;
    }
  }

  private distanceScore(distanceMeters: number | null): number {
    if (distanceMeters === null) return 0;
    if (distanceMeters <= 25) return 1;
    if (distanceMeters >= this.config.maxReviewDistanceMeters) return 0;
    return round(
      1 -
        (distanceMeters - 25) /
          Math.max(1, this.config.maxReviewDistanceMeters - 25),
    );
  }

  private matchId(existingRecordId: string, incomingRecordId: string): string {
    return createHash("sha256")
      .update(
        [
          existingRecordId,
          incomingRecordId,
          this.config.linkedThreshold,
          this.config.reviewThreshold,
          this.config.maxLinkDistanceMeters,
          this.config.maxReviewDistanceMeters,
        ].join("|"),
      )
      .digest("hex")
      .slice(0, 24);
  }
}

function normalizeText(value: string): string {
  return value.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}

function nameSimilarity(a: string, b: string): number {
  const left = normalizeText(a);
  const right = normalizeText(b);
  if (!left || !right) return 0;
  if (left === right) return 1;
  const leftTokens = new Set(left.split(" ").filter(Boolean));
  const rightTokens = new Set(right.split(" ").filter(Boolean));
  let intersection = 0;
  for (const token of leftTokens) if (rightTokens.has(token)) intersection += 1;
  const union = new Set([...leftTokens, ...rightTokens]).size;
  return union === 0 ? 0 : round(intersection / union);
}

function aliasSimilarity(
  existing: GazetteerReconciliationRecord,
  incoming: GazetteerReconciliationRecord,
): number {
  const left = [existing.name, ...existing.aliases].slice(0, 20).map(normalizeText).filter(Boolean);
  const right = [incoming.name, ...incoming.aliases].slice(0, 20).map(normalizeText).filter(Boolean);
  if (left.includes(incoming.normalizedName) || right.includes(existing.normalizedName)) return 1;
  let best = 0;
  for (const leftValue of left) {
    for (const rightValue of right) {
      if (leftValue === rightValue) return 1;
      best = Math.max(best, nameSimilarity(leftValue, rightValue));
    }
  }
  return round(best);
}

function round(value: number): number {
  return Math.round(value * 10000) / 10000;
}
