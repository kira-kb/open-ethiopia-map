import { z } from "zod";

import { config } from "../../infrastructure/config";

export const NearbyQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radius: z.coerce.number().int().min(1).max(config.search.maxNearbyRadius).optional().default(500),
  category: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(50).optional().default(20),
});

export type NearbyQueryDto = z.infer<typeof NearbyQuerySchema>;

export interface NearbyResponseDto {
  success: boolean;
  data: {
    places: Array<{
      id?: string;
      name: string;
      latitude: number;
      longitude: number;
      city?: string;
      category?: string;
      source: string;
      distance: { value: number; unit: string };
    }>;
  };
  meta: { total: number; lang: "en" | "am" };
}
