import { NextFunction, Request, Response } from "express";

import type { IHierarchyReader, IPlaceRepository } from "../../domain/interfaces";
import {
  HIERARCHY_EVIDENCE_META,
  type HierarchyEvidenceMeta,
  type Place,
  type VerifiedAdminLevel,
} from "../../domain/entities";
import {
  PlaceHierarchyQuerySchema,
  PlaceIdParamSchema,
  type PlaceDetailsResponseDto,
  type PlaceHierarchyResponseDto,
} from "../dto/place-details.dto";
import { errorResponse } from "../dto";

const DEFAULT_HIERARCHY_RADIUS_METERS = 50;

/**
 * Read-only gazetteer lookups by place ID. Global Place records have no tenant
 * column, so an authenticated tenant context is required but no client-supplied
 * tenant selector is accepted. These handlers never mutate selection counters
 * or call external providers.
 */
export class PlaceDetailsController {
  constructor(
    private readonly placeRepo: IPlaceRepository,
    private readonly hierarchyReader: IHierarchyReader,
  ) {}

  async getDetails(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!this.requireTenant(req, res)) return;
      const { id } = PlaceIdParamSchema.parse({ id: req.params.id });
      const place = await this.placeRepo.findById(id);
      if (!place) {
        res.status(404).json(errorResponse("NOT_FOUND", "Place not found"));
        return;
      }

      const hierarchy = await this.readHierarchyForPlace(place, DEFAULT_HIERARCHY_RADIUS_METERS);
      const address = place.address;
      const response: PlaceDetailsResponseDto = {
        success: true,
        data: {
          place: {
            id: place.id,
            name: place.name,
            displayName: place.displayName,
            officialName: place.officialName,
            shortName: place.shortName,
            aliases: place.aliases.slice(0, 20),
            latitude: place.latitude,
            longitude: place.longitude,
            address: {
              street: address.street,
              houseNumber: address.houseNumber,
              building: address.building,
              block: address.block,
              floor: address.floor,
              unit: address.unit,
              district: address.district,
              subcity: address.subcity,
              city: address.city,
              region: address.region,
              country: address.country,
              postcode: address.postalCode,
              formatted: address.formatted ?? "",
            },
            category: place.category,
            subcategory: place.subcategory,
            locationType: place.locationType,
            source: String(place.source),
            sourceProvider: place.sourceProvider,
            verified: place.verified,
            confidence: place.confidence,
            locationId: place.locationId,
          },
          adminLevels: hierarchy.adminLevels,
        },
        meta: hierarchy.meta,
      };
      res.json(response);
    } catch (err) {
      this.handleError(err, res, next, "Invalid place id");
    }
  }

  async getHierarchy(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!this.requireTenant(req, res)) return;
      const { id } = PlaceIdParamSchema.parse({ id: req.params.id });
      const parsed = PlaceHierarchyQuerySchema.parse(req.query);
      const place = await this.placeRepo.findById(id);
      if (!place) {
        res.status(404).json(errorResponse("NOT_FOUND", "Place not found"));
        return;
      }

      const hierarchy = await this.readHierarchyForPlace(place, parsed.radius);
      const response: PlaceHierarchyResponseDto = {
        success: true,
        data: {
          placeId: place.id,
          latitude: place.latitude,
          longitude: place.longitude,
          radiusMeters: parsed.radius,
          adminLevels: hierarchy.adminLevels,
        },
        meta: hierarchy.meta,
      };
      res.json(response);
    } catch (err) {
      this.handleError(err, res, next, "Invalid hierarchy query");
    }
  }

  private async readHierarchyForPlace(
    place: Place,
    radiusMeters: number,
  ): Promise<{ adminLevels: VerifiedAdminLevel[]; meta: HierarchyEvidenceMeta }> {
    if (!place.locationId) {
      return { adminLevels: [], meta: HIERARCHY_EVIDENCE_META.missing_link };
    }
    try {
      const adminLevels = await this.hierarchyReader.findVerifiedAdminLevels(
        place.latitude,
        place.longitude,
        radiusMeters,
        { locationId: place.locationId },
      );
      return {
        adminLevels,
        meta: adminLevels.length > 0 ? HIERARCHY_EVIDENCE_META.verified : HIERARCHY_EVIDENCE_META.none,
      };
    } catch {
      // Evidence lookup is optional read-only enrichment; never replace a failed
      // lookup with guessed admin levels or fail the whole place lookup.
      return { adminLevels: [], meta: HIERARCHY_EVIDENCE_META.unavailable };
    }
  }

  private requireTenant(req: Request, res: Response): boolean {
    const tenantId = (req as any).tenantId;
    if (typeof tenantId !== "string" || !tenantId) {
      res.status(401).json(
        errorResponse("UNAUTHORIZED", "Place lookups require an authenticated API key"),
      );
      return false;
    }
    return true;
  }

  private handleError(
    err: unknown,
    res: Response,
    next: NextFunction,
    validationMessage: string,
  ): void {
    if (err && typeof err === "object" && "issues" in err) {
      res.status(400).json(errorResponse("VALIDATION_ERROR", validationMessage, err));
      return;
    }
    next(err);
  }
}
