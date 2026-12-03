import type { Pool } from "pg";

import type {
  GazetteerLocationRecord,
  IGazetteerLocationReader,
  SearchSourceQuery,
} from "../../domain/interfaces";
import { normalizeCoordinateBoundingBox } from "../../domain/value-objects";
import { config } from "../config";
import { getSharedPgPool } from "./prisma.factory";

interface GazetteerLocationRow {
  id: string;
  name: string;
  aliases: string[] | null;
  matched_alias: string | null;
  provider_identity: string | null;
  latitude: number | string;
  longitude: number | string;
  language: string | null;
  alias_language: string | null;
  location_type: string | null;
  category: string | null;
  city: string | null;
  region: string | null;
  formatted_address: string | null;
  verified: boolean;
  relevance: number | string;
}

const MAX_QUERY_LENGTH = 80;
const MAX_ALIASES_PER_RESULT = 8;
/**
 * Bound each branch of the name/alias candidate search so a two-character
 * query cannot hand an unbounded id set to the outer relevance query.
 */
const MAX_CANDIDATE_IDS = 1000;

function text(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

function finiteNumber(value: unknown): number | undefined {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(parsed) ? parsed : undefined;
}

function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}

/**
 * Read-only autocomplete access to the canonical Location family. Raw SQL is
 * used because generated clients may predate the checked-in gazetteer models.
 * Only source-provided names and aliases are returned; no translation or
 * inferred name is created.
 */
export class PgGazetteerLocationReader implements IGazetteerLocationReader {
  constructor(private readonly pool: Pool = getSharedPgPool()) {}

  async searchLocations(query: SearchSourceQuery): Promise<GazetteerLocationRecord[]> {
    const rawTerm = text(query.query);
    if (!rawTerm) return [];

    const term = escapeLike(rawTerm.toLowerCase().slice(0, MAX_QUERY_LENGTH));
    const parameters: unknown[] = [];
    const parameter = (value: unknown): string => {
      parameters.push(value);
      return `$${parameters.length}`;
    };

    const termParam = parameter(term);
    const prefixParam = parameter(`${term}%`);
    const containsParam = parameter(`%${term}%`);

    // Resolve candidate ids from the trigram-indexed name columns and the
    // trigram-indexed alias table before joining back to Location. The old
    // `matched.alias IS NOT NULL` predicate forced a per-row lateral scan over
    // the whole Location table, so no index could be used.
    let where = `
      AND l."id" IN (
        (
          SELECT candidate."id"
          FROM "Location" candidate
          WHERE (
            lower(candidate."name") LIKE ${prefixParam} ESCAPE '\\'
            OR lower(candidate."normalizedName") LIKE ${prefixParam} ESCAPE '\\'
            OR lower(candidate."name") LIKE ${containsParam} ESCAPE '\\'
            OR lower(candidate."normalizedName") LIKE ${containsParam} ESCAPE '\\'
          )
          -- Keep the best candidates when a broad query matches more than
          -- the id cap: exact first, then prefix, then the shortest name.
          ORDER BY
            (lower(candidate."name") = ${termParam}) DESC,
            (lower(candidate."name") LIKE ${prefixParam} ESCAPE '\\') DESC,
            length(candidate."name") ASC,
            candidate."name" ASC
          LIMIT ${MAX_CANDIDATE_IDS}
        )
        UNION
        (
          SELECT alias_candidate."locationId" AS "id"
          FROM "LocationAlias" alias_candidate
          WHERE (
            lower(alias_candidate."alias") LIKE ${prefixParam} ESCAPE '\\'
            OR lower(alias_candidate."normalizedAlias") LIKE ${prefixParam} ESCAPE '\\'
            OR lower(alias_candidate."alias") LIKE ${containsParam} ESCAPE '\\'
            OR lower(alias_candidate."normalizedAlias") LIKE ${containsParam} ESCAPE '\\'
          )
          ORDER BY
            (lower(alias_candidate."alias") = ${termParam}) DESC,
            (lower(alias_candidate."alias") LIKE ${prefixParam} ESCAPE '\\') DESC,
            length(alias_candidate."alias") ASC,
            alias_candidate."alias" ASC
          LIMIT ${MAX_CANDIDATE_IDS}
        )
      )`;

    const city = text(query.city);
    if (city) {
      const cityParam = parameter(city.toLowerCase());
      where += ` AND lower(COALESCE(l."city", '')) = ${cityParam}`;
    }

    const categories = (query.categories || [])
      .map(text)
      .filter((value): value is string => value !== undefined)
      .slice(0, 10)
      .map((value) => value.toLowerCase());
    if (categories.length > 0) {
      const categoryParam = parameter(categories);
      where += ` AND (
        lower(COALESCE(l."category", '')) = ANY(${categoryParam}::text[])
        OR lower(COALESCE(l."subcategory", '')) = ANY(${categoryParam}::text[])
      )`;
    }

    const bbox = normalizeCoordinateBoundingBox(query.bbox);
    if (bbox) {
      const minLatitude = parameter(bbox.minLatitude);
      const maxLatitude = parameter(bbox.maxLatitude);
      const minLongitude = parameter(bbox.minLongitude);
      const maxLongitude = parameter(bbox.maxLongitude);
      where += ` AND l."latitude" BETWEEN ${minLatitude} AND ${maxLatitude}`;
      where += ` AND l."longitude" BETWEEN ${minLongitude} AND ${maxLongitude}`;
    }

    const limit = Math.max(1, Math.min(query.limit || 25, 50));
    const limitParam = parameter(limit);

    const sql = `
      SELECT
        l."id" AS id,
        l."name" AS name,
        COALESCE((
          SELECT array_agg(alias_row.alias ORDER BY alias_row.alias)
          FROM (
            SELECT a."alias" AS alias
            FROM "LocationAlias" a
            WHERE a."locationId" = l."id"
            ORDER BY a."isPreferred" DESC, a."alias" ASC
            LIMIT ${MAX_ALIASES_PER_RESULT}
          ) alias_row
        ), '{}'::text[]) AS aliases,
        matched."alias" AS matched_alias,
        COALESCE((
          SELECT 'osm:' || pr."providerPlaceId"
          FROM "LocationProviderRecord" pr
          WHERE pr."locationId" = l."id"
            AND pr."source"::text = 'OPEN_STREET_MAP'
            AND pr."providerPlaceId" IS NOT NULL
          ORDER BY pr."importedAt" DESC NULLS LAST, pr."providerPlaceId"
          LIMIT 1
        ), '') AS provider_identity,
        l."latitude" AS latitude,
        l."longitude" AS longitude,
        l."primaryLanguage" AS language,
        matched."language" AS alias_language,
        l."locationType"::text AS location_type,
        l."category" AS category,
        l."city" AS city,
        l."region" AS region,
        l."formattedAddress" AS formatted_address,
        l."verified" AS verified,
        CASE
          WHEN lower(l."name") = ${termParam} THEN 1
          WHEN lower(l."name") LIKE ${prefixParam} ESCAPE '\\' THEN 0.95
          WHEN lower(l."normalizedName") = ${termParam} THEN 0.9
          WHEN lower(l."normalizedName") LIKE ${prefixParam} ESCAPE '\\' THEN 0.85
          WHEN matched.alias IS NOT NULL THEN 0.75
          WHEN lower(l."name") LIKE ${containsParam} ESCAPE '\\' THEN 0.6
          ELSE 0.5
        END AS relevance
      FROM "Location" l
      LEFT JOIN LATERAL (
        SELECT a."alias" AS alias, a."language" AS language
        FROM "LocationAlias" a
        WHERE a."locationId" = l."id"
          AND (
            lower(a."alias") LIKE ${prefixParam} ESCAPE '\\'
            OR lower(a."normalizedAlias") LIKE ${prefixParam} ESCAPE '\\'
            OR lower(a."alias") LIKE ${containsParam} ESCAPE '\\'
            OR lower(a."normalizedAlias") LIKE ${containsParam} ESCAPE '\\'
          )
        ORDER BY a."isPreferred" DESC, a."alias" ASC
        LIMIT 1
      ) matched ON TRUE
      WHERE l."isActive" = true
      ${where}
      ORDER BY relevance DESC, l."verified" DESC, l."name" ASC
      LIMIT ${limitParam}
    `;

    // `pg` accepts a per-query timeout even though the published type omits
    // it; this protects the shared pool from a pathological autocomplete scan.
    const result = await this.pool.query<GazetteerLocationRow>({
      text: sql,
      values: parameters,
      query_timeout: config.search.queryTimeoutMs,
    } as never);
    return result.rows
      .map((row): GazetteerLocationRecord | null => {
        const latitude = finiteNumber(row.latitude);
        const longitude = finiteNumber(row.longitude);
        const id = text(row.id);
        const name = text(row.name);
        if (latitude === undefined || longitude === undefined || !id || !name) return null;

        const city = text(row.city);
        const region = text(row.region);
        const formattedAddress = text(row.formatted_address);
        const relevance = finiteNumber(row.relevance) ?? 0.5;

        return {
          id,
          name,
          aliases: Array.isArray(row.aliases) ? row.aliases.map(text).filter((a): a is string => Boolean(a)) : [],
          ...(text(row.matched_alias) ? { matchedAlias: text(row.matched_alias) } : {}),
          ...(text(row.provider_identity) ? { providerIdentity: text(row.provider_identity) } : {}),
          latitude,
          longitude,
          ...(text(row.alias_language) || text(row.language)
            ? { language: (text(row.alias_language) || text(row.language)) as string }
            : {}),
          ...(text(row.location_type) ? { locationType: text(row.location_type) as string } : {}),
          ...(text(row.category) ? { category: text(row.category) as string } : {}),
          ...(city ? { city } : {}),
          ...(region ? { region } : {}),
          ...(formattedAddress || [city, region].filter(Boolean).join(", ")
            ? { address: formattedAddress || [city, region].filter(Boolean).join(", ") }
            : {}),
          verified: Boolean(row.verified),
          relevance: Math.max(0, Math.min(1, relevance)),
        };
      })
      .filter((record): record is GazetteerLocationRecord => record !== null);
  }
}
