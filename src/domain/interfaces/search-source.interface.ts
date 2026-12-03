import { SearchResult } from "../entities/search-result.entity";
import type { CoordinateBoundingBox } from "../value-objects";

export interface SearchSourceQuery {
  query: string;
  limit: number;
  tenantId?: string;
  userId?: string;
  lat?: number;
  lng?: number;
  bbox?: CoordinateBoundingBox;
  city?: string;
  categories?: string[];
  type?: string;
  language?: string;
}

export interface ISearchSource {
  readonly priority: number;
  /** External/optional source invoked only when local sources are thin. */
  readonly fallback?: boolean;
  /** Per-source budget override; defaults to AUTOCOMPLETE_SOURCE_TIMEOUT_MS. */
  readonly timeoutMs?: number;
  search(query: SearchSourceQuery): Promise<SearchResult[]>;
}
