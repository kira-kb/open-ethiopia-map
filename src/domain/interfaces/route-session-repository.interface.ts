import {
  RouteSession,
  RouteRevision,
  RouteGeometry,
  RouteInstruction,
  ReplanReason,
  RouteSessionStatus,
} from "../entities/route-session.entity";
import type { PaginationOptions } from "./pagination.interface";

export interface SaveRouteSessionData {
  tenantId?: string;
  deliveryId: string;
  provider: string;
  profile: string;
  originLat: number;
  originLng: number;
  destLat: number;
  destLng: number;
  distanceMeters: number;
  durationSeconds: number;
  geometry: RouteGeometry;
  instructions: RouteInstruction[] | null;
  routeHash: string;
  cacheHit: boolean;
}

export interface SaveRouteRevisionData {
  tenantId?: string;
  sessionId: string;
  version: number;
  previousRevisionId: string | null;
  provider: string;
  profile: string;
  geometry: RouteGeometry;
  distanceMeters: number;
  durationSeconds: number;
  instructions: RouteInstruction[] | null;
  reason: ReplanReason;
  processingTimeMs: number | null;
  cacheHit: boolean;
}

export const DEFAULT_TENANT_ID = "default";

export interface CreateRouteSessionResult {
  session: RouteSession;
  created: boolean;
}

export interface IRouteSessionRepository {
  /** Idempotent per tenant + deliveryId; `created` is false when an existing session was returned. */
  createSession(data: SaveRouteSessionData): Promise<CreateRouteSessionResult>;
  findSessionById(id: string, tenantId?: string): Promise<RouteSession | null>;
  findSessionByDeliveryId(deliveryId: string, tenantId?: string): Promise<RouteSession | null>;
  /** Returns false when the session changed or does not match the expected status. */
  updateSessionStatus(id: string, status: RouteSessionStatus, tenantId?: string): Promise<boolean>;
  /** Atomically claims a version, appends the revision and bumps the session. Returns null on conflict. */
  appendRevisionChecked(
    data: SaveRouteRevisionData,
    expectedVersion: number,
    expectedStatus: RouteSessionStatus,
  ): Promise<RouteRevision | null>;
  findRevisionsBySessionId(
    sessionId: string,
    tenantId?: string,
    pagination?: PaginationOptions,
  ): Promise<RouteRevision[]>;
  countRevisionsBySessionId(sessionId: string, tenantId?: string): Promise<number>;
}
