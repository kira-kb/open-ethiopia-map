import { ISearchSource, SearchSourceQuery } from "../../domain/interfaces/search-source.interface";
import { SearchResult } from "../../domain/entities/search-result.entity";
import { RankingPipeline, RankingPipelineContext } from "../../domain/services/ranking/ranking-pipeline";
import { ICache, IMetricsRegistry, Logger } from "../../domain/interfaces";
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
const AUTOCOMPLETE_CACHE_SCHEMA = "v3";

const SOURCE_LABELS: Record<string, string> = {
  SavedPlacesSource: "SAVED_PLACES",
  GazetteerLocationsSource: "GAZETTEER_LOCATIONS",
  PackManLocationsSource: "PACKMAN_LOCATIONS",
  RecommendationSource: "RECOMMENDATIONS",
  ProviderSource: "PROVIDER",
};

interface SourceOutcome {
  source: ISearchSource;
  label: string;
  results: SearchResult[];
  durationMs: number;
  timedOut: boolean;
  error?: string;
}

class SearchSourceTimeoutError extends Error {
  constructor(label: string, timeoutMs: number) {
    super(`${label} timed out after ${timeoutMs}ms`);
    this.name = "SearchSourceTimeoutError";
  }
}

function withTimeout<T>(task: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new SearchSourceTimeoutError(label, timeoutMs)),
      timeoutMs,
    );
    timer.unref?.();
    task.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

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
    private readonly metrics?: IMetricsRegistry,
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

    const startedAt = Date.now();
    const sortedSources = [...this.sources].sort((a, b) => b.priority - a.priority);
    const localSources = sortedSources.filter((source) => !source.fallback);
    const fallbackSources = sortedSources.filter((source) => source.fallback);

    // Local sources (DB/cache) have to complete or time out before we can
    // decide whether the external provider is needed at all.
    const localOutcomes = await this.runSources(
      localSources,
      query,
      config.search.sourceTimeoutMs,
    );
    for (const outcome of localOutcomes) this.applyBoundingBox(outcome, query);

    const localResultCount = localOutcomes.reduce(
      (total, outcome) => total + outcome.results.length,
      0,
    );
    const elapsedMs = Date.now() - startedAt;
    const remainingBudgetMs = config.search.totalBudgetMs - elapsedMs;
    const shouldUseFallback =
      fallbackSources.length > 0
      && localResultCount < config.search.fallbackMinLocalResults
      && remainingBudgetMs > 50;

    let fallbackOutcomes: SourceOutcome[] = [];
    if (shouldUseFallback) {
      this.metrics?.incrementCounter("search_fallback_invocations_total");
      fallbackOutcomes = await this.runSources(
        fallbackSources,
        query,
        Math.min(config.search.sourceTimeoutMs, remainingBudgetMs),
      );
      for (const outcome of fallbackOutcomes) this.applyBoundingBox(outcome, query);
    }

    const outcomes = [...localOutcomes, ...fallbackOutcomes];
    const usedSources: string[] = [];
    const degradedSources: string[] = [];
    for (const outcome of outcomes) {
      if (outcome.results.length > 0) usedSources.push(outcome.label);
      if (outcome.timedOut || outcome.error) degradedSources.push(outcome.label);
    }

    const results = this.ranking.execute(
      outcomes.map((outcome) => outcome.results),
      context,
      query.limit,
    );

    const totalElapsedMs = Date.now() - startedAt;
    this.metrics?.observeHistogram("search_duration_ms", totalElapsedMs, {
      degraded: String(degradedSources.length > 0),
    });
    if (totalElapsedMs > config.search.totalBudgetMs) {
      this.logger.warn("Autocomplete budget exceeded", {
        elapsedMs: totalElapsedMs,
        budgetMs: config.search.totalBudgetMs,
        degradedSources,
      });
    }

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
    const ttl = result.meta.degraded
      ? config.cache.ttl.autocompleteDegraded
      : result.results.length === 0
        ? config.cache.ttl.autocompleteEmpty
        : config.cache.ttl.autocomplete;
    await this.cache.set(cacheKey, result, ttl);
    return result;
  }

  async invalidateUserCachePattern(tenantId: string, userId: string): Promise<number> {
    const pattern = `search:${cacheSegment(tenantId)}:user:${cacheSegment(userId)}:autocomplete:*`;
    return this.cache.delPattern(pattern);
  }

  private applyBoundingBox(outcome: SourceOutcome, query: SearchSourceQuery): void {
    if (!query.bbox) return;
    // Defense in depth: every source is also expected to filter by bbox,
    // but no out-of-area result may survive into ranking or the response.
    outcome.results = outcome.results.filter((result) =>
      isWithinCoordinateBoundingBox(query.bbox!, result.latitude, result.longitude),
    );
  }

  private async runSources(
    sources: ISearchSource[],
    query: SearchSourceQuery,
    budgetMs: number,
  ): Promise<SourceOutcome[]> {
    return Promise.all(
      sources.map(async (source): Promise<SourceOutcome> => {
        const label = sourceLabel(source);
        const startedAt = Date.now();
        const timeoutMs = Math.max(1, Math.min(source.timeoutMs ?? budgetMs, budgetMs));
        try {
          const results = await withTimeout(
            Promise.resolve().then(() => source.search(query)),
            timeoutMs,
            label,
          );
          const durationMs = Date.now() - startedAt;
          this.metrics?.observeHistogram("search_source_duration_ms", durationMs, {
            source: label,
            status: "ok",
          });
          return { source, label, results, durationMs, timedOut: false };
        } catch (err) {
          const durationMs = Date.now() - startedAt;
          const timedOut = (err as Error).name === "SearchSourceTimeoutError";
          this.metrics?.observeHistogram("search_source_duration_ms", durationMs, {
            source: label,
            status: timedOut ? "timeout" : "error",
          });
          if (timedOut) {
            this.metrics?.incrementCounter("search_source_timeouts_total", { source: label });
          }
          this.logger.warn(
            timedOut ? "Search source timed out" : "Search source failed",
            {
              source: source.constructor.name,
              timeoutMs,
              error: (err as Error).message,
            },
          );
          return {
            source,
            label,
            results: [],
            durationMs,
            timedOut,
            error: (err as Error).message,
          };
        }
      }),
    );
  }
}
