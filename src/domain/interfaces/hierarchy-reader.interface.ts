import type { VerifiedAdminLevel } from "../entities";

/**
 * Optional exact-bridge selector. When provided, evidence is read only from
 * this verified Location id instead of inferring a record from nearby places.
 */
export interface HierarchyLookupOptions {
  locationId?: string;
}

/** Read-only, source-preserving admin evidence lookup. No writes or inference. */
export interface IHierarchyReader {
  findVerifiedAdminLevels(
    latitude: number,
    longitude: number,
    radiusMeters: number,
    options?: HierarchyLookupOptions,
  ): Promise<VerifiedAdminLevel[]>;
}
