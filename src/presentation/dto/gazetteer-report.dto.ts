import { z } from "zod";

import { PaginationQuerySchema } from "./pagination.dto";

/**
 * Logical artifact identifiers only. Slashes, backslashes, traversal, and
 * path-like values are rejected before any filesystem helper is called.
 */
const SafeLogicalIdSchema = z
  .string()
  .min(1)
  .max(128)
  .regex(/^[A-Za-z0-9][A-Za-z0-9._-]*$/, "Invalid identifier")
  .refine((value) => !value.includes(".."), "Invalid identifier");

export const GazetteerImportReportQuerySchema = z.object({
  datasetId: SafeLogicalIdSchema,
  version: SafeLogicalIdSchema,
});

export type GazetteerImportReportQueryDto = z.infer<typeof GazetteerImportReportQuerySchema>;

export const GazetteerReconciliationReviewQuerySchema = PaginationQuerySchema.extend({
  inputName: SafeLogicalIdSchema,
  decision: z.enum(["linked", "review", "separate"]).optional().default("review"),
});

export type GazetteerReconciliationReviewQueryDto = z.infer<
  typeof GazetteerReconciliationReviewQuerySchema
>;
