import { LocationEnrichment } from "./location-enrichment.entity";
import {
  DeliveryConfidenceEventType,
  LocationConfidence,
  LocationConfidenceConstructor,
} from "./location-confidence.entity";

export interface ILocationEnrichmentRepository {
  save(enrichment: LocationEnrichment, tenantId?: string): Promise<LocationEnrichment>;
  findByCoordHash(coordHash: string, tenantId?: string): Promise<LocationEnrichment[]>;
  findByUser(userId: string, tenantId?: string): Promise<LocationEnrichment[]>;
}

export interface ConfidenceEventApplication {
  tenantId: string;
  eventId: string;
  type: DeliveryConfidenceEventType;
  deliveryId: string;
  coordHash: string;
  occurredAt: Date;
  locationId?: string;
  placeId?: string;
  firstAttempt?: boolean;
}

export type ConfidenceApplicationOutcome = "APPLIED" | "DUPLICATE" | "STALE_EVENT_IGNORED";

export interface ConfidenceApplicationResult {
  applied: boolean;
  duplicate: boolean;
  confidence: LocationConfidence | null;
  outcome?: ConfidenceApplicationOutcome;
}

export interface ILocationConfidenceRepository {
  findByCoordHash(coordHash: string, tenantId?: string): Promise<LocationConfidence | null>;
  findByPlaceId(placeId: string, tenantId?: string): Promise<LocationConfidence | null>;
  save(confidence: LocationConfidence, tenantId?: string): Promise<LocationConfidence>;
  upsertByCoordHash(
    coordHash: string,
    data: Partial<LocationConfidenceConstructor>,
    tenantId?: string,
  ): Promise<LocationConfidence>;
  applyDeliveryEvent(
    application: ConfidenceEventApplication,
  ): Promise<ConfidenceApplicationResult>;
}
