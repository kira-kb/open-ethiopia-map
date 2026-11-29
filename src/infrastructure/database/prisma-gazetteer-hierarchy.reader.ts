import { PrismaClient } from "../../../node_modules/.prisma/map-client";

import type { VerifiedAdminLevel } from "../../domain/entities";
import type {
  HierarchyLookupOptions,
  IHierarchyReader,
  IPlaceRepository,
} from "../../domain/interfaces";
import { Coordinates } from "../../domain/value-objects";

const MAX_NEARBY_PLACES = 5;
const MAX_LINKED_PLACES = 3;
const MAX_LEVELS = 8;
const MAX_LEVEL_TEXT_LENGTH = 32;

type DbRow = Record<string, unknown>;

function text(value: unknown): string {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

function finiteNumber(value: unknown): number | undefined {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(parsed) ? parsed : undefined;
}

function normalizeLevel(value: unknown): string | undefined {
  const normalized = text(value).toLowerCase().replace(/[\s_-]+/g, "");
  if (!normalized) return undefined;
  return normalized.slice(0, MAX_LEVEL_TEXT_LENGTH);
}

function adminNameForLevel(level: string, location: DbRow): string {
  switch (level) {
    case "city":
      return text(location.city);
    case "subcity":
      return text(location.subcity);
    case "region":
      return text(location.region);
    default:
      return "";
  }
}

function distanceFrom(origin: Coordinates, row: DbRow): number | undefined {
  const latitude = finiteNumber(row.latitude);
  const longitude = finiteNumber(row.longitude);
  if (latitude === undefined || longitude === undefined) return undefined;
  try {
    return Math.round(origin.distanceTo(new Coordinates(latitude, longitude)));
  } catch {
    return undefined;
  }
}

/**
 * Reads verified gazetteer admin evidence through the existing Place.locationId
 * bridge. Raw SQL is used because the generated client predates the checked-in
 * gazetteer migration. This reader never writes, never infers a polygon, and
 * never emits an admin level without a verified, source-attributed record.
 */
export class PrismaGazetteerHierarchyReader implements IHierarchyReader {
  constructor(
    private readonly placeRepo: IPlaceRepository,
    private readonly prisma: PrismaClient,
  ) {}

  async findVerifiedAdminLevels(
    latitude: number,
    longitude: number,
    radiusMeters: number,
    options?: HierarchyLookupOptions,
  ): Promise<VerifiedAdminLevel[]> {
    const exactLocationId = text(options?.locationId);
    let locationIds: string[] = [];

    if (exactLocationId) {
      locationIds = [exactLocationId];
    } else {
      const places = await this.placeRepo.findNearby({
        latitude,
        longitude,
        radiusMeters,
        limit: MAX_NEARBY_PLACES,
      });
      for (const place of places) {
        const locationId = text(place.locationId);
        if (locationId && locationIds.length < MAX_LINKED_PLACES) locationIds.push(locationId);
      }
    }

    const uniqueLocationIds = [...new Set(locationIds)];
    if (uniqueLocationIds.length === 0) return [];

    const origin = new Coordinates(latitude, longitude);
    const levels = new Map<string, VerifiedAdminLevel>();

    const addLevel = (
      levelValue: unknown,
      nameValue: unknown,
      evidenceLocationId: unknown,
      evidenceSource: string,
      evidenceDistanceMeters?: number,
    ): void => {
      const level = normalizeLevel(levelValue);
      const name = text(nameValue);
      const locationId = text(evidenceLocationId);
      const source = text(evidenceSource);
      if (!level || !name || !locationId || !source) return;

      const key = `${locationId}:${level}:${name.toLowerCase()}`;
      if (levels.has(key)) return;
      levels.set(key, {
        level,
        name,
        source,
        verified: true,
        locationId,
        ...(evidenceDistanceMeters === undefined ? {} : { distanceMeters: evidenceDistanceMeters }),
      });
    };

    for (const locationId of uniqueLocationIds) {
      const locationRows = await this.prisma.$queryRawUnsafe<DbRow[]>(
        `SELECT * FROM "Location"
         WHERE "id" = $1 AND "verified" = true AND "isActive" = true
         LIMIT 1`,
        locationId,
      );
      const location = locationRows[0];
      if (!location) continue;

      // Provenance is mandatory. A verified flag alone is not an invented source label.
      const locationSource = text(location.verificationSource) || text(location.sourceDataset);
      if (!locationSource) continue;

      const evidenceLocationId = text(location.id) || locationId;
      const locationDistance = distanceFrom(origin, location);

      // Only source-provided admin name fields are used. A POI's name is never
      // promoted to an admin name just because its record carries an adminLevel.
      addLevel(
        text(location.adminLevel) || text(location.sourceAdminClassification),
        adminNameForLevel(
          normalizeLevel(text(location.adminLevel) || text(location.sourceAdminClassification)) || "",
          location,
        ),
        evidenceLocationId,
        locationSource,
        locationDistance,
      );
      addLevel("city", location.city, evidenceLocationId, locationSource, locationDistance);
      addLevel("subcity", location.subcity, evidenceLocationId, locationSource, locationDistance);
      addLevel("region", location.region, evidenceLocationId, locationSource, locationDistance);

      const edgeRows = await this.prisma.$queryRawUnsafe<DbRow[]>(
        `SELECT * FROM "LocationHierarchy"
         WHERE "locationId" = $1
           AND "isAuthoritative" = true
           AND ("validFrom" IS NULL OR "validFrom" <= NOW())
           AND ("validTo" IS NULL OR "validTo" > NOW())
         LIMIT 10`,
        evidenceLocationId,
      );

      for (const edge of edgeRows) {
        const parentRows = await this.prisma.$queryRawUnsafe<DbRow[]>(
          `SELECT * FROM "Location"
           WHERE "id" = $1 AND "verified" = true AND "isActive" = true
           LIMIT 1`,
          text(edge.parentId),
        );
        const parent = parentRows[0];
        if (!parent) continue;
        const parentSource = text(parent.verificationSource) || text(parent.sourceDataset);
        if (!parentSource) continue;

        addLevel(
          edge.levelType ||
            edge.sourceClassification ||
            parent.adminLevel ||
            parent.sourceAdminClassification,
          parent.name,
          parent.id,
          parentSource,
          distanceFrom(origin, parent),
        );
      }
    }

    return [...levels.values()].slice(0, MAX_LEVELS);
  }
}
