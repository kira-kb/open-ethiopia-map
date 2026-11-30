import type {
  GazetteerRefineRules,
  GazetteerSnapshotManifest,
  GazetteerSyncTable,
} from "../entities/gazetteer-sync.entity";

export interface GazetteerExportRequest {
  table: GazetteerSyncTable;
  columns: readonly string[];
  outputPath: string;
  /** SELECT expression used to produce the CSV rows. */
  selectSql: string;
  countSql: string;
}

export interface GazetteerExportResult {
  rows: number;
  bytes: number;
  sha256: string;
}

export interface IGazetteerSnapshotGateway {
  /** Runs a read-only COPY ... TO STDOUT export against the configured local database. */
  exportCsv(request: GazetteerExportRequest): Promise<GazetteerExportResult>;
  countAll(): Promise<Record<GazetteerSyncTable, number>>;
}

export interface GazetteerSyncPreflight {
  host: string;
  database: string;
  migrations: number;
  counts: Record<GazetteerSyncTable, number>;
}

export interface GazetteerApplyRequest {
  manifest: GazetteerSnapshotManifest;
  snapshotDirectory: string;
  targetUrl: string;
  refineRules: GazetteerRefineRules;
  statementTimeoutMs: number;
}

export interface GazetteerApplyResult {
  stagedRows: Partial<Record<GazetteerSyncTable, number>>;
  afterRows: Partial<Record<GazetteerSyncTable, number>>;
}

export interface IGazetteerSyncGateway {
  preflight(targetUrl: string, tables: readonly GazetteerSyncTable[]): Promise<GazetteerSyncPreflight>;
  apply(request: GazetteerApplyRequest): Promise<GazetteerApplyResult>;
}
