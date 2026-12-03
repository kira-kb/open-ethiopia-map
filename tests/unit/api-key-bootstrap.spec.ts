import crypto from "crypto";
import { describe, it, expect, beforeEach } from "vitest";
import { PrismaApiKeyRepository } from "../../src/infrastructure/database/prisma-api-key.repository";

/**
 * Minimal in-memory stand-in for the Prisma client. Only the calls used by
 * `ensureSecret` are implemented, which keeps this a true unit test of the
 * bootstrap/rotation behaviour rather than an integration test.
 */
interface FakeRow {
  id: string;
  tenantId: string;
  name: string;
  keyPrefix: string;
  keyHash: string;
  role: string;
  permissions: string[];
  rateLimit: number;
  allowedOrigins: string[];
  isActive: boolean;
  expiresAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  lastUsedAt: Date | null;
}

function hash(secret: string, salt: string): string {
  return crypto.createHash("sha256").update(`${salt}:${secret}`).digest("hex");
}

function storedHash(secret: string): string {
  const salt = "fixed-test-salt";
  return `${salt}:${hash(secret, salt)}`;
}

function fakePrisma(rows: FakeRow[]) {
  return {
    apiKey: {
      findUnique: async ({ where }: { where: { keyPrefix: string } }) =>
        rows.find((row) => row.keyPrefix === where.keyPrefix) ?? null,
      findFirst: async ({
        where,
      }: {
        where: { tenantId?: string; name?: string; role?: string };
      }) =>
        rows.find(
          (row) =>
            (where.tenantId === undefined || row.tenantId === where.tenantId) &&
            (where.name === undefined || row.name === where.name) &&
            (where.role === undefined || row.role === where.role),
        ) ?? null,
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<FakeRow>;
      }) => {
        const row = rows.find((candidate) => candidate.id === where.id);
        if (!row) throw new Error("row not found");
        Object.assign(row, data);
        return row;
      },
      create: async ({ data }: { data: Partial<FakeRow> }) => {
        const row: FakeRow = {
          id: `key_${rows.length + 1}`,
          tenantId: data.tenantId!,
          name: data.name!,
          keyPrefix: data.keyPrefix!,
          keyHash: data.keyHash!,
          role: data.role ?? "service",
          permissions: data.permissions ?? [],
          rateLimit: data.rateLimit ?? 600,
          allowedOrigins: data.allowedOrigins ?? ["*"],
          isActive: data.isActive ?? true,
          expiresAt: data.expiresAt ?? null,
          revokedAt: data.revokedAt ?? null,
          createdAt: new Date(),
          updatedAt: new Date(),
          lastUsedAt: null,
        };
        rows.push(row);
        return row;
      },
    },
    apiKeyAudit: {
      create: async () => ({}),
    },
  };
}

const TENANT = "packman";
const NAME = "PackMan internal service";

function repository(rows: FakeRow[]): PrismaApiKeyRepository {
  // The repository only uses the Prisma surface implemented above.
  return new PrismaApiKeyRepository(undefined, fakePrisma(rows) as never);
}

describe("PrismaApiKeyRepository.ensureSecret", () => {
  let rows: FakeRow[];

  beforeEach(() => {
    rows = [];
  });

  it("creates a service key with a hash instead of the plaintext secret", async () => {
    const repo = repository(rows);
    const secret = "sk_service_0123456789abcdef0123456789abcdef";

    const key = await repo.ensureSecret(secret, { tenantId: TENANT, name: NAME });

    expect(rows).toHaveLength(1);
    expect(rows[0].keyPrefix).toBe(secret.slice(0, 16));
    expect(rows[0].keyHash).not.toContain(secret);
    expect(rows[0].role).toBe("service");
    expect(rows[0].permissions).toContain("route:read");
    expect(rows[0].permissions).toContain("session:write");
    expect(key.keyPrefix).toBe(secret.slice(0, 16));
    expect(await repo.findBySecret(secret)).not.toBeNull();
  });

  it("is idempotent for the same secret", async () => {
    const repo = repository(rows);
    const secret = "sk_service_0123456789abcdef0123456789abcdef";

    const first = await repo.ensureSecret(secret, { tenantId: TENANT, name: NAME });
    const second = await repo.ensureSecret(secret, { tenantId: TENANT, name: NAME });

    expect(rows).toHaveLength(1);
    expect(second.id).toBe(first.id);
  });

  it("rotates the existing row when the env secret changes", async () => {
    const repo = repository(rows);
    const oldSecret = "sk_service_oldsecret0123456789abcdef";
    await repo.ensureSecret(oldSecret, { tenantId: TENANT, name: NAME });

    const newSecret = "sk_service_newsecret0123456789abcdef";
    const rotated = await repo.ensureSecret(newSecret, { tenantId: TENANT, name: NAME });

    expect(rows).toHaveLength(1);
    expect(rotated.keyPrefix).toBe(newSecret.slice(0, 16));
    expect(await repo.findBySecret(oldSecret)).toBeNull();
    expect(await repo.findBySecret(newSecret)).not.toBeNull();
  });

  it("reactivates a revoked bootstrap key", async () => {
    const repo = repository(rows);
    const secret = "sk_service_0123456789abcdef0123456789abcdef";
    await repo.ensureSecret(secret, { tenantId: TENANT, name: NAME });
    rows[0].isActive = false;
    rows[0].revokedAt = new Date();

    await repo.ensureSecret(secret, { tenantId: TENANT, name: NAME });

    expect(rows[0].isActive).toBe(true);
    expect(rows[0].revokedAt).toBeNull();
  });

  it("grants only browser-safe permissions and a higher rate limit to a public key", async () => {
    const repo = repository(rows);
    const secret = "pk_live_0123456789abcdef0123456789abcdef";

    const key = await repo.ensureSecret(secret, {
      tenantId: TENANT,
      name: "PackMan browser/mobile",
      role: "public",
    });

    expect(key.role).toBe("public");
    expect(key.hasPermission("search:read")).toBe(true);
    expect(key.hasPermission("poi:write")).toBe(false);
    expect(key.hasPermission("*")).toBe(false);
    expect(rows[0].rateLimit).toBe(6000);
  });

  it("grants first-party mobile permissions to an app key", async () => {
    const repo = repository(rows);
    const secret = "pk_app_0123456789abcdef0123456789abcdef";

    const key = await repo.ensureSecret(secret, {
      tenantId: TENANT,
      name: "PackMan mobile app",
      role: "app",
    });

    expect(key.role).toBe("app");
    expect(key.isAppKey()).toBe(true);
    expect(key.isServiceKey()).toBe(false);
    expect(key.canAccessPath("/api/v1/map/routes/session/abc", "GET")).toBe(true);
    expect(key.canAccessPath("/api/v1/map/routes/session/abc/replan", "POST")).toBe(true);
    expect(key.canAccessPath("/api/v1/map/saved-places", "GET")).toBe(true);
    expect(key.canAccessPath("/api/v1/map/location-enrichment", "POST")).toBe(true);
    // App keys must not inherit backend-only scopes.
    expect(key.canAccessPath("/api/v1/map/dispatch/nearby", "POST")).toBe(false);
    expect(key.canAccessPath("/api/v1/map/locations/ingest", "POST")).toBe(false);
    expect(rows[0].rateLimit).toBe(6000);
  });

  it("rejects secrets that are too short to be meaningful", async () => {
    const repo = repository(rows);
    await expect(repo.ensureSecret("short")).rejects.toThrow(/at least 16/);
    expect(rows).toHaveLength(0);
  });

  it("finds an existing row even when it was stored with a different hash", async () => {
    const repo = repository(rows);
    // Simulate a row provisioned before ensureSecret existed.
    rows.push({
      id: "key_legacy",
      tenantId: TENANT,
      name: NAME,
      keyPrefix: "sk_service_legacy",
      keyHash: storedHash("sk_service_legacyoldvalue0123456789"),
      role: "service",
      permissions: ["*"],
      rateLimit: 1200,
      allowedOrigins: ["*"],
      isActive: true,
      expiresAt: null,
      revokedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      lastUsedAt: null,
    });

    const secret = "sk_service_replacement0123456789abcdef";
    await repo.ensureSecret(secret, { tenantId: TENANT, name: NAME });

    expect(rows).toHaveLength(1);
    expect(rows[0].keyPrefix).toBe(secret.slice(0, 16));
  });
});
