import { randomUUID } from "crypto";
import type { Pool, PoolClient } from "pg";

import {
  normalizeGazetteerGeometry,
  normalizeGazetteerProviderSource,
} from "../../domain/entities/gazetteer-import.entity";
import type { GazetteerImportProvenance } from "../../domain/entities/gazetteer-import.entity";
import type {
  GazetteerImportSinkBatchInput,
  GazetteerImportSinkResult,
  IGazetteerImportSink,
} from "../../domain/interfaces/gazetteer-import-sink.interface";

/**
 * Applied import sink. It writes only rows that do not already exist for the
 * same provider object ID and source, so replay is skip-safe. Provider identity
 * comes from the candidate and is validated; candidates without an explicit
 * provider are treated as legacy OSM records. Every written row is tagged with
 * the import batch ID and provenance for bounded reversal.
 */
export class PgGazetteerImportSink implements IGazetteerImportSink {
  constructor(private readonly pool: Pool) {}

  async applyBatch(input: GazetteerImportSinkBatchInput): Promise<GazetteerImportSinkResult> {
    const client = await this.pool.connect();
    const result: GazetteerImportSinkResult = { inserted: 0, skipped: 0, failed: 0 };

    try {
      await client.query("BEGIN");
      for (const candidate of input.batch.candidates) {
        const provider = normalizeGazetteerProviderSource(candidate.provider);
        const geometry = normalizeGazetteerGeometry(
          candidate.geometry,
          candidate.latitude,
          candidate.longitude,
        );
        const representativePoint = candidate.representativePoint ?? {
          latitude: candidate.latitude,
          longitude: candidate.longitude,
          derivation: "source_point" as const,
        };

        const providerPlaceId = toProviderPlaceId(candidate);
        const existing = await client.query(
          `SELECT id FROM "LocationProviderRecord"
           WHERE source = $1::"PlaceSource" AND "providerPlaceId" = $2
           LIMIT 1`,
          [provider, providerPlaceId],
        );
        if (existing.rowCount && existing.rows[0]?.id) {
          result.skipped += 1;
          continue;
        }

        const locationId = randomUUID();
        await client.query(
          `INSERT INTO "Location" (
             id, name, "normalizedName", latitude, longitude, category,
             "countryCode", "isActive", verified, "importBatchId",
             "sourceDataset", "sourceDatasetVersion", "licenseRef", attribution,
             "lastUpdatedAt", "updatedAt"
           ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)`,
          [
            locationId,
            candidate.name,
            candidate.normalizedName,
            representativePoint.latitude,
            representativePoint.longitude,
            candidate.category ?? candidate.locationType ?? null,
            "ET",
            true,
            false,
            candidate.importBatchId,
            candidate.provenance.datasetId,
            candidate.provenance.version,
            candidate.provenance.license,
            candidate.provenance.attribution ?? null,
            new Date().toISOString(),
            new Date().toISOString(),
          ],
        );

        await client.query(
          `INSERT INTO "LocationProviderRecord" (
             id, "locationId", source, "providerPlaceId", "providerName",
             "originalName", "importBatchId", "datasetVersion", "sourceUrl",
             "licenseRef", attribution, "providerMetadata", "lastUpdatedAt"
           ) VALUES ($1, $2, $3::"PlaceSource", $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13)`,
          [
            randomUUID(),
            locationId,
            provider,
            providerPlaceId,
            candidate.provenance.source || provider,
            candidate.name,
            candidate.importBatchId,
            candidate.provenance.version,
            candidate.provenance.sourceUrl,
            candidate.provenance.license,
            candidate.provenance.attribution ?? null,
            JSON.stringify({
              sourceKey: candidate.sourceKey,
              duplicateKey: candidate.duplicateKey,
              provider,
              objectType: candidate.objectType,
              objectId: candidate.objectId,
              geometryType: geometry.type,
              representativePoint,
              tags: candidate.tags,
              provenance: candidate.provenance,
            }),
            new Date().toISOString(),
          ],
        );

        await insertAliases(client, locationId, candidate.sourceKey, candidate);
        await insertGeometry(client, locationId, candidate.importBatchId, geometry, candidate.provenance);
        result.inserted += 1;
      }
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`Applied gazetteer import batch failed; all writes in this batch were rolled back: ${message}`);
    } finally {
      client.release();
    }
  }
}

type Candidate = GazetteerImportSinkBatchInput["batch"]["candidates"][number];
type Geometry = ReturnType<typeof normalizeGazetteerGeometry>;

/**
 * OSM node, way and relation IDs are separate ID spaces and may overlap.
 * Legacy node rows use the bare ID; newer object types are namespaced so a way
 * `500` can never be mistaken for an already-imported node `500`. The raw ID
 * remains available in `providerMetadata.objectId`.
 */
function toProviderPlaceId(candidate: Candidate): string {
  return candidate.objectType === "node"
    ? candidate.objectId
    : `${candidate.objectType}:${candidate.objectId}`;
}

async function insertAliases(
  client: PoolClient,
  locationId: string,
  sourceKey: string,
  candidate: Candidate,
): Promise<void> {
  for (const name of candidate.names) {
    const existing = await client.query(
      `SELECT id FROM "LocationAlias"
       WHERE "locationId" = $1 AND alias = $2 AND source = $3 AND "sourceReference" = $4
       LIMIT 1`,
      [locationId, name.value, candidate.provenance.datasetId, sourceKey],
    );
    if (existing.rowCount && existing.rows[0]?.id) continue;

    await client.query(
      `INSERT INTO "LocationAlias" (
         id, "locationId", alias, "normalizedAlias", language, "nameType",
         "isPreferred", source, "sourceReference", verified
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        randomUUID(),
        locationId,
        name.value,
        name.normalizedValue,
        name.language ?? null,
        name.nameType,
        name.nameType === "primary",
        candidate.provenance.datasetId,
        sourceKey,
        false,
      ],
    );
  }
}

async function insertGeometry(
  client: PoolClient,
  locationId: string,
  importBatchId: string,
  geometry: Geometry,
  provenance: GazetteerImportProvenance,
): Promise<void> {
  const existing = await client.query(
    `SELECT id FROM "LocationGeometry" WHERE "locationId" = $1 AND "importBatchId" = $2 LIMIT 1`,
    [locationId, importBatchId],
  );
  if (existing.rowCount && existing.rows[0]?.id) return;

  await client.query(
    `INSERT INTO "LocationGeometry" (
       id, "locationId", "geometryType", coordinates, source, "importBatchId",
       "datasetVersion", "licenseRef", attribution
     ) VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9)`,
    [
      randomUUID(),
      locationId,
      geometry.type,
      JSON.stringify(geometry),
      provenance.datasetId,
      importBatchId,
      provenance.version,
      provenance.license,
      provenance.attribution ?? null,
    ],
  );
}
