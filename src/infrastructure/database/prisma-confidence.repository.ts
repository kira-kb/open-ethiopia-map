import { randomUUID } from "node:crypto";
import { PrismaClient } from "../../../node_modules/.prisma/map-client";
import {
  ILocationConfidenceRepository,
  ConfidenceEventApplication,
  ConfidenceApplicationResult,
} from "../../domain/entities/location-enrichment-repository.interface";
import {
  LocationConfidence,
  LocationConfidenceConstructor,
  ConfidenceLevel,
  ConfidenceEventState,
  applyConfidenceEvent,
  isStaleConfidenceEvent,
} from "../../domain/entities/location-confidence.entity";
import { Logger } from "../../domain/interfaces";
import { config } from "../config";
import { getSharedPrismaClient } from "./prisma.factory";

const ZERO_STATE: ConfidenceEventState = {
  successfulDeliveries: 0,
  failedDeliveries: 0,
  driverCorrections: 0,
  driverHelpRequests: 0,
  successfulFirstAttempt: 0,
  customerCorrections: 0,
  confirmationCount: 0,
  editCount: 0,
  confidenceScore: 0,
};

export class PrismaLocationConfidenceRepository implements ILocationConfidenceRepository {
  private readonly prisma: PrismaClient;

  constructor(private readonly logger: Logger, prisma?: PrismaClient) {
    this.prisma = prisma ?? getSharedPrismaClient();
  }

  async findByCoordHash(
    coordHash: string,
    tenantId: string = "default",
  ): Promise<LocationConfidence | null> {
    const row = await this.prisma.locationConfidence.findFirst({
      where: { coordHash, tenantId },
    });
    return row ? this.toEntity(row) : null;
  }

  async findByPlaceId(
    placeId: string,
    tenantId: string = "default",
  ): Promise<LocationConfidence | null> {
    const row = await this.prisma.locationConfidence.findFirst({
      where: { locationId: placeId, tenantId },
    });
    return row ? this.toEntity(row) : null;
  }

  async save(confidence: LocationConfidence, tenantId: string = "default"): Promise<LocationConfidence> {
    const row = await this.prisma.locationConfidence.upsert({
      where: {
        tenantId_coordHash: { tenantId, coordHash: confidence.coordHash },
      },
      create: {
        tenantId,
        locationId: confidence.locationId || undefined,
        coordHash: confidence.coordHash,
        successfulDeliveries: confidence.successfulDeliveries,
        failedDeliveries: confidence.failedDeliveries,
        driverCorrections: confidence.driverCorrections,
        driverHelpRequests: confidence.driverHelpRequests,
        successfulFirstAttempt: confidence.successfulFirstAttempt,
        customerCorrections: confidence.customerCorrections,
        confirmationCount: confidence.confirmationCount,
        editCount: confidence.editCount,
        confidenceScore: confidence.confidenceScore,
        confidenceLevel: confidence.confidenceLevel as any,
        confidenceReason: confidence.confidenceReason,
        lastSuccessfulDelivery: confidence.lastSuccessfulDelivery,
        lastConfirmedAt: confidence.lastConfirmedAt,
        lastEventAt: confidence.lastEventAt,
      },
      update: {
        successfulDeliveries: confidence.successfulDeliveries,
        failedDeliveries: confidence.failedDeliveries,
        driverCorrections: confidence.driverCorrections,
        driverHelpRequests: confidence.driverHelpRequests,
        successfulFirstAttempt: confidence.successfulFirstAttempt,
        customerCorrections: confidence.customerCorrections,
        confirmationCount: confidence.confirmationCount,
        editCount: confidence.editCount,
        confidenceScore: confidence.confidenceScore,
        confidenceLevel: confidence.confidenceLevel as any,
        confidenceReason: confidence.confidenceReason,
        lastSuccessfulDelivery: confidence.lastSuccessfulDelivery,
        lastConfirmedAt: confidence.lastConfirmedAt,
        lastEventAt: confidence.lastEventAt,
      },
    });

    this.logger.info("Location confidence saved to DB", { coordHash: row.coordHash, score: row.confidenceScore });
    return this.toEntity(row);
  }

  async upsertByCoordHash(
    coordHash: string,
    data: Partial<LocationConfidenceConstructor>,
    tenantId: string = "default",
  ): Promise<LocationConfidence> {
    const existing = await this.findByCoordHash(coordHash, tenantId);
    if (existing) {
      const updated = new LocationConfidence({
        ...existing,
        ...data,
        coordHash,
      });
      return this.save(updated, tenantId);
    }
    const created = new LocationConfidence({
      coordHash,
      ...data,
    });
    return this.save(created, tenantId);
  }

  /**
   * Applies one delivery event exactly once. The ledger INSERT is protected by
   * a unique tenant+eventId constraint; a transaction-scoped advisory lock
   * serializes different events targeting the same coordinate. A duplicate
   * event never reaches the confidence row, and failures roll back the ledger.
   */
  async applyDeliveryEvent(
    application: ConfidenceEventApplication,
  ): Promise<ConfidenceApplicationResult> {
    const tenantId = application.tenantId || "default";
    return this.prisma.$transaction(async (tx) => {
      const inserted = await tx.$executeRaw`
        INSERT INTO "ProcessedDeliveryEvent"
          ("id", "tenantId", "eventId", "type", "deliveryId", "coordHash",
           "locationId", "placeId", "occurredAt", "processedAt", "status", "attempts")
        VALUES
          (${randomUUID()}, ${tenantId}, ${application.eventId}, ${application.type},
           ${application.deliveryId}, ${application.coordHash}, ${application.locationId ?? null},
           ${application.placeId ?? null}, ${application.occurredAt}, ${new Date()}, 'PENDING', 1)
        ON CONFLICT ("tenantId", "eventId") DO NOTHING
      `;

      if (inserted === 0) {
        return {
          applied: false,
          duplicate: true,
          confidence: await this.findByCoordHash(application.coordHash, tenantId),
          outcome: "DUPLICATE" as const,
        };
      }

      await tx.$executeRaw`
        SELECT pg_advisory_xact_lock(hashtext(${tenantId} || ':' || ${application.coordHash}))
      `;

      const rows = await tx.$queryRaw<any[]>`
        SELECT * FROM "LocationConfidence"
        WHERE "tenantId" = ${tenantId} AND "coordHash" = ${application.coordHash}
        FOR UPDATE
      `;
      const current = rows.length ? this.toState(rows[0]) : ZERO_STATE;

      if (isStaleConfidenceEvent(current, application.occurredAt)) {
        await tx.$executeRaw`
          UPDATE "ProcessedDeliveryEvent"
          SET "status" = 'IGNORED_STALE'
          WHERE "tenantId" = ${tenantId} AND "eventId" = ${application.eventId}
        `;
        this.logger.warn("Stale delivery confidence event ignored", {
          tenantId,
          eventId: application.eventId,
          type: application.type,
          coordHash: application.coordHash,
          occurredAt: application.occurredAt.toISOString(),
          lastEventAt: current.lastEventAt?.toISOString(),
        });
        return {
          applied: false,
          duplicate: false,
          confidence: rows.length
            ? this.toEntity(rows[0])
            : new LocationConfidence({ coordHash: application.coordHash }),
          outcome: "STALE_EVENT_IGNORED" as const,
        };
      }

      const applied = applyConfidenceEvent(
        current,
        {
          type: application.type,
          firstAttempt: application.firstAttempt,
          occurredAt: application.occurredAt,
        },
        {
          minSamples: config.confidence.minSamples,
          halfLifeDays: config.confidence.halfLifeDays,
        },
      );

      const savedRows = await tx.$queryRaw<any[]>`
        INSERT INTO "LocationConfidence"
          ("id", "tenantId", "locationId", "coordHash",
           "successfulDeliveries", "failedDeliveries", "driverCorrections", "driverHelpRequests",
           "successfulFirstAttempt", "customerCorrections", "confirmationCount", "editCount",
           "confidenceScore", "confidenceLevel", "confidenceReason",
           "lastSuccessfulDelivery", "lastConfirmedAt", "lastEventAt", "lastUpdatedAt", "createdAt")
        VALUES
          (${randomUUID()}, ${tenantId}, ${application.locationId ?? null}, ${application.coordHash},
           ${applied.state.successfulDeliveries}, ${applied.state.failedDeliveries},
           ${applied.state.driverCorrections}, ${applied.state.driverHelpRequests},
           ${applied.state.successfulFirstAttempt}, ${applied.state.customerCorrections},
           ${applied.state.confirmationCount}, ${applied.state.editCount},
           ${applied.state.confidenceScore}, ${applied.confidenceLevel}::"ConfidenceLevel",
           ${applied.confidenceReason}, ${applied.lastSuccessfulDelivery ?? null},
           ${applied.lastConfirmedAt ?? null}, ${applied.state.lastEventAt ?? null}, NOW(), NOW())
        ON CONFLICT ("tenantId", "coordHash") DO UPDATE SET
          "locationId" = COALESCE(EXCLUDED."locationId", "LocationConfidence"."locationId"),
          "successfulDeliveries" = EXCLUDED."successfulDeliveries",
          "failedDeliveries" = EXCLUDED."failedDeliveries",
          "driverCorrections" = EXCLUDED."driverCorrections",
          "driverHelpRequests" = EXCLUDED."driverHelpRequests",
          "successfulFirstAttempt" = EXCLUDED."successfulFirstAttempt",
          "customerCorrections" = EXCLUDED."customerCorrections",
          "confirmationCount" = EXCLUDED."confirmationCount",
          "editCount" = EXCLUDED."editCount",
          "confidenceScore" = EXCLUDED."confidenceScore",
          "confidenceLevel" = EXCLUDED."confidenceLevel",
          "confidenceReason" = EXCLUDED."confidenceReason",
          "lastSuccessfulDelivery" = EXCLUDED."lastSuccessfulDelivery",
          "lastConfirmedAt" = EXCLUDED."lastConfirmedAt",
          "lastEventAt" = EXCLUDED."lastEventAt",
          "lastUpdatedAt" = NOW()
        RETURNING *
      `;

      await tx.$executeRaw`
        UPDATE "ProcessedDeliveryEvent"
        SET "status" = 'APPLIED'
        WHERE "tenantId" = ${tenantId} AND "eventId" = ${application.eventId}
      `;

      this.logger.info("Delivery confidence event applied", {
        tenantId,
        eventId: application.eventId,
        type: application.type,
        coordHash: application.coordHash,
      });
      return {
        applied: true,
        duplicate: false,
        confidence: this.toEntity(savedRows[0]),
        outcome: "APPLIED" as const,
      };
    });
  }

  private toState(row: any): ConfidenceEventState {
    return {
      successfulDeliveries: Number(row.successfulDeliveries || 0),
      failedDeliveries: Number(row.failedDeliveries || 0),
      driverCorrections: Number(row.driverCorrections || 0),
      driverHelpRequests: Number(row.driverHelpRequests || 0),
      successfulFirstAttempt: Number(row.successfulFirstAttempt || 0),
      customerCorrections: Number(row.customerCorrections || 0),
      confirmationCount: Number(row.confirmationCount || 0),
      editCount: Number(row.editCount || 0),
      confidenceScore: Number(row.confidenceScore || 0),
      lastEventAt: row.lastEventAt || undefined,
      lastSuccessfulDelivery: row.lastSuccessfulDelivery || undefined,
      lastConfirmedAt: row.lastConfirmedAt || undefined,
    };
  }

  private toEntity(row: any): LocationConfidence {
    return new LocationConfidence({
      id: row.id,
      locationId: row.locationId || undefined,
      coordHash: row.coordHash,
      successfulDeliveries: row.successfulDeliveries,
      failedDeliveries: row.failedDeliveries,
      driverCorrections: row.driverCorrections,
      driverHelpRequests: row.driverHelpRequests,
      successfulFirstAttempt: row.successfulFirstAttempt,
      customerCorrections: row.customerCorrections,
      confirmationCount: row.confirmationCount,
      editCount: row.editCount,
      confidenceScore: row.confidenceScore,
      confidenceLevel: row.confidenceLevel as ConfidenceLevel,
      confidenceReason: row.confidenceReason || "INITIAL",
      lastSuccessfulDelivery: row.lastSuccessfulDelivery || undefined,
      lastConfirmedAt: row.lastConfirmedAt || undefined,
      lastEventAt: row.lastEventAt || undefined,
      lastUpdatedAt: row.lastUpdatedAt,
      createdAt: row.createdAt,
    });
  }
}
