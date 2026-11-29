import { PrismaClient } from "../../../node_modules/.prisma/map-client";
import {
  IRouteSessionRepository,
  SaveRouteSessionData,
  SaveRouteRevisionData,
  CreateRouteSessionResult,
  DEFAULT_TENANT_ID,
} from "../../domain/interfaces/route-session-repository.interface";
import {
  RouteSession,
  RouteRevision,
  RouteGeometry,
  RouteInstruction,
  ReplanReason,
  RouteSessionStatus,
} from "../../domain/entities/route-session.entity";
import { Coordinates } from "../../domain/value-objects";

function toJson<T>(val: T): any {
  return JSON.parse(JSON.stringify(val));
}

function isUniqueConstraintError(err: unknown): boolean {
  return (
    typeof err === "object" &&
    err !== null &&
    "code" in err &&
    (err as { code?: unknown }).code === "P2002"
  );
}

export class PrismaRouteSessionRepository implements IRouteSessionRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async createSession(data: SaveRouteSessionData): Promise<CreateRouteSessionResult> {
    const tenantId = data.tenantId || DEFAULT_TENANT_ID;
    const sessionData = {
      tenantId,
      deliveryId: data.deliveryId,
      provider: data.provider,
      profile: data.profile,
      originLat: data.originLat,
      originLng: data.originLng,
      destLat: data.destLat,
      destLng: data.destLng,
      distanceMeters: data.distanceMeters,
      durationSeconds: data.durationSeconds,
      geometry: toJson(data.geometry),
      instructions: data.instructions ? toJson(data.instructions) : undefined,
      routeHash: data.routeHash,
      currentRevision: 1,
      status: "active",
      revisions: {
        create: {
          tenantId,
          version: 1,
          provider: data.provider,
          profile: data.profile,
          geometry: toJson(data.geometry),
          distanceMeters: data.distanceMeters,
          durationSeconds: data.durationSeconds,
          instructions: data.instructions ? toJson(data.instructions) : undefined,
          reason: "INITIAL",
          processingTimeMs: null,
          cacheHit: data.cacheHit,
        },
      },
    };

    try {
      const record = await this.prisma.routeSession.create({
        data: sessionData,
        include: { revisions: true },
      });
      return { session: this.toSession(record), created: true };
    } catch (err) {
      if (!isUniqueConstraintError(err)) throw err;

      const existing = await this.prisma.routeSession.findFirst({
        where: { tenantId, deliveryId: data.deliveryId },
        include: { revisions: { where: { tenantId }, orderBy: { version: "asc" } } },
      });
      if (!existing) throw err;
      return { session: this.toSession(existing), created: false };
    }
  }

  async appendRevisionChecked(
    data: SaveRouteRevisionData,
    expectedVersion: number,
    expectedStatus: RouteSessionStatus,
  ): Promise<RouteRevision | null> {
    const tenantId = data.tenantId || DEFAULT_TENANT_ID;

    try {
      return await this.prisma.$transaction(async (tx) => {
        const session = await tx.routeSession.findFirst({
          where: {
            id: data.sessionId,
            tenantId,
            currentRevision: expectedVersion,
            status: expectedStatus,
          },
        });
        if (!session) return null;

        const previousRevision = await tx.routeRevision.findFirst({
          where: { sessionId: data.sessionId, tenantId, version: expectedVersion },
        });

        const record = await tx.routeRevision.create({
          data: {
            tenantId,
            sessionId: data.sessionId,
            version: data.version,
            previousRevisionId: previousRevision?.id ?? data.previousRevisionId ?? null,
            provider: data.provider,
            profile: data.profile,
            geometry: toJson(data.geometry),
            distanceMeters: data.distanceMeters,
            durationSeconds: data.durationSeconds,
            instructions: data.instructions ? toJson(data.instructions) : undefined,
            reason: data.reason,
            processingTimeMs: data.processingTimeMs,
            cacheHit: data.cacheHit,
          },
        });

        const bumped = await tx.routeSession.updateMany({
          where: {
            id: data.sessionId,
            tenantId,
            currentRevision: expectedVersion,
            status: expectedStatus,
          },
          data: { currentRevision: expectedVersion + 1 },
        });
        if (bumped.count !== 1) {
          throw new Error("Route session changed while appending revision");
        }

        return this.toRevision(record);
      });
    } catch (err) {
      if (isUniqueConstraintError(err)) return null;
      throw err;
    }
  }

  async findSessionById(id: string, tenantId: string = DEFAULT_TENANT_ID): Promise<RouteSession | null> {
    const record = await this.prisma.routeSession.findFirst({
      where: { id, tenantId },
      include: { revisions: { where: { tenantId }, orderBy: { version: "asc" } } },
    });
    return record ? this.toSession(record) : null;
  }

  async findSessionByDeliveryId(
    deliveryId: string,
    tenantId: string = DEFAULT_TENANT_ID,
  ): Promise<RouteSession | null> {
    const record = await this.prisma.routeSession.findFirst({
      where: { deliveryId, tenantId },
      orderBy: { createdAt: "desc" },
      include: { revisions: { where: { tenantId }, orderBy: { version: "asc" } } },
    });
    return record ? this.toSession(record) : null;
  }

  async updateSessionStatus(
    id: string,
    status: RouteSessionStatus,
    tenantId: string = DEFAULT_TENANT_ID,
  ): Promise<boolean> {
    const result = await this.prisma.routeSession.updateMany({
      where: { id, tenantId, status: "active" },
      data: { status },
    });
    return result.count === 1;
  }

  async findRevisionsBySessionId(
    sessionId: string,
    tenantId: string = DEFAULT_TENANT_ID,
    pagination?: { limit: number; offset: number },
  ): Promise<RouteRevision[]> {
    const records = await this.prisma.routeRevision.findMany({
      where: { sessionId, tenantId },
      orderBy: { version: "asc" },
      ...(pagination ? { skip: pagination.offset, take: pagination.limit } : {}),
    });
    return records.map((r: any) => this.toRevision(r));
  }

  async countRevisionsBySessionId(
    sessionId: string,
    tenantId: string = DEFAULT_TENANT_ID,
  ): Promise<number> {
    return this.prisma.routeRevision.count({ where: { sessionId, tenantId } });
  }

  private toSession(record: any): RouteSession {
    return new RouteSession(
      record.id,
      record.deliveryId,
      record.provider,
      record.profile,
      new Coordinates(record.originLat, record.originLng),
      new Coordinates(record.destLat, record.destLng),
      record.distanceMeters,
      record.durationSeconds,
      record.geometry as RouteGeometry,
      record.instructions as RouteInstruction[] | null,
      record.routeHash,
      record.currentRevision,
      record.status,
      record.createdAt,
      record.updatedAt,
      (record.revisions || []).map((r: any) => this.toRevision(r)),
    );
  }

  private toRevision(record: any): RouteRevision {
    return new RouteRevision(
      record.id,
      record.sessionId,
      record.version,
      record.provider,
      record.profile,
      record.geometry as RouteGeometry,
      record.distanceMeters,
      record.durationSeconds,
      record.instructions as RouteInstruction[] | null,
      record.reason as ReplanReason,
      record.processingTimeMs,
      record.cacheHit,
      record.createdAt,
      record.previousRevisionId,
    );
  }
}
