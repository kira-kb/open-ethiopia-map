import { ISearchSource, SearchSourceQuery } from "../../domain/interfaces/search-source.interface";
import { SearchResult } from "../../domain/entities/search-result.entity";
import { RankingPipeline, RankingPipelineContext } from "../../domain/services/ranking/ranking-pipeline";
import { ICache, Logger } from "../../domain/interfaces";
import {
  coordinateBoundingBoxKey,
  isWithinCoordinateBoundingBox,
} from "../../domain/value-objects";
import { config } from "../../infrastructure/config";
import { coordinateCacheKey } from "../../infrastructure/utils/geo";

export interface SearchPipelineMeta {
  sources: string[];
  cached: boolean;
  degraded: boolean;
  degradedSources: string[];
  filters?: { categories: string[]; type: string; language?: string; bbox?: string };
}

/**
 * Bumped when result shaping or deduplication changes so stale cached
 * autocomplete payloads cannot keep showing pre-fix duplicates.
 */
const AUTOCOMPLETE_CACHE_SCHEMA = "v2";

const SOURCE_LABELS: Record<string, string> = {
  SavedPlacesSource: "SAVED_PLACES",
  GazetteerLocationsSource: "GAZETTEER_LOCATIONS",
  PackManLocationsSource: "PACKMAN_LOCATIONS",
  RecommendationSource: "RECOMMENDATIONS",
  ProviderSource: "PROVIDER",
};

function cacheSegment(value: string): string {
  // encodeURIComponent leaves `*` intact; escape it so user/tenant values
  // cannot alter Redis SCAN glob patterns.
  return encodeURIComponent(value).replace(/\*/g, "%2A");
}

function sourceLabel(source: ISearchSource): string {
  const className = source.constructor.name || "UNKNOWN_SOURCE";
  return SOURCE_LABELS[className]
    || className.replace("Source", "").replace(/([A-Z])/g, " $1").trim().toUpperCase();
}

export class SearchPipeline {
  private ranking = new RankingPipeline();

  constructor(
    private readonly sources: ISearchSource[],
    private readonly cache: ICache,
    private readonly logger: Logger,
  ) {}

  async execute(query: SearchSourceQuery): Promise<{
    results: SearchResult[];
    meta: SearchPipelineMeta;
  }> {
    const context: RankingPipelineContext = {
      query: query.query,
      normalizedQuery: query.query.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""),
      lat: query.lat,
      lng: query.lng,
      city: query.city,
      categories: (query.categories || []).slice(0, 10),
      type: query.type || "all",
      language: query.language,
    };

    if (context.normalizedQuery.length < config.search.minQueryLength) {
      return {
        results: [],
        meta: { sources: [], cached: false, degraded: false, degradedSources: [] },
      };
    }

    const sortedSources = [...this.sources].sort((a, b) => b.priority - a.priority);
    const allResults: SearchResult[][] = [];
    const usedSources: string[] = [];
    const degradedSources: string[] = [];

    for (const source of sortedSources) {
      const label = sourceLabel(source);
      try {
        const sourceResults = await source.search(query);
        // Defense in depth: every source is also expected to filter by bbox,
        // but no out-of-area result may survive into ranking or the response.
        const results = query.bbox
          ? sourceResults.filter((result) =>
              isWithinCoordinateBoundingBox(
                query.bbox,
                result.latitude,
                result.longitude,
              ),
            )
          : sourceResults;
        if (results.length > 0) usedSources.push(label);
        allResults.push(results);
      } catch (err) {
        degradedSources.push(label);
        this.logger.warn("Search source failed", {
          source: source.constructor.name,
          error: (err as Error).message,
        });
      }
    }

    const results = this.ranking.execute(allResults, context, query.limit);

    return {
      results,
      meta: {
        sources: usedSources,
        cached: false,
        degraded: degradedSources.length > 0,
        degradedSources,
        filters: {
          categories: context.categories || [],
          type: context.type || "all",
          ...(context.language ? { language: context.language } : {}),
          ...(query.bbox ? { bbox: coordinateBoundingBoxKey(query.bbox) } : {}),
        },
      },
    };
  }

  async executeCached(query: SearchSourceQuery): Promise<{
    results: SearchResult[];
    meta: SearchPipelineMeta;
  }> {
    const tenantSegment = cacheSegment(query.tenantId || "default");
    const userSegment = query.userId ? `user:${cacheSegment(query.userId)}:` : "";
    const coordinates = query.lat !== undefined && query.lng !== undefined
      ? coordinateCacheKey(query.lat, query.lng)
      : "";
    const bboxKey = coordinateBoundingBoxKey(query.bbox);
    const bboxSegment = bboxKey ? `bbox:${cacheSegment(bboxKey)}:` : "";
    const categories = (query.categories || []).slice(0, 10).map(cacheSegment).join(",");
    const typeSegment = cacheSegment(query.type || "all");
    const languageSegment = cacheSegment(query.language || "");
    const cacheKey = `search:${tenantSegment}:${userSegment}autocomplete:${AUTOCOMPLETE_CACHE_SCHEMA}:${cacheSegment(query.query)}:${query.limit}:${cacheSegment(query.city || "")}:${coordinates}:${bboxSegment}${categories}:${typeSegment}:${languageSegment}`;

    const cached = await this.cache.get<{ results: SearchResult[]; meta: SearchPipelineMeta }>(cacheKey);
    if (cached) {
      return { ...cached, meta: { ...cached.meta, cached: true } };
    }

    const result = await this.execute(query);
    await this.cache.set(cacheKey, result, config.cache.ttl.autocomplete);
    return result;
  }

  async invalidateUserCachePattern(tenantId: string, userId: string): Promise<number> {
    const pattern = `search:${cacheSegment(tenantId)}:user:${cacheSegment(userId)}:autocomplete:*`;
    return this.cache.delPattern(pattern);
  }
}
