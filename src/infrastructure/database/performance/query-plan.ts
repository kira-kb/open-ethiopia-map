import { assertIsolatedPerformanceTarget } from "./isolation";

export const QUERY_PLAN_QUERY_LIMIT = 20;

export interface QueryPlanSpec {
  name: string;
  sql: string;
  params: unknown[];
}

/**
 * Representative shapes from PrismaPlaceRepository.search/findNearby/
 * findByCoordinates. These are plan probes, not data-modifying statements.
 */
export const QUERY_PLANS: QueryPlanSpec[] = [
  {
    name: "autocomplete_trigram_fulltext",
    sql: `EXPLAIN (ANALYZE false, BUFFERS false, FORMAT JSON)
      SELECT * FROM "Place"
      WHERE (
        lower(map_concat_ws(' ', COALESCE("displayName", ''), COALESCE("officialName", ''), COALESCE("normalizedName", ''), COALESCE("formattedAddress", ''), COALESCE("subcity", ''), COALESCE("city", ''))) LIKE $1
        OR lower(COALESCE("normalizedName", '')) LIKE $2
        OR to_tsvector('simple', map_concat_ws(' ', COALESCE("normalizedName", ''), COALESCE("displayName", ''), COALESCE("officialName", ''), COALESCE("subcity", ''))) @@ plainto_tsquery('simple', $3)
      )
      ORDER BY "recommendationConfidence" DESC, "confidence" DESC, "popularity" DESC
      LIMIT $4`,
    params: ["%bole%", "%bole%", "bole", QUERY_PLAN_QUERY_LIMIT],
  },
  {
    name: "nearby_haversine_bbox",
    sql: `EXPLAIN (ANALYZE false, BUFFERS false, FORMAT JSON)
      SELECT *,
        (6371000 * 2 * ASIN(SQRT(
          POWER(SIN(RADIANS("latitude" - $1) / 2), 2) +
          COS(RADIANS($1)) * COS(RADIANS("latitude")) *
          POWER(SIN(RADIANS("longitude" - $2) / 2), 2)
        ))) AS distance
      FROM "Place"
      WHERE "latitude" BETWEEN $3 AND $4
        AND "longitude" BETWEEN $5 AND $6
        AND (6371000 * 2 * ASIN(SQRT(
          POWER(SIN(RADIANS("latitude" - $1) / 2), 2) +
          COS(RADIANS($1)) * COS(RADIANS("latitude")) *
          POWER(SIN(RADIANS("longitude" - $2) / 2), 2)
        ))) <= $7
      ORDER BY distance ASC
      LIMIT $8`,
    params: [9.01, 38.76, 8.9982, 9.0218, 38.7466, 38.7734, 1000, QUERY_PLAN_QUERY_LIMIT],
  },
  {
    name: "reverse_geocode_bbox",
    sql: `EXPLAIN (ANALYZE false, BUFFERS false, FORMAT JSON)
      SELECT *,
        (6371000 * 2 * ASIN(SQRT(
          POWER(SIN(RADIANS("latitude" - $1) / 2), 2) +
          COS(RADIANS($1)) * COS(RADIANS("latitude")) *
          POWER(SIN(RADIANS("longitude" - $2) / 2), 2)
        ))) AS distance
      FROM "Place"
      WHERE "latitude" BETWEEN $3 AND $4
        AND "longitude" BETWEEN $5 AND $6
        AND (6371000 * 2 * ASIN(SQRT(
          POWER(SIN(RADIANS("latitude" - $1) / 2), 2) +
          COS(RADIANS($1)) * COS(RADIANS("latitude")) *
          POWER(SIN(RADIANS("longitude" - $2) / 2), 2)
        ))) <= $7
      ORDER BY distance ASC
      LIMIT 1`,
    params: [9.01, 38.76, 9.00955, 9.01045, 38.75944, 38.76056, 50],
  },
];

export interface QueryPlanRunInput {
  execute: boolean;
  confirmIsolated: boolean;
  targetUrl: string;
  protectedUrl: string;
}

export interface QueryPlanRunDecision {
  shouldExecute: boolean;
  reason: string;
}

export function resolveQueryPlanRun(input: QueryPlanRunInput): QueryPlanRunDecision {
  if (!input.execute) {
    return { shouldExecute: false, reason: "dry-run: no database connection or EXPLAIN executed" };
  }
  assertIsolatedPerformanceTarget({
    kind: "postgres",
    label: "Query-plan harness",
    targetUrl: input.targetUrl,
    protectedUrl: input.protectedUrl,
    confirmIsolated: input.confirmIsolated,
  });
  return { shouldExecute: true, reason: "explicit isolated execution gate enabled" };
}

export interface QueryPlanSummary {
  name: string;
  nodeTypes: string[];
  indexNames: string[];
  estimatedRows: number;
  totalCost: number;
}

function numberOrZero(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

export function summarizeExplainPlan(rows: unknown[]): QueryPlanSummary {
  const root = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
  const plan = root && typeof root === "object" && "Plan" in root
    ? (root as { Plan: Record<string, unknown> }).Plan
    : null;
  if (!plan || typeof plan !== "object") {
    return { name: "", nodeTypes: [], indexNames: [], estimatedRows: 0, totalCost: 0 };
  }

  const nodeTypes = new Set<string>();
  const indexNames = new Set<string>();
  const queue: Record<string, unknown>[] = [plan];
  while (queue.length > 0 && nodeTypes.size + indexNames.size < 100) {
    const node = queue.shift()!;
    if (typeof node["Node Type"] === "string") nodeTypes.add(node["Node Type"]);
    if (typeof node["Index Name"] === "string") indexNames.add(node["Index Name"]);
    const children = node["Plans"];
    if (Array.isArray(children)) {
      for (const child of children) {
        if (child && typeof child === "object") queue.push(child as Record<string, unknown>);
      }
    }
  }

  return {
    name: "",
    nodeTypes: [...nodeTypes].sort().slice(0, 20),
    indexNames: [...indexNames].sort().slice(0, 20),
    estimatedRows: numberOrZero(plan["Plan Rows"]),
    totalCost: numberOrZero(plan["Total Cost"]),
  };
}

export interface QueryPlanReport {
  schemaVersion: 1;
  status: "dry_run" | "executed";
  decision: QueryPlanRunDecision;
  target: "isolated-only";
  queries: Array<{ name: string; sql: string; params: unknown[] }>;
  plans: QueryPlanSummary[];
  notes: string[];
  generatedAt: string;
}

export function buildQueryPlanReport(
  decision: QueryPlanRunDecision,
  plans: QueryPlanSummary[],
  generatedAt: string,
): QueryPlanReport {
  return {
    schemaVersion: 1,
    status: decision.shouldExecute ? "executed" : "dry_run",
    decision,
    target: "isolated-only",
    queries: QUERY_PLANS.map((query) => ({
      name: query.name,
      sql: query.sql,
      params: query.params,
    })),
    plans: plans.slice(0, QUERY_PLANS.length),
    notes: [
      "EXPLAIN uses ANALYZE false; no statements are executed against application data.",
      "Production URLs are never accepted as harness targets.",
      "A plan is evidence for the inspected isolated target only, not a nationwide coverage claim.",
    ],
    generatedAt,
  };
}
