import type { SearchSourceQuery } from "./search-source.interface";

/** Source-provided gazetteer evidence used to build autocomplete results. */
export interface GazetteerLocationRecord {
  id: string;
  name: string;
  aliases: string[];
  latitude: number;
  longitude: number;
  language?: string;
  locationType?: string;
  category?: string;
  city?: string;
  region?: string;
  address?: string;
  verified: boolean;
  relevance: number;
}

/** Read-only boundary for searching canonical gazetteer Location rows. */
export interface IGazetteerLocationReader {
  searchLocations(query: SearchSourceQuery): Promise<GazetteerLocationRecord[]>;
}
