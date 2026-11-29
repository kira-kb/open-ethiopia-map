import { LocationType } from "../entities/location.entity";

export interface CachedRecommendation {
  coordHash: string;
  latitude: number;
  longitude: number;
  recommendedName: string;
  acceptedNames: string[];
  enrichmentCount: number;
  deliveryCount: number;
  lastUsedAt?: Date;
  providerScore: number;
  locationType?: LocationType;
  acceptedProvider?: string;
}

export interface IRecommendationCache {
  get(hash: string, tenantId?: string): Promise<CachedRecommendation | null>;
  set(rec: CachedRecommendation, tenantId?: string): Promise<void>;
  recordEnrichment(
    hash: string,
    acceptedName: string,
    isEdit: boolean,
    tenantId?: string,
  ): Promise<void>;
  recordDelivery(hash: string, tenantId?: string): Promise<void>;
  findNearby(
    lat: number,
    lng: number,
    radiusMeters?: number,
    tenantId?: string,
  ): Promise<CachedRecommendation[]>;
}
