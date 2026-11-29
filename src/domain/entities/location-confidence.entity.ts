export enum ConfidenceLevel {
  VERY_LOW = "VERY_LOW",
  LOW = "LOW",
  MEDIUM = "MEDIUM",
  HIGH = "HIGH",
  VERY_HIGH = "VERY_HIGH",
}

export const DEFAULT_CONFIDENCE_MIN_SAMPLES = 3;
export const DEFAULT_CONFIDENCE_HALF_LIFE_DAYS = 30;
export const LOW_SAMPLE_SCORE_CAP = 0.39;

function computeLevel(score: number): ConfidenceLevel {
  if (score >= 0.9) return ConfidenceLevel.VERY_HIGH;
  if (score >= 0.7) return ConfidenceLevel.HIGH;
  if (score >= 0.4) return ConfidenceLevel.MEDIUM;
  if (score >= 0.15) return ConfidenceLevel.LOW;
  return ConfidenceLevel.VERY_LOW;
}

export interface LocationConfidenceConstructor {
  id?: string;
  locationId?: string;
  coordHash: string;
  successfulDeliveries?: number;
  failedDeliveries?: number;
  driverCorrections?: number;
  driverHelpRequests?: number;
  successfulFirstAttempt?: number;
  customerCorrections?: number;
  confirmationCount?: number;
  editCount?: number;
  confidenceScore?: number;
  confidenceLevel?: ConfidenceLevel;
  confidenceReason?: string;
  lastSuccessfulDelivery?: Date;
  lastConfirmedAt?: Date;
  lastEventAt?: Date;
  lastUpdatedAt?: Date;
  createdAt?: Date;
}

export class LocationConfidence {
  readonly id: string;
  readonly locationId?: string;
  readonly coordHash: string;
  readonly successfulDeliveries: number;
  readonly failedDeliveries: number;
  readonly driverCorrections: number;
  readonly driverHelpRequests: number;
  readonly successfulFirstAttempt: number;
  readonly customerCorrections: number;
  readonly confirmationCount: number;
  readonly editCount: number;
  readonly confidenceScore: number;
  readonly confidenceLevel: ConfidenceLevel;
  readonly confidenceReason: string;
  readonly lastSuccessfulDelivery?: Date;
  readonly lastConfirmedAt?: Date;
  readonly lastEventAt?: Date;
  readonly lastUpdatedAt: Date;
  readonly createdAt: Date;

  constructor(props: LocationConfidenceConstructor) {
    this.id = props.id || "";
    this.locationId = props.locationId;
    this.coordHash = props.coordHash;
    this.successfulDeliveries = props.successfulDeliveries || 0;
    this.failedDeliveries = props.failedDeliveries || 0;
    this.driverCorrections = props.driverCorrections || 0;
    this.driverHelpRequests = props.driverHelpRequests || 0;
    this.successfulFirstAttempt = props.successfulFirstAttempt || 0;
    this.customerCorrections = props.customerCorrections || 0;
    this.confirmationCount = props.confirmationCount || 0;
    this.editCount = props.editCount || 0;
    this.confidenceScore = props.confidenceScore ?? 0;
    this.confidenceLevel = props.confidenceLevel || computeLevel(this.confidenceScore);
    this.confidenceReason = props.confidenceReason || "INITIAL";
    this.lastSuccessfulDelivery = props.lastSuccessfulDelivery;
    this.lastConfirmedAt = props.lastConfirmedAt;
    this.lastEventAt = props.lastEventAt;
    this.lastUpdatedAt = props.lastUpdatedAt || new Date();
    this.createdAt = props.createdAt || new Date();
  }

  private recalc(): LocationConfidence {
    const score = Math.max(0, Math.min(1, this.confidenceScore));
    return new LocationConfidence({
      ...this,
      confidenceScore: score,
      confidenceLevel: computeLevel(score),
      lastUpdatedAt: new Date(),
    });
  }

  recordSuccessfulDelivery(): LocationConfidence {
    return new LocationConfidence({
      ...this,
      successfulDeliveries: this.successfulDeliveries + 1,
      confirmationCount: this.confirmationCount + 1,
      confidenceScore: Math.min(1, this.confidenceScore + 0.1),
      lastSuccessfulDelivery: new Date(),
      lastConfirmedAt: new Date(),
    }).recalc();
  }

  recordFailedDelivery(): LocationConfidence {
    return new LocationConfidence({
      ...this,
      failedDeliveries: this.failedDeliveries + 1,
      confidenceScore: Math.max(0, this.confidenceScore - 0.15),
    }).recalc();
  }

  recordDriverCorrection(): LocationConfidence {
    return new LocationConfidence({
      ...this,
      driverCorrections: this.driverCorrections + 1,
      editCount: this.editCount + 1,
      confidenceScore: Math.max(0, this.confidenceScore - 0.1),
    }).recalc();
  }

  recordDriverHelpRequest(): LocationConfidence {
    return new LocationConfidence({
      ...this,
      driverHelpRequests: this.driverHelpRequests + 1,
      confidenceScore: Math.max(0, this.confidenceScore - 0.08),
    }).recalc();
  }

  recordSuccessfulFirstAttempt(): LocationConfidence {
    return new LocationConfidence({
      ...this,
      successfulFirstAttempt: this.successfulFirstAttempt + 1,
      confidenceScore: Math.min(1, this.confidenceScore + 0.05),
    }).recalc();
  }

  recordCustomerCorrection(): LocationConfidence {
    return new LocationConfidence({
      ...this,
      customerCorrections: this.customerCorrections + 1,
      editCount: this.editCount + 1,
      confidenceScore: Math.max(0, this.confidenceScore - 0.05),
    }).recalc();
  }
}

export type DeliveryConfidenceEventType =
  | "DELIVERY_COMPLETED"
  | "ADDRESS_CORRECTED"
  | "DELIVERY_FAILED_LOCATION"
  | "DRIVER_HELP_REQUESTED";

export interface ConfidenceEventState {
  successfulDeliveries: number;
  failedDeliveries: number;
  driverCorrections: number;
  driverHelpRequests: number;
  successfulFirstAttempt: number;
  customerCorrections: number;
  confirmationCount: number;
  editCount: number;
  confidenceScore: number;
  lastEventAt?: Date;
  lastSuccessfulDelivery?: Date;
  lastConfirmedAt?: Date;
}

export interface ConfidenceEventApplicationInput {
  type: DeliveryConfidenceEventType;
  firstAttempt?: boolean;
  occurredAt: Date;
}

export interface ConfidenceEventApplicationResult {
  state: ConfidenceEventState;
  confidenceLevel: ConfidenceLevel;
  confidenceReason: string;
  lastSuccessfulDelivery?: Date;
  lastConfirmedAt?: Date;
}

/**
 * Events are only valid when they do not move the coordinate's timeline
 * backwards. Equal timestamps remain valid so multiple events observed in the
 * same millisecond can still be recorded.
 */
export function isStaleConfidenceEvent(
  current: Pick<ConfidenceEventState, "lastEventAt">,
  occurredAt: Date,
): boolean {
  if (!current.lastEventAt) return false;
  return occurredAt.getTime() < current.lastEventAt.getTime();
}

export interface ConfidenceSemanticsOptions {
  minSamples?: number;
  halfLifeDays?: number;
}

/**
 * Single authoritative confidence rule. Every delivery event is translated
 * through this function before persistence; callers never perform ad-hoc
 * score arithmetic or read-modify-write updates.
 */
export function applyConfidenceEvent(
  current: ConfidenceEventState,
  input: ConfidenceEventApplicationInput,
  options: ConfidenceSemanticsOptions = {},
): ConfidenceEventApplicationResult {
  const minSamples = options.minSamples ?? DEFAULT_CONFIDENCE_MIN_SAMPLES;
  const halfLifeDays = options.halfLifeDays ?? DEFAULT_CONFIDENCE_HALF_LIFE_DAYS;

  if (isStaleConfidenceEvent(current, input.occurredAt)) {
    return {
      state: { ...current },
      confidenceLevel: computeLevel(current.confidenceScore),
      confidenceReason: "STALE_EVENT_IGNORED",
      lastSuccessfulDelivery: current.lastSuccessfulDelivery,
      lastConfirmedAt: current.lastConfirmedAt,
    };
  }

  const reasons: string[] = [input.type];

  let score = Number.isFinite(current.confidenceScore) ? current.confidenceScore : 0;
  let decayApplied = false;
  if (current.lastEventAt) {
    const elapsedDays = Math.max(
      0,
      (input.occurredAt.getTime() - current.lastEventAt.getTime()) / 86_400_000,
    );
    const decayFactor = Math.pow(0.5, elapsedDays / halfLifeDays);
    if (decayFactor < 0.999) {
      score *= decayFactor;
      decayApplied = true;
      reasons.push("TIME_DECAY_APPLIED");
    }
  }

  const next: ConfidenceEventState = { ...current };
  let lastSuccessfulDelivery = current.lastSuccessfulDelivery;
  let lastConfirmedAt = current.lastConfirmedAt;

  switch (input.type) {
    case "DELIVERY_COMPLETED": {
      const firstAttempt = input.firstAttempt !== false;
      next.successfulDeliveries += 1;
      next.confirmationCount += 1;
      score += 0.1;
      if (firstAttempt) {
        next.successfulFirstAttempt += 1;
        score += 0.05;
      }
      lastSuccessfulDelivery = input.occurredAt;
      lastConfirmedAt = input.occurredAt;
      break;
    }
    case "ADDRESS_CORRECTED":
      next.customerCorrections += 1;
      next.editCount += 1;
      score -= 0.05;
      break;
    case "DELIVERY_FAILED_LOCATION":
      next.failedDeliveries += 1;
      score -= 0.15;
      break;
    case "DRIVER_HELP_REQUESTED":
      next.driverHelpRequests += 1;
      score -= 0.08;
      break;
  }

  const totalSamples =
    next.successfulDeliveries +
    next.failedDeliveries +
    next.customerCorrections +
    next.driverHelpRequests +
    next.driverCorrections;
  if (totalSamples < minSamples && score > LOW_SAMPLE_SCORE_CAP) {
    score = LOW_SAMPLE_SCORE_CAP;
    reasons.push("LOW_SAMPLE_GATE");
  }

  next.confidenceScore = Math.max(0, Math.min(1, score));
  next.lastEventAt = input.occurredAt;
  next.lastSuccessfulDelivery = lastSuccessfulDelivery;
  next.lastConfirmedAt = lastConfirmedAt;

  return {
    state: next,
    confidenceLevel: computeLevel(next.confidenceScore),
    confidenceReason: Array.from(new Set(reasons)).join("; "),
    lastSuccessfulDelivery,
    lastConfirmedAt,
  };
}
