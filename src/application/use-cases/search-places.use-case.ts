import {
  Logger,
  IMetricsRegistry,
  IEventBus,
} from "../../domain/interfaces";
import { SearchPipeline } from "./search-pipeline";
import { SearchResult } from "../../domain/entities/search-result.entity";
import { SearchPerformed } from "../../domain/events";
import { config } from "../../infrastructure/config";
import { coordinateBoundingBoxKey, type CoordinateBoundingBox } from "../../domain/value-objects";

export interface SearchPlacesQuery {
  query: string;
  limit?: number;
  lat?: number;
  lng?: number;
  bbox?: CoordinateBoundingBox;
  city?: string;
  categories?: string;
  type?: string;
  language?: string;
  tenantId?: string;
  userId?: string;
}

export interface SearchPlacesResult {
  places: SearchResult[];
  total: number;
  sources: string[];
  cached: boolean;
  degraded: boolean;
  degradedSources: string[];
  filters: { categories: string[]; type: string; language?: string; bbox?: string };
}

function parseCategories(value?: string): string[] {
  if (!value) return [];
  return [...new Set(value.split(",").map((entry) => entry.trim().toLowerCase()).filter(Boolean))].slice(0, 10);
}

export class SearchPlacesUseCase {
  constructor(
    private readonly pipeline: SearchPipeline,
    private readonly logger: Logger,
    private readonly metrics: IMetricsRegistry,
    private readonly eventBus: IEventBus,
  ) {}

  async execute(query: SearchPlacesQuery): Promise<SearchPlacesResult> {
    const start = Date.now();
    const limit = Math.min(query.limit || config.search.defaultLimit, config.search.maxLimit);
    const categories = parseCategories(query.categories);
    const type = query.type || "all";
    const language = query.language;

    const { results, meta } = await this.pipeline.executeCached({
      query: query.query,
      limit,
      lat: query.lat,
      lng: query.lng,
      bbox: query.bbox,
      city: query.city,
      categories,
      type,
      language,
      tenantId: query.tenantId,
      userId: query.userId,
    });

    const responseTimeMs = Date.now() - start;

    await this.eventBus.publish(new SearchPerformed(
      query.query,
      results.length,
      "pipeline",
      responseTimeMs,
    ));

    return {
      places: results,
      total: results.length,
      sources: meta.sources,
      cached: meta.cached,
      degraded: meta.degraded,
      degradedSources: meta.degradedSources,
      filters: {
        categories,
        type,
        ...(language ? { language } : {}),
        ...(query.bbox ? { bbox: coordinateBoundingBoxKey(query.bbox) } : {}),
      },
    };
  }

  async invalidateUserCache(tenantId: string, userId: string): Promise<number> {
    return this.pipeline.invalidateUserCachePattern(tenantId, userId);
  }
}
