import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const poolSpy = vi.hoisted(() => vi.fn());

vi.mock("pg", () => ({
  Pool: class {
    constructor(options: unknown) {
      poolSpy(options);
    }
    on(): this {
      return this;
    }
    async end(): Promise<void> {}
  },
}));

const ENV_KEYS = [
  "NODE_ENV",
  "MAP_DATABASE_URL",
  "MAP_DATABASE_STATEMENT_TIMEOUT_MS",
  "MAP_IMPORT_BATCH_SIZE",
  "IMPORT_BATCH_SIZE",
  "MAP_IMPORT_MAX_CONCURRENCY",
  "IMPORT_MAX_CONCURRENCY",
];

function backupEnv(): Record<string, string | undefined> {
  return Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
}

function restoreEnv(backup: Record<string, string | undefined>): void {
  for (const key of ENV_KEYS) {
    const value = backup[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function makeRes(): any {
  return {
    statusCode: 200,
    body: undefined,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
    setHeader() {
      return this;
    },
  };
}

describe("Gazetteer Phase 6 — resource protection", () => {
  let envBackup: Record<string, string | undefined>;

  beforeEach(() => {
    envBackup = backupEnv();
    vi.resetModules();
    poolSpy.mockClear();
    process.env.MAP_DATABASE_URL = "postgresql://test:test@localhost:5432/isolated_rehearsal";
  });

  afterEach(() => {
    restoreEnv(envBackup);
    vi.resetModules();
  });

  it("passes a clamped statement timeout into the single shared pool", async () => {
    process.env.MAP_DATABASE_STATEMENT_TIMEOUT_MS = "999999";
    const { getSharedPrismaClient, closeDatabase } = await import(
      "../../src/infrastructure/database/prisma.factory"
    );

    getSharedPrismaClient();

    expect(poolSpy).toHaveBeenCalledTimes(1);
    expect(poolSpy.mock.calls[0][0]).toMatchObject({
      connectionString: process.env.MAP_DATABASE_URL,
      statement_timeout: 60000,
    });
    await closeDatabase();
  });

  it("uses a conservative default statement timeout when unset", async () => {
    delete process.env.MAP_DATABASE_STATEMENT_TIMEOUT_MS;
    const { config } = await import("../../src/infrastructure/config");
    expect(config.database.statementTimeoutMs).toBe(30000);
  });

  it("clamps low statement timeout values", async () => {
    process.env.MAP_DATABASE_STATEMENT_TIMEOUT_MS = "5";
    const { createSharedPoolOptions } = await import(
      "../../src/infrastructure/database/prisma.factory"
    );
    expect(createSharedPoolOptions().statement_timeout).toBe(1000);
  });

  it("prefers MAP_ imports config and clamps legacy fallbacks", async () => {
    process.env.IMPORT_BATCH_SIZE = "5000";
    process.env.IMPORT_MAX_CONCURRENCY = "99";
    delete process.env.MAP_IMPORT_BATCH_SIZE;
    delete process.env.MAP_IMPORT_MAX_CONCURRENCY;

    const legacy = await import("../../src/infrastructure/config");
    expect(legacy.config.import).toEqual({ batchSize: 1000, maxConcurrency: 8 });

    vi.resetModules();
    process.env.MAP_IMPORT_BATCH_SIZE = "12";
    process.env.MAP_IMPORT_MAX_CONCURRENCY = "4";
    const explicit = await import("../../src/infrastructure/config");
    expect(explicit.config.import).toEqual({ batchSize: 12, maxConcurrency: 4 });
  });

  it("uses the injected shared Prisma client without opening another pool", async () => {
    const { LocationIngestController } = await import(
      "../../src/presentation/controllers/location-ingest.controller"
    );
    const findMany = vi.fn(async () => []);
    const create = vi.fn(async () => ({ id: "created-place" }));
    const prisma = { place: { findMany, create } } as any;

    const controller = new LocationIngestController(prisma);
    const res = makeRes();
    let nextCalls = 0;
    await controller.ingest(
      {
        body: { name: "Bole", latitude: 9.01, longitude: 38.76 },
      } as any,
      res,
      () => { nextCalls++; },
    );

    expect(poolSpy).not.toHaveBeenCalled();
    expect(findMany).toHaveBeenCalledTimes(1);
    expect(create).toHaveBeenCalledTimes(1);
    expect(nextCalls).toBe(0);
    expect(res.statusCode).toBe(200);
  });
});
