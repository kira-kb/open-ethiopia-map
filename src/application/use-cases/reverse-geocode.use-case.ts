import { IPlaceRepository, IGeocodeProvider, ICache, Logger, IMetricsRegistry, IEventBus, IHierarchyReader } from "../../domain/interfaces";
import { Coordinates } from "../../domain/value-objects";
import {
  HIERARCHY_EVIDENCE_META,
  PackManAddress,
  Place,
  type HierarchyEvidenceMeta,
  type VerifiedAdminLevel,
} from "../../domain/entities";
import { config } from "../../infrastructure/config";
import { incrementMetric, observeMetric } from "../../infrastructure/metrics/safe-metrics";

export interface ReverseGeocodeQuery {
  lat: number;
  lng: number;
  radius?: number;
}

export interface ReverseGeocodeResult {
  address: PackManAddress;
  nearbyPlaces?: Place[];
  source: string;
  adminLevels?: VerifiedAdminLevel[];
  hierarchy?: HierarchyEvidenceMeta;
  degraded: boolean;
}

export class ReverseGeocodeUseCase {
  constructor(
    private readonly placeRepo: IPlaceRepository,
    private readonly geocodeProvider: IGeocodeProvider,
    private readonly cache: ICache,
    private readonly logger: Logger,
    private readonly metrics: IMetricsRegistry,
    private readonly eventBus: IEventBus,
    private readonly hierarchyReader?: IHierarchyReader,
  ) {}

  async execute(query: ReverseGeocodeQuery): Promise<ReverseGeocodeResult> {
    const startedAt = Date.now();
    const coords = new Coordinates(query.lat, query.lng);
    const radius = Math.min(
      Math.max(query.radius || config.search.reverseRadius, 1),
      config.search.maxReverseRadius,
    );
    const cacheKey = `reverse:${coords.toKey()}:${radius}`;

    const cached = await this.cache.get<ReverseGeocodeResult>(cacheKey);
    if (cached) {
      incrementMetric(this.metrics, "map_reverse_geocode_results", { result: "cache_hit" });
      observeMetric(this.metrics, "map_reverse_geocode_duration_ms", Date.now() - startedAt, {
        result: "cache_hit",
      });
      return cached;
    }

    const nearbyPlace = await this.placeRepo.findByCoordinates(query.lat, query.lng, radius);

    if (nearbyPlace) {
      const address = PackManAddress.fromComponents({
        city: nearbyPlace.address.city,
        subcity: nearbyPlace.address.subcity,
        region: nearbyPlace.address.region,
        country: nearbyPlace.address.country,
        street: nearbyPlace.address.street,
        building: nearbyPlace.address.building,
      });

      const hierarchy = await this.readHierarchy(query.lat, query.lng, radius);
      const result: ReverseGeocodeResult = {
        address,
        nearbyPlaces: [nearbyPlace],
        source: "database",
        adminLevels: hierarchy.adminLevels,
        hierarchy: hierarchy.meta,
        degraded: false,
      };

      await this.cache.set(cacheKey, result, config.cache.ttl.reverse);
      incrementMetric(this.metrics, "map_reverse_geocode_results", { result: "database" });
      observeMetric(this.metrics, "map_reverse_geocode_duration_ms", Date.now() - startedAt, {
        result: "database",
      });
      return result;
    }

    try {
      const response = await this.geocodeProvider.reverseGeocode({
        coordinates: coords,
        radius,
      });

      const hierarchy = await this.readHierarchy(query.lat, query.lng, radius);
      const result: ReverseGeocodeResult = {
        address: response.address,
        nearbyPlaces: response.nearbyPlaces,
        source: this.geocodeProvider.name,
        adminLevels: hierarchy.adminLevels,
        hierarchy: hierarchy.meta,
        degraded: false,
      };

      await this.cache.set(cacheKey, result, config.cache.ttl.reverse);

      if (response.nearbyPlaces?.length) {
        void this.saveHighConfidencePlaces(response.nearbyPlaces);
      }

      incrementMetric(this.metrics, "map_reverse_geocode_results", { result: "provider" });
      observeMetric(this.metrics, "map_reverse_geocode_duration_ms", Date.now() - startedAt, {
        result: "provider",
      });
      return result;
    } catch (err) {
      this.logger.warn("Reverse geocode provider failed; returning an empty fallback address", {
        error: (err as Error).message,
        lat: query.lat,
        lng: query.lng,
      });
      incrementMetric(this.metrics, "map_reverse_geocode_results", { result: "fallback" });
      incrementMetric(this.metrics, "map_reverse_geocode_errors", { result: "fallback" });
      observeMetric(this.metrics, "map_reverse_geocode_duration_ms", Date.now() - startedAt, {
        result: "fallback",
      });
      const hierarchy = await this.readHierarchy(query.lat, query.lng, radius);
      return {
        address: PackManAddress.fromComponents({}),
        source: "fallback",
        adminLevels: hierarchy.adminLevels,
        hierarchy: hierarchy.meta,
        degraded: true,
      };
    }
  }

  private async readHierarchy(
    latitude: number,
    longitude: number,
    radiusMeters: number,
  ): Promise<{ adminLevels: VerifiedAdminLevel[]; meta: HierarchyEvidenceMeta }> {
    if (!this.hierarchyReader) {
      return { adminLevels: [], meta: HIERARCHY_EVIDENCE_META.unavailable };
    }
    try {
      const adminLevels = await this.hierarchyReader.findVerifiedAdminLevels(
        latitude,
        longitude,
        radiusMeters,
      );
      return {
        adminLevels,
        meta: adminLevels.length > 0 ? HIERARCHY_EVIDENCE_META.verified : HIERARCHY_EVIDENCE_META.none,
      };
    } catch (err) {
      this.logger.warn("Verified hierarchy lookup failed; omitting admin levels", {
        error: (err as Error).message,
      });
      return { adminLevels: [], meta: HIERARCHY_EVIDENCE_META.unavailable };
    }
  }

  private async saveHighConfidencePlaces(places: Place[]): Promise<void> {
    const highConfidence = places.filter((p) => p.confidence >= config.search.confidenceThreshold);
    if (highConfidence.length === 0) return;
    try {
      await this.placeRepo.upsertMany(highConfidence);
    } catch (err) {
      this.logger.warn("Failed to save reverse-geocode places", {
        error: (err as Error).message,
      });
    }
  }
}
