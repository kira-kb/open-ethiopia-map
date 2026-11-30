export type SearchSource = "SAVED_PLACE" | "PACKMAN" | "GAZETTEER" | "RECOMMENDATION" | "PROVIDER";

export interface SearchResult {
  id: string;
  title: string;
  subtitle?: string;
  latitude: number;
  longitude: number;
  locationType?: string;
  category?: string;
  aliases?: string[];
  language?: string;
  matchedName?: string;
  /** Source-provided canonical gazetteer ID used only for deduplication. */
  canonicalLocationId?: string;
  /** Source-provided provider object identity used only for deduplication. */
  providerIdentity?: string;
  verified?: boolean;
  source: SearchSource;
  score: number;
  rawScore?: number;
  locationHash?: string;

  // Preserved for enrichment flow
  extraFields?: Array<{
    key: string;
    label: string;
    type: "text" | "number";
    optional?: boolean;
    reason?: string;
  }>;
  locationTypeOptions?: string[];
  savedLabel?: string;
  isSavedPlace?: boolean;
  placeId?: string;
  address?: string;
  city?: string;
}
