/**
 * Source-backed admin evidence for reverse geocoding. This is point-to-record
 * evidence from a verified gazetteer location, not a polygon containment claim.
 */
export interface VerifiedAdminLevel {
  level: string;
  name: string;
  source: string;
  verified: true;
  locationId: string;
  distanceMeters?: number;
}

/**
 * Presentation-independent explanation of how admin evidence was obtained.
 * Consumers can distinguish verified source records from a missing bridge,
 * no verified match, or a failed lookup without guessing a level.
 */
export type HierarchyEvidenceStatus = "verified" | "missing_link" | "none" | "unavailable";

export interface HierarchyEvidenceMeta {
  evidence: "verified_point_to_record" | "none";
  status: HierarchyEvidenceStatus;
  note: string;
}

export const HIERARCHY_EVIDENCE_META: Readonly<Record<HierarchyEvidenceStatus, HierarchyEvidenceMeta>> = {
  verified: {
    evidence: "verified_point_to_record",
    status: "verified",
    note: "Verified point-to-record gazetteer evidence only; no polygon containment is claimed.",
  },
  missing_link: {
    evidence: "none",
    status: "missing_link",
    note: "The place has no verified Location link, so no admin evidence was read.",
  },
  none: {
    evidence: "none",
    status: "none",
    note: "No verified admin evidence was found within the requested radius.",
  },
  unavailable: {
    evidence: "none",
    status: "unavailable",
    note: "The verified hierarchy lookup failed; no admin levels were inferred.",
  },
};

export interface LocationHierarchyConstructor {
  id?: string;
  locationId: string;
  parentId: string;
  relationType?: string;
  depth?: number;
  levelType?: string;
  sourceClassification?: string;
  confidence?: number;
  isAuthoritative?: boolean;
  validFrom?: Date;
  validTo?: Date;
}

export class LocationHierarchy {
  readonly id: string;
  readonly locationId: string;
  readonly parentId: string;
  readonly relationType: string;
  readonly depth: number;
  readonly levelType?: string;
  readonly sourceClassification?: string;
  readonly confidence?: number;
  readonly isAuthoritative: boolean;
  readonly validFrom?: Date;
  readonly validTo?: Date;

  constructor(props: LocationHierarchyConstructor) {
    if (props.locationId === props.parentId) {
      throw new Error("LocationHierarchy cannot reference itself as its own parent.");
    }
    this.id = props.id || "";
    this.locationId = props.locationId;
    this.parentId = props.parentId;
    this.relationType = props.relationType || "contains";
    this.depth = props.depth || 0;
    this.levelType = props.levelType;
    this.sourceClassification = props.sourceClassification;
    this.confidence = props.confidence;
    this.isAuthoritative = props.isAuthoritative || false;
    this.validFrom = props.validFrom;
    this.validTo = props.validTo;
  }
}
