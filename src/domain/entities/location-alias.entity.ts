export type LocationNameType =
  | "primary"
  | "alternate"
  | "historical"
  | "transliteration"
  | "alias";

/**
 * Language codes that may be supplied by gazetteer sources or clients. This is
 * an allow-list for metadata only; it never generates or translates names.
 */
export const SUPPORTED_LOCATION_LANGUAGES = [
  "en",
  "am",
  "om",
  "ti",
  "so",
  "aa",
] as const;

export type SupportedLocationLanguage = (typeof SUPPORTED_LOCATION_LANGUAGES)[number];

export function isSupportedLocationLanguage(value: string | undefined): value is SupportedLocationLanguage {
  if (!value) return false;
  const normalized = value.trim().toLowerCase();
  return (SUPPORTED_LOCATION_LANGUAGES as readonly string[]).includes(normalized);
}

/**
 * Builds a searchable alias form without removing non-Latin scripts. Original
 * alias text is always preserved separately.
 */
export function normalizeLocationAlias(value: string): string {
  return value.trim().toLowerCase();
}

export interface LocationAliasConstructor {
  id?: string;
  locationId: string;
  alias: string;
  normalizedAlias?: string;
  language?: string;
  nameType?: LocationNameType;
  isPreferred?: boolean;
  source?: string;
  sourceReference?: string;
  verified?: boolean;
  verifiedAt?: Date;
}

export class LocationAlias {
  readonly id: string;
  readonly locationId: string;
  readonly alias: string;
  readonly normalizedAlias: string;
  readonly language?: string;
  readonly nameType: LocationNameType;
  readonly isPreferred: boolean;
  readonly source?: string;
  readonly sourceReference?: string;
  readonly verified: boolean;
  readonly verifiedAt?: Date;
  readonly createdAt: Date;

  constructor(props: LocationAliasConstructor) {
    this.id = props.id || "";
    this.locationId = props.locationId;
    this.alias = props.alias;
    this.normalizedAlias = props.normalizedAlias?.trim()
      ? props.normalizedAlias
      : normalizeLocationAlias(props.alias);
    this.language = props.language;
    this.nameType = props.nameType || "alias";
    this.isPreferred = props.isPreferred || false;
    this.source = props.source;
    this.sourceReference = props.sourceReference;
    this.verified = props.verified || false;
    this.verifiedAt = props.verifiedAt;
    this.createdAt = new Date();
  }
}
