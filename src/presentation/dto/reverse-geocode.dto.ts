import { z } from "zod";

import { config } from "../../infrastructure/config";
import type { HierarchyEvidenceMeta, VerifiedAdminLevel } from "../../domain/entities";

export const ReverseGeocodeQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radius: z.coerce.number().int().min(1).max(config.search.maxReverseRadius).optional().default(50),
});

export type ReverseGeocodeQueryDto = z.infer<typeof ReverseGeocodeQuerySchema>;

export interface ReverseGeocodeResponseDto {
  success: boolean;
  data: {
    address: {
      street?: string;
      building?: string;
      city?: string;
      subcity?: string;
      region?: string;
      country: string;
      postcode?: string;
      formatted: string;
    };
    nearbyPlaces?: Array<{
      id?: string;
      name: string;
      distance?: { value: number; unit: string };
    }>;
    adminLevels?: VerifiedAdminLevel[];
    hierarchy?: HierarchyEvidenceMeta;
    source: string;
    degraded: boolean;
  };
}
