import { PrismaClient } from "../../../node_modules/.prisma/map-client";
import { ILocationEnrichmentRepository } from "../../domain/entities/location-enrichment-repository.interface";
import { LocationEnrichment } from "../../domain/entities/location-enrichment.entity";
import { Logger } from "../../domain/interfaces";
import { getSharedPrismaClient } from "./prisma.factory";

const DEFAULT_TENANT_ID = "default";

export class PrismaLocationEnrichmentRepository implements ILocationEnrichmentRepository {
  private readonly prisma: PrismaClient;

  constructor(private readonly logger: Logger, prisma?: PrismaClient) {
    this.prisma = prisma ?? getSharedPrismaClient();
  }

  async save(enr: LocationEnrichment, tenantId: string = DEFAULT_TENANT_ID): Promise<LocationEnrichment> {
    const row = await this.prisma.locationEnrichment.create({
      data: {
        tenantId,
        locationId: enr.locationId || undefined,
        userId: enr.userId || undefined,
        suggestedName: enr.suggestedName || undefined,
        finalName: enr.finalName,
        locationType: enr.locationType as any,
        extraDetails: enr.extraDetails as any,
        latitude: enr.latitude,
        longitude: enr.longitude,
        coordHash: enr.coordHash,
        savePlace: enr.savePlace,
        savedLabel: enr.savedLabel || undefined,
        sourceProvider: enr.sourceProvider || undefined,
      },
    });

    this.logger.info("Location enrichment persisted to database", { id: row.id, tenantId, coordHash: row.coordHash });

    return this.toEntity(row);
  }

  async findByCoordHash(
    coordHash: string,
    tenantId: string = DEFAULT_TENANT_ID,
  ): Promise<LocationEnrichment[]> {
    const rows = await this.prisma.locationEnrichment.findMany({
      where: { coordHash, tenantId },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((row) => this.toEntity(row));
  }

  async findByUser(
    userId: string,
    tenantId: string = DEFAULT_TENANT_ID,
  ): Promise<LocationEnrichment[]> {
    const rows = await this.prisma.locationEnrichment.findMany({
      where: { userId, tenantId },
      orderBy: { createdAt: "desc" },
    });
    return rows.map((row) => this.toEntity(row));
  }

  private toEntity(row: {
    id: string;
    locationId: string | null;
    userId: string | null;
    suggestedName: string | null;
    finalName: string;
    locationType: any;
    extraDetails: unknown;
    latitude: number;
    longitude: number;
    coordHash: string;
    savePlace: boolean;
    savedLabel: string | null;
    sourceProvider: string | null;
    createdAt: Date;
  }): LocationEnrichment {
    return new LocationEnrichment({
      id: row.id,
      locationId: row.locationId || undefined,
      userId: row.userId || undefined,
      suggestedName: row.suggestedName || undefined,
      finalName: row.finalName,
      locationType: row.locationType || undefined,
      extraDetails: row.extraDetails ? (row.extraDetails as any) : {},
      latitude: row.latitude,
      longitude: row.longitude,
      coordHash: row.coordHash,
      savePlace: row.savePlace,
      savedLabel: row.savedLabel || undefined,
      sourceProvider: row.sourceProvider || undefined,
      createdAt: row.createdAt,
    });
  }
}
