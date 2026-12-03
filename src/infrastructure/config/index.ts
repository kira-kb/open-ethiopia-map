import dotenv from "dotenv";
import crypto from "crypto";
import path from "path";

dotenv.config({ path: path.resolve(__dirname, "../../../.env") });
dotenv.config({ path: path.resolve(__dirname, "../../.env") });

function env(key: string, fallback: string): string {
  return process.env[key] || fallback;
}

function envInt(key: string, fallback: number): number {
  const v = process.env[key];
  return v ? parseInt(v, 10) : fallback;
}

function envClampedInt(key: string, fallback: number, min: number, max: number): number {
  const parsed = envInt(key, fallback);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

function envFloat(key: string, fallback: number): number {
  const v = process.env[key];
  return v ? parseFloat(v) : fallback;
}

function envBool(key: string, fallback: boolean): boolean {
  const v = process.env[key];
  if (v === undefined || v === "") return fallback;
  return v.toLowerCase() === "true";
}

function envChoice<T extends string>(key: string, fallback: T, allowed: readonly T[]): T {
  const value = process.env[key]?.trim().toLowerCase();
  return allowed.find((candidate) => candidate === value) ?? fallback;
}

function envList(key: string): string[] {
  const v = process.env[key];
  if (!v) return [];
  return v
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export interface AuthConfig {
  requireApiKey: boolean;
  devBypass: boolean;
  bootstrapApiKey: string;
  bootstrapApiKeyName: string;
  bootstrapPublicKey: string;
  bootstrapPublicKeyName: string;
  bootstrapAppKey: string;
  bootstrapAppKeyName: string;
  bootstrapTenantId: string;
  adminTenantId: string;
  adminEmail: string;
  adminPasswordHash: string;
  adminPasswordSalt: string;
  adminJwtSecret: string;
  allowedOrigins: string[];
}

const telemetryBucketSeconds = envClampedInt("MAP_TELEMETRY_BUCKET_SECONDS", 600, 60, 3600);
const telemetryMaxSampleAgeSeconds = envClampedInt(
  "MAP_TELEMETRY_MAX_SAMPLE_AGE_SECONDS", 300, 30, 3600,
);
const telemetryFutureSkewSeconds = envClampedInt(
  "MAP_TELEMETRY_FUTURE_SKEW_SECONDS", 30, 0, 300,
);
// Retention must cover the bucket width plus the configured evidence freshness
// window; otherwise a still-fresh cell can expire before it is read.
const telemetryRetentionSeconds = Math.max(
  envClampedInt("MAP_TELEMETRY_RETENTION_SECONDS", 3600, 600, 86400),
  telemetryBucketSeconds + telemetryMaxSampleAgeSeconds + telemetryFutureSkewSeconds,
);

const geoAlertUsagePercent = envClampedInt("MAP_GEO_ARCHIVE_ALERT_USAGE_PERCENT", 80, 1, 99);
const geoRejectUsagePercent = Math.max(
  geoAlertUsagePercent + 1,
  envClampedInt("MAP_GEO_ARCHIVE_REJECT_USAGE_PERCENT", 90, 2, 100),
);
const geoSecondaryRoot = process.env.MAP_GEO_SECONDARY_ROOT?.trim();
const dbBackupRoot = process.env.MAP_DB_BACKUP_ROOT?.trim();
const dbRestoreRoot =
  process.env.MAP_DB_RESTORE_ROOT?.trim() ||
  dbBackupRoot ||
  path.resolve(process.cwd(), "data", "backups");
const dataBackupRoot =
  process.env.MAP_DATA_BACKUP_ROOT?.trim() || dbBackupRoot || path.resolve(process.cwd(), "data", "backups");
const dataRestoreRoot = process.env.MAP_DATA_RESTORE_ROOT?.trim() || dataBackupRoot;
const configuredDataBackupSources = envList("MAP_DATA_BACKUP_SOURCE_PATHS");
const defaultDataBackupSources = ["data/geo-archive", "data/tiles", "assets/sprites"];
const GIB = 1024 * 1024 * 1024;
const GEOFABRIK_ETHIOPIA_URL = "https://download.geofabrik.de/africa/ethiopia-latest.osm.pbf";
const legacyImportBatchSize = envClampedInt("IMPORT_BATCH_SIZE", 100, 1, 1000);
const importBatchSize = envClampedInt("MAP_IMPORT_BATCH_SIZE", legacyImportBatchSize, 1, 1000);
const legacyImportConcurrency = envClampedInt("IMPORT_MAX_CONCURRENCY", 3, 1, 8);
const importMaxConcurrency = envClampedInt(
  "MAP_IMPORT_MAX_CONCURRENCY", legacyImportConcurrency, 1, 8,
);

export const config = {
  server: {
    port: envInt("PORT", 8084),
    nodeEnv: env("NODE_ENV", "development"),
    // Number of reverse-proxy hops to trust for req.ip / X-Forwarded-For.
    // Set to 1 when the service runs behind the PackMan nginx gateway so
    // per-client rate limiting sees the real client address.
    trustProxyHops: envClampedInt("MAP_TRUST_PROXY_HOPS", 0, 0, 10),
  },

  database: {
    url: env("MAP_DATABASE_URL", "") || env("DATABASE_URL", ""),
    neonUrl: env("MAP_DATABASE_URL_UNPOOLED", "") || env("DATABASE_URL_UNPOOLED", ""),
    statementTimeoutMs: envClampedInt("MAP_DATABASE_STATEMENT_TIMEOUT_MS", 30000, 1000, 60000),
    idleTransactionTimeoutMs: envClampedInt(
      "MAP_DATABASE_IDLE_TRANSACTION_TIMEOUT_MS",
      30000,
      1000,
      300000,
    ),
    pool: {
      maxConnections: envClampedInt("MAP_DATABASE_POOL_MAX", 10, 1, 100),
      idleTimeoutMs: envClampedInt("MAP_DATABASE_POOL_IDLE_TIMEOUT_MS", 30000, 1000, 600000),
      connectionTimeoutMs: envClampedInt("MAP_DATABASE_POOL_CONNECTION_TIMEOUT_MS", 5000, 100, 60000),
    },
  },
  tiles: {
    cache: {
      enabled: envBool("MAP_TILE_CACHE_ENABLED", true),
      directory: env("MAP_TILE_CACHE_DIR", path.resolve(process.cwd(), "var", "cache", "tiles")),
      maxBytes: envClampedInt("MAP_TILE_CACHE_MAX_BYTES", 512 * 1024 * 1024, 1024 * 1024, 10 * 1024 * 1024 * 1024),
      maxFiles: envClampedInt("MAP_TILE_CACHE_MAX_FILES", 20000, 100, 500000),
      ttlSeconds: envClampedInt("MAP_TILE_CACHE_TTL_SECONDS", 86400, 60, 30 * 86400),
      maxObjectBytes: envClampedInt("MAP_TILE_CACHE_MAX_OBJECT_BYTES", 5 * 1024 * 1024, 1024, 50 * 1024 * 1024),
    },
    upstreamTimeoutMs: envClampedInt("MAP_TILE_UPSTREAM_TIMEOUT_MS", 6000, 500, 30000),
  },

  redis: {
    url: env("MAP_REDIS_URL", "redis://localhost:6379/1"),
    connectTimeoutMs: envClampedInt("MAP_REDIS_CONNECT_TIMEOUT_MS", 1500, 100, 30000),
    commandTimeoutMs: envClampedInt("MAP_REDIS_COMMAND_TIMEOUT_MS", 2000, 100, 30000),
    maxReconnectAttempts: envClampedInt("MAP_REDIS_MAX_RECONNECT_ATTEMPTS", 5, 1, 100),
    reconnectBaseDelayMs: envClampedInt("MAP_REDIS_RECONNECT_BASE_DELAY_MS", 200, 50, 5000),
    reconnectMaxDelayMs: envClampedInt("MAP_REDIS_RECONNECT_MAX_DELAY_MS", 5000, 100, 60000),
  },

  auth: {
    requireApiKey: envBool("MAP_REQUIRE_API_KEY", true),
    devBypass: envBool("MAP_DEV_AUTH_BYPASS", false),
    // A service key supplied by the deployment (for example PackMan) is
    // upserted at startup so callers do not need a separate provisioning step.
    bootstrapApiKey: env("MAP_BOOTSTRAP_API_KEY", ""),
    bootstrapApiKeyName: env("MAP_BOOTSTRAP_API_KEY_NAME", "PackMan internal service"),
    bootstrapPublicKey: env("MAP_BOOTSTRAP_PUBLIC_KEY", ""),
    bootstrapPublicKeyName: env("MAP_BOOTSTRAP_PUBLIC_KEY_NAME", "PackMan browser/mobile"),
    bootstrapAppKey: env("MAP_BOOTSTRAP_APP_KEY", ""),
    bootstrapAppKeyName: env("MAP_BOOTSTRAP_APP_KEY_NAME", "PackMan mobile app"),
    bootstrapTenantId: env("MAP_BOOTSTRAP_API_KEY_TENANT_ID", "packman"),
    adminTenantId: env("MAP_ADMIN_TENANT_ID", "admin"),
    adminEmail: env("MAP_ADMIN_EMAIL", ""),
    adminPasswordHash: env("MAP_ADMIN_PASSWORD_HASH", ""),
    adminPasswordSalt: env("MAP_ADMIN_PASSWORD_SALT", ""),
    adminJwtSecret: env("ADMIN_JWT_SECRET", ""),
    allowedOrigins: envList("ALLOWED_ORIGINS"),
  } satisfies AuthConfig,

  routeProvider: {
    primary: env("MAP_ROUTE_PROVIDER", "osrm"),
    fallback: env("MAP_ROUTE_PROVIDER_FALLBACK", "graphhopper"),
    osrm: {
      baseUrl: env("OSRM_BASE_URL", "http://localhost:5000"),
      timeoutMs: envInt("OSRM_TIMEOUT_MS", 5000),
      maxRoutePoints: envInt("OSRM_MAX_ROUTE_POINTS", 25),
      allowPublicFallback: env("OSRM_ALLOW_PUBLIC_FALLBACK", "false") === "true",
    },
    graphhopper: {
      baseUrl: env("GRAPHHOPPER_BASE_URL", "https://graphhopper.com/api/1"),
      apiKey: env("GRAPHHOPPER_API_KEY", ""),
      timeoutMs: envInt("GRAPHHOPPER_TIMEOUT_MS", 6000),
    },
  },

  geocodeProvider: {
    primary: env("MAP_GEOCODE_PROVIDER", "photon"),
    photon: {
      baseUrl: env("PHOTON_BASE_URL", "https://photon.komoot.io"),
      timeoutMs: envInt("PHOTON_TIMEOUT_MS", 3000),
    },
    nominatim: {
      baseUrl: env("NOMINATIM_BASE_URL", "https://nominatim.openstreetmap.org"),
    },
  },

  matrix: {
    maxCells: Math.max(1, envInt("MAP_MATRIX_MAX_CELLS", 1000)),
    ttlSeconds: Math.max(1, envInt("MAP_MATRIX_CACHE_TTL_SECONDS", 30)),
    maxChunkConcurrency: Math.max(1, envInt("MAP_MATRIX_MAX_CHUNK_CONCURRENCY", 4)),
  },

  telemetry: {
    cellPrecision: envClampedInt("MAP_TELEMETRY_CELL_PRECISION", 3, 1, 6),
    bucketSeconds: telemetryBucketSeconds,
    retentionSeconds: telemetryRetentionSeconds,
    maxSampleAgeSeconds: telemetryMaxSampleAgeSeconds,
    maxFutureSkewSeconds: telemetryFutureSkewSeconds,
    minSamplesForConsumer: envClampedInt("MAP_TELEMETRY_MIN_SAMPLES", 3, 1, 100),
    maxConsumerCells: envClampedInt("MAP_TELEMETRY_MAX_CONSUMER_CELLS", 25, 1, 100),
    baselineSpeedKmh: {
      driving: 45,
      bajaj: 30,
      cycling: 15,
      walking: 5,
      motorcycle: 40,
    } as Record<string, number>,
  },

  confidence: {
    minSamples: envClampedInt("MAP_CONFIDENCE_MIN_SAMPLES", 3, 1, 100),
    halfLifeDays: envClampedInt("MAP_CONFIDENCE_HALF_LIFE_DAYS", 30, 1, 365),
    maxEventAgeSeconds: envClampedInt("MAP_CONFIDENCE_MAX_EVENT_AGE_SECONDS", 2592000, 60, 31536000),
    maxFutureSkewSeconds: envClampedInt("MAP_CONFIDENCE_FUTURE_SKEW_SECONDS", 60, 0, 3600),
    streamBatchSize: envClampedInt("MAP_EVENT_STREAM_BATCH_SIZE", 20, 1, 100),
    streamBlockMs: envClampedInt("MAP_EVENT_STREAM_BLOCK_MS", 1000, 100, 10000),
    streamMaxIdleMs: envClampedInt("MAP_EVENT_STREAM_MAX_IDLE_MS", 30000, 1000, 600000),
    streamMaxAttempts: envClampedInt("MAP_EVENT_STREAM_MAX_ATTEMPTS", 5, 1, 20),
    consumerName: env("MAP_EVENT_CONSUMER_NAME", "map-service"),
  },

  eventRetention: {
    sweepIntervalMs: envClampedInt("MAP_EVENT_RETENTION_SWEEP_INTERVAL_MS", 60000, 1000, 3600000),
    batchSize: envClampedInt("MAP_EVENT_RETENTION_BATCH_SIZE", 500, 10, 5000),
    streamMaxAgeSeconds: envClampedInt("MAP_EVENT_STREAM_RETENTION_MAX_AGE_SECONDS", 604800, 3600, 2592000),
    streamMaxEntries: envClampedInt("MAP_EVENT_STREAM_RETENTION_MAX_ENTRIES", 50000, 100, 1000000),
    dlqMaxAgeSeconds: envClampedInt("MAP_EVENT_DLQ_RETENTION_MAX_AGE_SECONDS", 2592000, 3600, 31536000),
    dlqMaxEntries: envClampedInt("MAP_EVENT_DLQ_RETENTION_MAX_ENTRIES", 10000, 10, 200000),
  },

  geoArchive: {
    root: path.resolve(env("MAP_GEO_ARCHIVE_ROOT", path.resolve(process.cwd(), "data", "geo-archive"))),
    maxDatasetBytes: envClampedInt("MAP_GEO_ARCHIVE_MAX_DATASET_BYTES", 5 * GIB, 1024 * 1024, 100 * GIB),
    maxRootBytes: envClampedInt("MAP_GEO_ARCHIVE_MAX_ROOT_BYTES", 50 * GIB, GIB, 1000 * GIB),
    alertUsagePercent: geoAlertUsagePercent,
    rejectUsagePercent: geoRejectUsagePercent,
    downloadTimeoutMs: envClampedInt("MAP_GEO_ARCHIVE_DOWNLOAD_TIMEOUT_MS", 60000, 1000, 600000),
    maxDownloadAttempts: envClampedInt("MAP_GEO_ARCHIVE_DOWNLOAD_MAX_ATTEMPTS", 3, 1, 10),
    retryDelayMs: envClampedInt("MAP_GEO_ARCHIVE_DOWNLOAD_RETRY_DELAY_MS", 500, 0, 30000),
  },

  geoSecondary: {
    enabled: Boolean(geoSecondaryRoot),
    root: geoSecondaryRoot ? path.resolve(geoSecondaryRoot) : "",
  },

  dbBackup: {
    root: path.resolve(dbBackupRoot || path.resolve(process.cwd(), "data", "backups")),
    execute: envBool("MAP_DB_BACKUP_EXECUTE", false),
    databaseUrl: process.env.MAP_DB_BACKUP_DATABASE_URL?.trim() || "",
    label: env("MAP_DB_BACKUP_LABEL", "packman_maps"),
    timeoutMs: envClampedInt("MAP_DB_BACKUP_TIMEOUT_MS", 300000, 1000, 3600000),
  },

  dbRestore: {
    root: path.resolve(dbRestoreRoot),
    execute: envBool("MAP_DB_RESTORE_EXECUTE", false),
    confirmIsolated: envBool("MAP_DB_RESTORE_CONFIRM_ISOLATED", false),
    targetUrl: process.env.MAP_DB_RESTORE_DATABASE_URL?.trim() || "",
    minTables: envClampedInt("MAP_DB_RESTORE_MIN_TABLES", 1, 1, 100000),
    timeoutMs: envClampedInt("MAP_DB_RESTORE_TIMEOUT_MS", 600000, 1000, 3600000),
  },

  dataBackup: {
    root: path.resolve(dataBackupRoot),
    execute: envBool("MAP_DATA_BACKUP_EXECUTE", false),
    mode: envChoice("MAP_DATA_BACKUP_MODE", "docker", ["docker", "url"] as const),
    databaseUrl: process.env.MAP_DATA_BACKUP_DATABASE_URL?.trim() || "",
    label: env("MAP_DATA_BACKUP_LABEL", "packman_maps"),
    timeoutMs: envClampedInt("MAP_DATA_BACKUP_TIMEOUT_MS", 300000, 1000, 3600000),
    keep: envClampedInt("MAP_DATA_BACKUP_KEEP", 6, 1, 100),
    sources: configuredDataBackupSources.length
      ? configuredDataBackupSources
      : defaultDataBackupSources,
    copyTo: process.env.MAP_DATA_BACKUP_COPY_TO?.trim() || "",
  },

  dataRestore: {
    root: path.resolve(dataRestoreRoot),
    execute: envBool("MAP_DATA_RESTORE_EXECUTE", false),
    confirmFresh: envBool("MAP_DATA_RESTORE_CONFIRM_FRESH", false),
    allowReplace: envBool("MAP_DATA_RESTORE_ALLOW_REPLACE", false),
    mode: envChoice("MAP_DATA_RESTORE_MODE", "docker", ["docker", "url"] as const),
    databaseUrl: process.env.MAP_DATA_RESTORE_DATABASE_URL?.trim() || "",
    databaseName: process.env.MAP_DATA_RESTORE_DATABASE_NAME?.trim() || "",
    bundlePath: process.env.MAP_DATA_RESTORE_BUNDLE?.trim() || "",
    timeoutMs: envClampedInt("MAP_DATA_RESTORE_TIMEOUT_MS", 600000, 1000, 3600000),
    minTables: envClampedInt("MAP_DATA_RESTORE_MIN_TABLES", 1, 1, 100000),
    osrmVolume: env("MAP_DATA_RESTORE_OSRM_VOLUME", "open-ethiopia-map_osrm_data"),
    skipOsrm: envBool("MAP_DATA_RESTORE_SKIP_OSRM", false),
  },

  gazetteerSync: {
    snapshotRoot: path.resolve(
      env("MAP_GAZETTEER_SNAPSHOT_ROOT", path.resolve(dataBackupRoot, "db-sync")),
    ),
    snapshotExecute: envBool("MAP_GAZETTEER_SNAPSHOT_EXECUTE", false),
    snapshotLabel: env("MAP_GAZETTEER_SNAPSHOT_LABEL", "local-compose"),
    syncExecute: envBool("MAP_GAZETTEER_SYNC_EXECUTE", false),
    syncConfirmRemote: envBool("MAP_GAZETTEER_SYNC_CONFIRM_REMOTE", false),
    syncAllowLocalTarget: envBool("MAP_GAZETTEER_SYNC_ALLOW_LOCAL", false),
    syncTargetUrl: process.env.MAP_GAZETTEER_SYNC_DATABASE_URL?.trim() || "",
    syncTargetLabel: env("MAP_GAZETTEER_SYNC_TARGET_LABEL", "vercel-production"),
    syncStatementTimeoutMs: envClampedInt(
      "MAP_GAZETTEER_SYNC_STATEMENT_TIMEOUT_MS",
      600000,
      1000,
      3600000,
    ),
  },

  geoSources: {
    geofabrikEthiopia: {
      url: env("MAP_GEO_SOURCE_GEOFABRIK_ETHIOPIA_URL", GEOFABRIK_ETHIOPIA_URL),
    },
  },

  cache: {
    ttl: {
      route: envInt("MAP_CACHE_TTL_ROUTE", 3600),
      autocomplete: envInt("MAP_CACHE_TTL_AUTOCOMPLETE", 1800),
      // Partial/degraded autocomplete results are cached only long enough to
      // absorb a traffic burst; they must not pin a bad answer for 30 minutes.
      autocompleteDegraded: envInt("MAP_CACHE_TTL_AUTOCOMPLETE_DEGRADED", 30),
      autocompleteEmpty: envInt("MAP_CACHE_TTL_AUTOCOMPLETE_EMPTY", 60),
      reverse: envInt("MAP_CACHE_TTL_REVERSE", 86400),
      nearby: envInt("MAP_CACHE_TTL_NEARBY", 900),
      recommendation: envInt("MAP_CACHE_TTL_RECOMMENDATION", 604800),
    },
  },

  search: {
    rankingStrategy: env("SEARCH_RANKING_STRATEGY", "hybrid"),
    minQueryLength: envInt("AUTOCOMPLETE_MIN_QUERY_LENGTH", 2),
    defaultLimit: envInt("AUTOCOMPLETE_DEFAULT_LIMIT", 8),
    maxLimit: envInt("AUTOCOMPLETE_MAX_LIMIT", 25),
    confidenceThreshold: envFloat("AUTOCOMPLETE_CONFIDENCE_THRESHOLD", 0.85),
    // Sources run in parallel. Each one may consume at most this long, and the
    // whole request (local + provider fallback) is capped by totalBudgetMs so a
    // single slow upstream cannot hold the keystroke.
    sourceTimeoutMs: envClampedInt("AUTOCOMPLETE_SOURCE_TIMEOUT_MS", 500, 50, 5000),
    totalBudgetMs: envClampedInt("AUTOCOMPLETE_TOTAL_BUDGET_MS", 900, 100, 10000),
    // Skip the external geocoder once local sources already produced this many
    // results; it is a fallback, not a tax on every cold query.
    fallbackMinLocalResults: envInt("AUTOCOMPLETE_FALLBACK_MIN_LOCAL_RESULTS", 4),
    // Client-side cap on the gazetteer SQL query. The HTTP layer still races
    // the source timeout above; this protects the shared pg pool.
    queryTimeoutMs: envClampedInt("AUTOCOMPLETE_QUERY_TIMEOUT_MS", 1500, 100, 10000),
    reverseRadius: envInt("REVERSE_GEOCODE_DEFAULT_RADIUS", 50),
    maxNearbyRadius: envClampedInt("MAP_NEARBY_MAX_RADIUS", 5000, 50, 25000),
    maxReverseRadius: envClampedInt("MAP_REVERSE_MAX_RADIUS", 500, 50, 5000),
  },

  import: {
    batchSize: importBatchSize,
    maxConcurrency: importMaxConcurrency,
  },
};

// SHA-256 fingerprints of credentials exposed in earlier commits/docs.
// Storing fingerprints avoids re-publishing the raw revoked secrets while
// still preventing them from being reused through environment variables.
const COMPROMISED_VALUE_HASHES = new Set([
  "987492964c1c7b0a0a1d9c2b17876a40cea56480338d20a0ebb5badd17759d69",
  "595a8e40bcbac8e0189cd020e7d138b02d038d8c197943be366229bda778999f",
  "dc5354863e244f70f553aa22a3408c8005a694edc95d9e9e7580649e8825b394",
  "b45c9b0e06eabdaf9cbc14cdcbee25145446c0403cf3135dab0103d91bc703a2",
  "b6bc7b58510319a151d168ba3d5aecb3ac0a9708d06dd930f37fbc89b6cdc697",
  "6faf683e81f63f14860b22280a1e4f3e2eff8aca71e2cdd7be51756e34856ad7",
  "8907afb0cb06fdd7abd3710f1d199a0aaeafef195c02db32ed0b807286893fe8",
]);

export function isCompromisedSecret(value: string): boolean {
  if (!value) return false;
  return COMPROMISED_VALUE_HASHES.has(
    crypto.createHash("sha256").update(value).digest("hex"),
  );
}

function assertNotCompromised(name: string, value: string): void {
  if (isCompromisedSecret(value)) {
    throw new Error(`${name} uses a revoked/compromised value. Generate and configure a new secret.`);
  }
}

export function validateProductionConfig(): void {
  const isProduction = config.server.nodeEnv === "production";
  const auth = config.auth;

  if (isProduction && auth.devBypass) {
    throw new Error("MAP_DEV_AUTH_BYPASS cannot be enabled in production.");
  }
  if (isProduction && !auth.requireApiKey) {
    throw new Error("MAP_REQUIRE_API_KEY must be true in production.");
  }
  if (!config.database.url) {
    throw new Error("MAP_DATABASE_URL is required.");
  }

  assertNotCompromised("ADMIN_JWT_SECRET", auth.adminJwtSecret);
  assertNotCompromised("MAP_ADMIN_PASSWORD_HASH", auth.adminPasswordHash);
  assertNotCompromised("MAP_ADMIN_PASSWORD_SALT", auth.adminPasswordSalt);
  assertNotCompromised("MAP_BOOTSTRAP_API_KEY", auth.bootstrapApiKey);
  assertNotCompromised("MAP_BOOTSTRAP_PUBLIC_KEY", auth.bootstrapPublicKey);
  assertNotCompromised("MAP_BOOTSTRAP_APP_KEY", auth.bootstrapAppKey);

  if (auth.bootstrapApiKey && auth.bootstrapApiKey.length < 16) {
    throw new Error("MAP_BOOTSTRAP_API_KEY must be at least 16 characters.");
  }
  if (auth.bootstrapPublicKey && !auth.bootstrapPublicKey.startsWith("pk_")) {
    throw new Error("MAP_BOOTSTRAP_PUBLIC_KEY must start with pk_ so it is safe to ship to clients.");
  }
  if (auth.bootstrapAppKey && !auth.bootstrapAppKey.startsWith("pk_")) {
    throw new Error("MAP_BOOTSTRAP_APP_KEY must start with pk_ so it is safe to ship inside the app.");
  }

  if (isProduction) {
    if (!auth.adminEmail) throw new Error("MAP_ADMIN_EMAIL is required.");
    if (!auth.adminPasswordHash) throw new Error("MAP_ADMIN_PASSWORD_HASH is required.");
    if (!auth.adminPasswordSalt) throw new Error("MAP_ADMIN_PASSWORD_SALT is required.");
    if (auth.adminJwtSecret.length < 32) {
      throw new Error("ADMIN_JWT_SECRET must be at least 32 characters in production.");
    }
    if (auth.allowedOrigins.length === 0 || auth.allowedOrigins.includes("*")) {
      throw new Error("ALLOWED_ORIGINS must contain an explicit allowlist in production.");
    }
    const usesGraphHopper =
      config.routeProvider.primary === "graphhopper" ||
      config.routeProvider.fallback === "graphhopper";
    if (usesGraphHopper && !config.routeProvider.graphhopper.apiKey) {
      throw new Error("GRAPHHOPPER_API_KEY is required when GraphHopper is configured.");
    }
  }
}
