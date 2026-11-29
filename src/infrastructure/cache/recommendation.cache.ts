import { IRecommendationCache, CachedRecommendation } from "../../domain/interfaces/recommendation-cache.interface";
import { ICache, Logger } from "../../domain/interfaces";
import { LocationType } from "../../domain/entities/location.entity";
import { config } from "../config";
import { haversine } from "../utils/geo";

const DEFAULT_TENANT_ID = "default";
const GEO_SEARCH_LIMIT = 200;

interface GeoRedisClient {
  geoadd(key: string, longitude: number, latitude: number, member: string): Promise<number>;
  geosearch(key: string, ...args: Array<string | number>): Promise<unknown>;
  zrem(key: string, ...members: string[]): Promise<number>;
  expire(key: string, seconds: number): Promise<number>;
}

interface CacheWithGeoClient extends ICache {
  getRawClient?(): GeoRedisClient | null;
}

function makeCoordHash(lat: number, lng: number): string {
  const roundedLat = Math.round(lat * 10000) / 10000;
  const roundedLng = Math.round(lng * 10000) / 10000;
  return `${roundedLat}:${roundedLng}`;
}

function safeTenant(tenantId?: string): string {
  const raw = tenantId || DEFAULT_TENANT_ID;
  return raw.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64) || DEFAULT_TENANT_ID;
}

function geoEntryHash(entry: unknown): string | null {
  if (typeof entry === "string") return entry;
  if (Array.isArray(entry) && typeof entry[0] === "string") return entry[0];
  return null;
}

export class RecommendationCache implements IRecommendationCache {
  private readonly cachePrefix = "recommendation:";
  private readonly indexPrefix = "recommendation:index:";
  private readonly geoPrefix = "recommendation:geo:";
  private readonly localIndex = new Map<string, Set<string>>();
  private warnedAboutLocalIndex = false;

  constructor(
    private readonly cache: ICache,
    private readonly logger: Logger,
  ) {}

  private key(hash: string, tenantId?: string): string {
    return `${this.cachePrefix}${safeTenant(tenantId)}:${hash}`;
  }

  private indexKey(hash: string, tenantId?: string): string {
    return `${this.indexPrefix}${safeTenant(tenantId)}:${hash}`;
  }

  private geoKey(tenantId?: string): string {
    return `${this.geoPrefix}${safeTenant(tenantId)}`;
  }

  private geoClient(): GeoRedisClient | null {
    return (this.cache as CacheWithGeoClient).getRawClient?.() ?? null;
  }

  async get(hash: string, tenantId?: string): Promise<CachedRecommendation | null> {
    try {
      return await this.cache.get<CachedRecommendation>(this.key(hash, tenantId));
    } catch (err) {
      this.logger.warn("Recommendation cache get failed", { hash, error: (err as Error).message });
      return null;
    }
  }

  private async readMany(hashes: string[], tenantId?: string): Promise<Array<CachedRecommendation | null>> {
    if (hashes.length === 0) return [];
    const keys = hashes.map((hash) => this.key(hash, tenantId));
    if (typeof this.cache.mget === "function") {
      return this.cache.mget<CachedRecommendation>(keys);
    }
    return Promise.all(keys.map((key) => this.cache.get<CachedRecommendation>(key)));
  }

  async set(rec: CachedRecommendation, tenantId?: string): Promise<void> {
    try {
      const hash = rec.coordHash || makeCoordHash(rec.latitude, rec.longitude);
      const entry: CachedRecommendation = { ...rec, coordHash: hash };
      await this.cache.set(this.key(hash, tenantId), entry, config.cache.ttl.recommendation);
      await this.cache.set(
        this.indexKey(hash, tenantId),
        `${rec.latitude},${rec.longitude}`,
        config.cache.ttl.recommendation,
      );

      const tenant = safeTenant(tenantId);
      const hashes = this.localIndex.get(tenant) ?? new Set<string>();
      hashes.add(hash);
      this.localIndex.set(tenant, hashes);

      const client = this.geoClient();
      if (client) {
        try {
          await client.geoadd(this.geoKey(tenantId), rec.longitude, rec.latitude, hash);
          await client.expire(this.geoKey(tenantId), config.cache.ttl.recommendation);
        } catch (err) {
          this.logger.warn("Recommendation GEO index update failed", {
            error: (err as Error).message,
          });
        }
      }
    } catch (err) {
      this.logger.warn("Recommendation cache set failed", { error: (err as Error).message });
    }
  }

  async recordEnrichment(
    hash: string,
    acceptedName: string,
    isEdit: boolean,
    tenantId?: string,
  ): Promise<void> {
    try {
      const existing = await this.get(hash, tenantId);
      if (existing) {
        const acceptedNames = existing.acceptedNames.includes(acceptedName)
          ? existing.acceptedNames
          : [...existing.acceptedNames, acceptedName];
        await this.set(
          {
            ...existing,
            acceptedNames,
            enrichmentCount: existing.enrichmentCount + 1,
            recommendedName: isEdit ? acceptedName : existing.recommendedName,
            lastUsedAt: new Date(),
          },
          tenantId,
        );
      }
    } catch (err) {
      this.logger.warn("Recommendation cache recordEnrichment failed", {
        hash,
        error: (err as Error).message,
      });
    }
  }

  async recordDelivery(hash: string, tenantId?: string): Promise<void> {
    try {
      const existing = await this.get(hash, tenantId);
      if (existing) {
        await this.set(
          {
            ...existing,
            deliveryCount: existing.deliveryCount + 1,
            lastUsedAt: new Date(),
          },
          tenantId,
        );
      }
    } catch (err) {
      this.logger.warn("Recommendation cache recordDelivery failed", {
        hash,
        error: (err as Error).message,
      });
    }
  }

  async findNearby(
    lat: number,
    lng: number,
    radiusMeters = 100,
    tenantId?: string,
  ): Promise<CachedRecommendation[]> {
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !Number.isFinite(radiusMeters) || radiusMeters <= 0) {
      return [];
    }

    try {
      const client = this.geoClient();
      let hashes: string[];

      if (client) {
        const raw = await client.geosearch(
          this.geoKey(tenantId),
          "FROMLONLAT",
          lng,
          lat,
          "BYRADIUS",
          radiusMeters,
          "m",
          "COUNT",
          GEO_SEARCH_LIMIT,
        );
        hashes = Array.isArray(raw)
          ? raw.map(geoEntryHash).filter((hash): hash is string => hash !== null)
          : [];
      } else {
        if (!this.warnedAboutLocalIndex) {
          this.logger.warn("Recommendation GEO index unavailable; using process-local index");
          this.warnedAboutLocalIndex = true;
        }
        hashes = [...(this.localIndex.get(safeTenant(tenantId)) ?? [])];
      }

      if (hashes.length === 0) return [];

      const entries = await this.readMany(hashes, tenantId);
      const results: CachedRecommendation[] = [];
      const staleHashes: string[] = [];

      entries.forEach((entry, index) => {
        if (!entry) {
          staleHashes.push(hashes[index]);
          return;
        }
        if (haversine(lat, lng, entry.latitude, entry.longitude) <= radiusMeters) {
          results.push(entry);
        }
      });

      if (staleHashes.length > 0 && client) {
        try {
          await client.zrem(this.geoKey(tenantId), ...staleHashes);
        } catch (err) {
          this.logger.warn("Recommendation GEO stale-member cleanup failed", {
            error: (err as Error).message,
          });
        }
      }

      return results;
    } catch (err) {
      this.logger.warn("Recommendation cache findNearby failed", {
        error: (err as Error).message,
      });
      return [];
    }
  }
}
