import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";

import { PrismaClient } from "../../generated/map-client";
import { Logger } from "../../domain/interfaces";
import { config } from "../config";

let pool: Pool | null = null;
let prisma: PrismaClient | null = null;
let poolErrorLogger: Logger | undefined;

function requireDatabaseUrl(): string {
  if (!config.database.url) {
    throw new Error("MAP_DATABASE_URL is required for PostgreSQL access.");
  }
  return config.database.url;
}

export function createSharedPoolOptions() {
  return {
    connectionString: requireDatabaseUrl(),
    max: config.database.pool.maxConnections,
    idleTimeoutMillis: config.database.pool.idleTimeoutMs,
    connectionTimeoutMillis: config.database.pool.connectionTimeoutMs,
    statement_timeout: config.database.statementTimeoutMs,
    idle_in_transaction_session_timeout: config.database.idleTransactionTimeoutMs,
  };
}

function getPool(): Pool {
  if (!pool) {
    pool = new Pool(createSharedPoolOptions());
    pool.on("error", (err) => {
      poolErrorLogger?.error("PostgreSQL pool error", { error: err.message });
    });
  }
  return pool;
}

/**
 * Configure the single PostgreSQL pool before repositories are constructed.
 * Calling this more than once only replaces the logger used for pool errors.
 */
export function configureDatabase(logger: Logger): void {
  poolErrorLogger = logger;
  getSharedPrismaClient();
}

/** One Prisma client and one explicit pg pool are shared by every repository. */
export function getSharedPrismaClient(): PrismaClient {
  if (!prisma) {
    prisma = new PrismaClient({
      adapter: new PrismaPg(getPool(), {
        disposeExternalPool: false,
        onPoolError: (err) => poolErrorLogger?.error("PostgreSQL pool error", { error: err.message }),
      }),
    });
  }
  return prisma;
}

export interface DatabasePingResult {
  healthy: boolean;
  latencyMs: number;
}

export async function pingDatabase(): Promise<DatabasePingResult> {
  const startedAt = performance.now();
  await getSharedPrismaClient().$queryRaw`SELECT 1`;
  return {
    healthy: true,
    latencyMs: Math.round(performance.now() - startedAt),
  };
}

/** Explicit shared pool access for raw-SQL infrastructure that predates or bypasses the generated client. */
export function getSharedPgPool(): Pool {
  return getPool();
}

/** Used on graceful shutdown and in isolated tests. */
export async function closeDatabase(): Promise<void> {
  if (prisma) {
    await prisma.$disconnect();
    prisma = null;
  }
  if (pool) {
    await pool.end();
    pool = null;
  }
}
