import { z } from "zod";

/** One bounded offset-pagination contract for list endpoints. */
export const PaginationQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).optional().default(20),
  offset: z.coerce.number().int().min(0).max(10000).optional().default(0),
});

export type PaginationQueryDto = z.infer<typeof PaginationQuerySchema>;

export interface PaginationMetaDto {
  total: number;
  limit: number;
  offset: number;
}
