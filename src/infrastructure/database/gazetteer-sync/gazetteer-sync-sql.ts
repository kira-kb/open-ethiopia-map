import {
  GAZETTEER_SYNC_TABLES,
  type GazetteerRefineRules,
  type GazetteerSnapshotManifest,
  type GazetteerSyncTable,
} from "../../../domain/entities/gazetteer-sync.entity";

export function quoteIdentifier(value: string): string {
  return `"${value.replace(/"/g, '""')}"`;
}

export function sqlLiteral(value: string): string {
  return `'${value.replace(/'/g, "''")}'`;
}

export function stagingTable(table: GazetteerSyncTable): string {
  return `gz_sync_${table}`;
}

export function quotedColumnList(columns: readonly string[]): string {
  return columns.map(quoteIdentifier).join(", ");
}

export function buildPlainSelectSql(table: GazetteerSyncTable, columns: readonly string[]): string {
  return `SELECT ${quotedColumnList(columns)} FROM ${quoteIdentifier(table)}`;
}

/**
 * Builds a read-only SELECT whose rows are the refined, deduplicated legacy
 * Place subset. Filtering only removes rows; no name is rewritten or added.
 */
export function buildRefinedPlaceSelectSql(rules: GazetteerRefineRules, columns: readonly string[]): string {
  const predicates: string[] = [
    `${quoteIdentifier("country")} = ${sqlLiteral(rules.country)}`,
    `${quoteIdentifier("latitude")} BETWEEN ${rules.minLatitude} AND ${rules.maxLatitude}`,
    `${quoteIdentifier("longitude")} BETWEEN ${rules.minLongitude} AND ${rules.maxLongitude}`,
    `length(btrim(${quoteIdentifier("normalizedName")})) >= ${rules.minNameLength}`,
    ...rules.rejectPatterns.map(
      (rule) => `${quoteIdentifier("normalizedName")} !~ ${sqlLiteral(rule.sqlPattern)}`,
    ),
  ];

  const selectedColumns = columns.map((column) => `s.${quoteIdentifier(column)}`).join(", ");
  return [
    `SELECT ${selectedColumns}`,
    "FROM (",
    `  SELECT p.*, row_number() OVER (`,
    `    PARTITION BY ${quoteIdentifier("normalizedName")}, round(${quoteIdentifier("latitude")}::numeric, 5), round(${quoteIdentifier("longitude")}::numeric, 5)`,
    `    ORDER BY ${rules.dedupe.orderBy}`,
    "  ) AS sync_row_number",
    `  FROM ${quoteIdentifier("Place")} p`,
    `  WHERE ${predicates.join(" AND ")}`,
    ") s",
    "WHERE s.sync_row_number = 1",
  ].join("\n");
}

function conflictTarget(table: GazetteerSyncTable): string {
  if (table === "LocationConfidence" || table === "LocationRecommendation") {
    return `(${quoteIdentifier("tenantId")}, ${quoteIdentifier("coordHash")})`;
  }
  return `(${quoteIdentifier("id")})`;
}

function shouldPreserveExisting(table: GazetteerSyncTable): boolean {
  return table === "LocationConfidence" || table === "LocationRecommendation";
}

export function buildUpsertSql(table: GazetteerSyncTable, columns: readonly string[]): string {
  const target = quoteIdentifier(table);
  const staged = quoteIdentifier(stagingTable(table));
  const selected = columns.map((column) => `${staged}.${quoteIdentifier(column)}`).join(", ");
  const action = shouldPreserveExisting(table)
    ? "DO NOTHING"
    : `DO UPDATE SET ${columns
        .filter((column) => column !== "id")
        .map((column) => `${quoteIdentifier(column)} = EXCLUDED.${quoteIdentifier(column)}`)
        .join(", ")}`;

  return [
    `INSERT INTO ${target} (${quotedColumnList(columns)})`,
    `SELECT ${selected} FROM ${staged}`,
    `ON CONFLICT ${conflictTarget(table)} ${action};`,
  ].join("\n");
}

export function buildCountSql(selectSql: string): string {
  return `SELECT count(*)::bigint FROM (${selectSql}) AS sync_count`;
}

export interface GazetteerSyncSqlParts {
  setupSql: string;
  copyCommand(table: GazetteerSyncTable): string;
  afterCopySql(table: GazetteerSyncTable): string;
  finalSql: string;
}

export function buildSyncSql(
  manifest: GazetteerSnapshotManifest,
  statementTimeoutMs: number,
): GazetteerSyncSqlParts {
  const setup: string[] = [
    "BEGIN;",
    `SET LOCAL statement_timeout = '${Math.max(1000, statementTimeoutMs)}ms';`,
  ];

  for (const table of GAZETTEER_SYNC_TABLES) {
    if (!manifest.tables.some((candidate) => candidate.table === table)) {
      throw new Error(`Manifest is missing table ${table}`);
    }
    setup.push(
      `CREATE TEMP TABLE ${quoteIdentifier(stagingTable(table))} (LIKE ${quoteIdentifier(table)}) ON COMMIT DROP;`,
    );
  }

  const copyCommand = (table: GazetteerSyncTable): string => {
    const entry = manifest.tables.find((candidate) => candidate.table === table);
    if (!entry) throw new Error(`Manifest is missing table ${table}`);
    return `COPY ${quoteIdentifier(stagingTable(table))} (${quotedColumnList(entry.columns)}) FROM STDIN WITH (FORMAT csv, HEADER true);\n`;
  };

  const afterCopySql = (table: GazetteerSyncTable): string => {
    const entry = manifest.tables.find((candidate) => candidate.table === table);
    if (!entry) throw new Error(`Manifest is missing table ${table}`);
    return [
      `\\.`,
      `SELECT 'sync:staged:${table}', count(*)::text FROM ${quoteIdentifier(stagingTable(table))};`,
      buildUpsertSql(table, entry.columns),
      "",
    ].join("\n");
  };

  const final: string[] = [];
  for (const table of GAZETTEER_SYNC_TABLES) {
    final.push(`SELECT 'sync:after:${table}', count(*)::text FROM ${quoteIdentifier(table)};`);
  }
  final.push("COMMIT;");

  return {
    setupSql: `${setup.join("\n")}\n`,
    copyCommand,
    afterCopySql,
    finalSql: `${final.join("\n")}\n`,
  };
}

export function parseSyncReportLine(line: string): { key: string; value: string } | null {
  const match = /^(sync:(?:staged|after):([^|]+))\|(.*)$/.exec(line.trim());
  if (!match) return null;
  return { key: match[1], value: match[3] };
}

/** psql ends COPY FROM STDIN at a line containing only `\.`. */
export function containsCopyTerminator(content: string): boolean {
  return /(^|\r?\n)\\\.(\r?\n|$)/.test(content);
}
