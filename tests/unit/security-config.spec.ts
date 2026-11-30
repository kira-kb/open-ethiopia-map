import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { createServer, Server } from "http";
import { AddressInfo } from "net";
import { createRateLimiter } from "../../src/presentation/middleware/rate-limiter";
import { corsOriginFor, helmetOptions } from "../../src/presentation/middleware/security";
import { createAdminGuard, AuthenticatedRequest } from "../../src/presentation/middleware/api-key-auth";
import { ApiKey } from "../../src/domain/entities/api-key.entity";
import { createRouter } from "../../src/presentation/router";
import { hashAdminPassword } from "../../src/application/services/admin-auth.service";

const ENV_KEYS = [
  "NODE_ENV",
  "MAP_DATABASE_URL",
  "MAP_ADMIN_EMAIL",
  "MAP_ADMIN_PASSWORD_HASH",
  "MAP_ADMIN_PASSWORD_SALT",
  "ADMIN_JWT_SECRET",
  "MAP_REQUIRE_API_KEY",
  "MAP_DEV_AUTH_BYPASS",
  "ALLOWED_ORIGINS",
  "GRAPHHOPPER_API_KEY",
  "MAP_ROUTE_PROVIDER",
  "MAP_ROUTE_PROVIDER_FALLBACK",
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

function setValidProductionEnv(): void {
  process.env.NODE_ENV = "production";
  process.env.MAP_DATABASE_URL = "postgresql://test:test@localhost:5432/test";
  process.env.MAP_ADMIN_EMAIL = "admin@example.com";
  process.env.MAP_ADMIN_PASSWORD_SALT = "unit-test-salt";
  process.env.MAP_ADMIN_PASSWORD_HASH = hashAdminPassword("unit-test-password", "unit-test-salt");
  process.env.ADMIN_JWT_SECRET = "unit-test-jwt-secret-with-at-least-32-chars";
  process.env.MAP_REQUIRE_API_KEY = "true";
  process.env.MAP_DEV_AUTH_BYPASS = "false";
  process.env.ALLOWED_ORIGINS = "https://app.example.com";
  process.env.GRAPHHOPPER_API_KEY = "unit-test-graphhopper-key";
}

function makeRes() {
  const res: any = {
    statusCode: 200,
    body: undefined,
    headers: {} as Record<string, string>,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: any) {
      this.body = body;
      return this;
    },
    setHeader(name: string, value: string) {
      this.headers[name] = value;
      return this;
    },
  };
  return res;
}

function makeReq(keyId: string, tenantId = "tenant-a") {
  return {
    apiKey: { id: keyId, rateLimit: 100 },
    tenantId,
    originalUrl: "/api/v1/map/route",
    ip: "127.0.0.1",
    socket: { remoteAddress: "127.0.0.1" },
    headers: {},
  } as unknown as AuthenticatedRequest;
}

describe("Production security configuration", () => {
  let envBackup: Record<string, string | undefined>;

  beforeEach(() => {
    envBackup = backupEnv();
    vi.resetModules();
    setValidProductionEnv();
  });

  afterEach(() => {
    restoreEnv(envBackup);
    vi.resetModules();
  });

  async function loadConfig() {
    return import("../../src/infrastructure/config");
  }

  it("accepts a correctly configured production environment", async () => {
    const { validateProductionConfig } = await loadConfig();
    expect(() => validateProductionConfig()).not.toThrow();
  });

  it("fails closed on insecure production settings", async () => {
    process.env.MAP_DEV_AUTH_BYPASS = "true";
    const bypass = await loadConfig();
    expect(() => bypass.validateProductionConfig()).toThrow(/MAP_DEV_AUTH_BYPASS/);

    vi.resetModules();
    setValidProductionEnv();
    process.env.MAP_REQUIRE_API_KEY = "false";
    const noKey = await loadConfig();
    expect(() => noKey.validateProductionConfig()).toThrow(/MAP_REQUIRE_API_KEY/);

    vi.resetModules();
    setValidProductionEnv();
    // config reloads .env, so an empty value is required, not delete.
    process.env.ALLOWED_ORIGINS = "";
    const noOrigins = await loadConfig();
    expect(() => noOrigins.validateProductionConfig()).toThrow(/ALLOWED_ORIGINS/);

    vi.resetModules();
    setValidProductionEnv();
    process.env.GRAPHHOPPER_API_KEY = "";
    process.env.MAP_ROUTE_PROVIDER = "graphhopper";
    const noProviderKey = await loadConfig();
    expect(() => noProviderKey.validateProductionConfig()).toThrow(/GRAPHHOPPER_API_KEY/);
  });

  it("keeps a generated secret out of the revoked-value denylist", async () => {
    const { isCompromisedSecret } = await loadConfig();
    expect(isCompromisedSecret("freshly_generated_unit_test_secret_123")).toBe(false);
    expect(isCompromisedSecret("")).toBe(false);
  });
});

describe("Security headers and CORS", () => {
  it("sets a restrictive CSP with no framing and no external scripts", () => {
    const options = helmetOptions() as any;
    const directives = options.contentSecurityPolicy.directives;
    expect(directives.defaultSrc).toEqual(["'self'"]);
    expect(directives.frameAncestors).toEqual(["'none'"]);
    expect(directives.objectSrc).toEqual(["'none'"]);
    expect(directives.scriptSrc).not.toContain("https:");
    expect(directives.workerSrc).toEqual(["'self'", "blob:"]);
    expect(directives.childSrc).toEqual(["'self'", "blob:"]);
  });

  it("denies all CORS origins in production unless explicitly allowed", () => {
    expect(corsOriginFor("production", [])).toBe(false);
    expect(corsOriginFor("production", ["https://app.example.com"])).toEqual([
      "https://app.example.com",
    ]);
    expect(corsOriginFor("development", [])).toBe("*");
  });
});

describe("Per-key and route-class rate limiting", () => {
  it("limits by authenticated key, tenant, and route class", async () => {
    const values = new Map<string, number>();
    const cache: any = {
      isAvailable: () => true,
      get: async (key: string) => values.get(key) ?? 0,
      set: async (key: string, value: number) => { values.set(key, value); },
    };
    const limiter = createRateLimiter(cache, {
      windowMs: 60000,
      max: (req) => (req.apiKey?.id === "key-a" ? 1 : 5),
      keyFn: (req) => `route:tenant:${req.tenantId}:key:${req.apiKey?.id}`,
    });

    const first = makeRes();
    let nextCount = 0;
    await limiter(makeReq("key-a"), first, () => { nextCount++; });
    expect(nextCount).toBe(1);

    const second = makeRes();
    await limiter(makeReq("key-a"), second, () => { nextCount++; });
    expect(second.statusCode).toBe(429);
    expect(nextCount).toBe(1);

    const otherTenant = makeRes();
    await limiter(makeReq("key-a", "tenant-b"), otherTenant, () => { nextCount++; });
    expect(nextCount).toBe(2);
    expect([...values.keys()]).toContain("ratelimit:route:tenant:tenant-a:key:key-a");
  });
});

describe("Admin-only POI routes", () => {
  let server: Server;
  let baseUrl: string;

  const okHandler = (_req: any, res: any) => res.status(200).json({ ok: true });
  const stubController: any = {
    plan: okHandler,
    search: okHandler,
    lookup: okHandler,
    check: okHandler,
    save: okHandler,
    create: okHandler,
    list: okHandler,
    update: okHandler,
    delete: okHandler,
    get: okHandler,
    getByDelivery: okHandler,
    replan: okHandler,
    close: okHandler,
    checkDeviation: okHandler,
    getHistory: okHandler,
    ingest: okHandler,
    serveStyle: okHandler,
    serveVector: okHandler,
    serve: okHandler,
    serveGlyphs: okHandler,
    serveSprite: okHandler,
    run: okHandler,
    status: okHandler,
    match: okHandler,
    compute: okHandler,
    findNearby: okHandler,
    login: okHandler,
    getMe: okHandler,
    listKeys: okHandler,
    createKey: okHandler,
    updateKey: okHandler,
    deleteKey: okHandler,
    rotateKey: okHandler,
    servePortalPage: okHandler,
    servePlaygroundPage: okHandler,
  };

  beforeEach(async () => {
    const app = express();
    app.use(express.json());

    const injectKey: express.RequestHandler = (req, _res, next) => {
      if (req.headers["x-api-key"] === "poi-writer") {
        (req as AuthenticatedRequest).apiKey = new ApiKey({
          id: "poi-key",
          tenantId: "tenant-a",
          name: "POI writer",
          keyPrefix: "sk_live_poi",
          keyHash: "unit:hash",
          role: "service",
          permissions: ["poi:write"],
          rateLimit: 100,
          allowedOrigins: ["*"],
          isActive: true,
          createdAt: new Date().toISOString(),
        });
      } else if (req.headers["x-api-key"] === "reader") {
        (req as AuthenticatedRequest).apiKey = new ApiKey({
          id: "reader-key",
          tenantId: "tenant-a",
          name: "Reader",
          keyPrefix: "sk_live_read",
          keyHash: "unit:hash",
          role: "service",
          permissions: ["search:read"],
          rateLimit: 100,
          allowedOrigins: ["*"],
          isActive: true,
          createdAt: new Date().toISOString(),
        });
      }
      next();
    };

    const adminAuth: express.RequestHandler = (req, res, next) => {
      if (req.headers["x-admin-token"] !== "signed-admin-token") {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }
      (req as AuthenticatedRequest).adminUser = { email: "admin@example.com", role: "admin" };
      next();
    };

    const router = createRouter(
      stubController,
      stubController,
      stubController,
      stubController,
      stubController,
      stubController,
      stubController,
      stubController,
      stubController,
      stubController,
      stubController,
      stubController,
      stubController,
      stubController,
      stubController,
      stubController,
      injectKey,
      adminAuth,
      undefined,
      createAdminGuard(),
    );
    app.use(router);

    server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const address = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("blocks unauthenticated and non-po writes, allows poi:write keys", async () => {
    for (const path of ["/api/v1/map/locations/ingest", "/api/v1/map/places/ingest", "/api/v1/map/scrapers/run"]) {
      const anonymous = await fetch(`${baseUrl}${path}`, { method: "POST" });
      expect(anonymous.status).toBe(403);

      const reader = await fetch(`${baseUrl}${path}`, {
        method: "POST",
        headers: { "x-api-key": "reader" },
      });
      expect(reader.status).toBe(403);

      const writer = await fetch(`${baseUrl}${path}`, {
        method: "POST",
        headers: { "x-api-key": "poi-writer" },
      });
      expect(writer.status).toBe(200);
    }
  });

  it("requires an admin session for admin API-key management", async () => {
    const anonymous = await fetch(`${baseUrl}/api/v1/admin/api-keys`);
    expect(anonymous.status).toBe(401);

    const authed = await fetch(`${baseUrl}/api/v1/admin/api-keys`, {
      headers: { "x-admin-token": "signed-admin-token" },
    });
    expect(authed.status).toBe(200);
  });
});
