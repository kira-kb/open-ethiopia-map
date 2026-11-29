import { z } from "zod";

import type { HierarchyEvidenceMeta, VerifiedAdminLevel } from "../../domain/entities";
import { config } from "../../infrastructure/config";

export const PlaceIdParamSchema = z.object({
  id: z
    .string()
    .min(1)
    .max(128)
    .regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/, "Invalid place id"),
});

export const PlaceHierarchyQuerySchema = z.object({
  radius: z.coerce
    .number()
    .int()
    .min(1)
    .max(config.search.maxReverseRadius)
    .optional()
    .default(50),
});

export type PlaceHierarchyQueryDto = z.infer<typeof PlaceHierarchyQuerySchema>;

export interface PlaceDetailsResponseDto {
  success: true;
  data: {
    place: {
      id: string;
      name: string;
      displayName?: string;
      officialName?: string;
      shortName?: string;
      aliases: string[];
      latitude: number;
      longitude: number;
      address: {
        street?: string;
        houseNumber?: string;
        building?: string;
        block?: string;
        floor?: string;
        unit?: string;
        district?: string;
        subcity?: string;
        city?: string;
        region?: string;
        country: string;
        postcode?: string;
        formatted: string;
      };
      category?: string;
      subcategory?: string;
      locationType?: string;
      source: string;
      sourceProvider?: string;
      verified: boolean;
      confidence: number;
      locationId?: string;
    };
    adminLevels?: VerifiedAdminLevel[];
  };
  meta?: HierarchyEvidenceMeta;
}

export interface PlaceHierarchyResponseDto {
  success: true;
  data: {
    placeId: string;
    latitude: number;
    longitude: number;
    radiusMeters: number;
    adminLevels: VerifiedAdminLevel[];
  };
  meta: HierarchyEvidenceMeta;
}
