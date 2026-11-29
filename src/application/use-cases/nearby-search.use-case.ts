import { IPlaceRepository, ICache, Logger } from "../../domain/interfaces";
import { Place } from "../../domain/entities";
import { config } from "../../infrastructure/config";
import { coordinateCacheKey } from "../../infrastructure/utils/geo";

export interface NearbySearchQuery {
  lat: number;
  lng: number;
  radius?: number;
  category?: string;
  limit?: number;
}

export class NearbySearchUseCase {
  constructor(
    private readonly placeRepo: IPlaceRepository,
    private readonly cache: ICache,
    private readonly logger: Logger,
  ) {}

  async execute(query: NearbySearchQuery): Promise<Place[]> {
    const radius = Math.min(Math.max(query.radius || 500, 1), config.search.maxNearbyRadius);
    const limit = Math.min(query.limit || 20, 50);
    const cacheKey = `nearby:${coordinateCacheKey(query.lat, query.lng)}:${radius}:${query.category || "all"}:${limit}`;

    const cached = await this.cache.get<Place[]>(cacheKey);
    if (cached) return cached;

    const results = await this.placeRepo.findNearby({
      latitude: query.lat,
      longitude: query.lng,
      radiusMeters: radius,
      limit,
      category: query.category,
    });

    await this.cache.set(cacheKey, results, config.cache.ttl.nearby);
    return results;
  }
}
