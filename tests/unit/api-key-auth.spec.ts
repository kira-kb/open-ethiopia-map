import { describe, it, expect, beforeEach } from "vitest";
import {
  ApiKey,
  ApiKeyPermission,
  ApiKeyProps,
  ApiKeyRole,
  PUBLIC_KEY_PERMISSIONS,
  normalizeStoredPermissions,
} from "../../src/domain/entities/api-key.entity";
import {
  IApiKeyRepository,
  CreateApiKeyDto,
  UpdateApiKeyDto,
  CreateApiKeyResult,
  RotateApiKeyResult,
} from "../../src/domain/interfaces/api-key-repository.interface";
import { AdminAuthService, hashAdminPassword } from "../../src/application/services/admin-auth.service";
import {
  createApiKeyAuthMiddleware,
  createAdminAuthMiddleware,
  createAdminGuard,
  AuthenticatedRequest,
} from "../../src/presentation/middleware/api-key-auth";
import { AdminPortalController } from "../../src/presentation/controllers/admin-portal.controller";

function keyProps(overrides: Partial<ApiKeyProps> = {}): ApiKeyProps {
  return {
    id: "key_test",
    tenantId: "tenant-a",
    name: "Test key",
    keyPrefix: "sk_live_test1234",
    keyHash: "salt:hash",
    role: "service",
    permissions: ["*"],
    rateLimit: 600,
    allowedOrigins: ["*"],
    isActive: true,
    expiresAt: null,
    revokedAt: null,
    createdAt: new Date().toISOString(),
    lastUsedAt: null,
    ...overrides,
  };
}

class FakeKeyRepository implements IApiKeyRepository {
  readonly usage: Array<{ id: string; context: any }> = [];
  readonly updates: Array<{ id: string; dto: UpdateApiKeyDto; actor?: string }> = [];
  private secrets = new Map<string, string>();
  private keys = new Map<string, ApiKey>();

  add(key: ApiKey, secret: string): void {
    this.keys.set(key.id, key);
    this.secrets.set(secret, key.id);
  }

  rotateSecret(id: string, oldSecret: string, newSecret: string): void {
    this.secrets.delete(oldSecret);
    this.secrets.set(newSecret, id);
  }

  async findBySecret(secret: string): Promise<ApiKey | null> {
    const id = this.secrets.get(secret);
    return id ? this.keys.get(id) || null : null;
  }

  async findByPrefix(keyPrefix: string): Promise<ApiKey | null> {
    return [...this.keys.values()].find((k) => k.keyPrefix === keyPrefix) || null;
  }

  async findById(id: string): Promise<ApiKey | null> {
    return this.keys.get(id) || null;
  }

  async listAll(): Promise<ApiKey[]> {
    return [...this.keys.values()];
  }

  async ensureSecret(_secret: string): Promise<ApiKey> {
    throw new Error("not used");
  }

  async create(_dto: CreateApiKeyDto): Promise<CreateApiKeyResult> {
    throw new Error("not used");
  }

  async update(id: string, dto: UpdateApiKeyDto, actor?: string): Promise<ApiKey | null> {
    this.updates.push({ id, dto, actor });
    const key = this.keys.get(id);
    if (!key) return null;
    if (dto.name !== undefined) key.name = dto.name;
    if (dto.rateLimit !== undefined) key.rateLimit = dto.rateLimit;
    if (dto.allowedOrigins !== undefined) key.allowedOrigins = dto.allowedOrigins;
    if (dto.permissions !== undefined) key.permissions = dto.permissions;
    if (dto.isActive !== undefined) key.isActive = dto.isActive;
    return key;
  }

  async revoke(id: string): Promise<boolean> {
    const key = this.keys.get(id);
    if (!key) return false;
    key.isActive = false;
    return true;
  }

  async rotate(_id: string): Promise<RotateApiKeyResult | null> {
    return null;
  }

  async recordUsage(id: string, context: any): Promise<void> {
    this.usage.push({ id, context });
  }
}

interface MockResponse {
  statusCode: number;
  body: any;
  headers: Record<string, string>;
  status(code: number): MockResponse;
  json(body: any): MockResponse;
  setHeader(name: string, value: string): MockResponse;
  on(event: string, cb: () => void): MockResponse;
  emit(event: string): void;
}

function makeRes(): MockResponse {
  const listeners = new Map<string, Array<() => void>>();
  const res: MockResponse = {
    statusCode: 200,
    body: undefined,
    headers: {},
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
    on(event: string, cb: () => void) {
      listeners.set(event, [...(listeners.get(event) || []), cb]);
      return this;
    },
    emit(event: string) {
      for (const cb of listeners.get(event) || []) cb();
    },
  };
  return res;
}

function makeReq(
  path: string,
  options: {
    method?: string;
    headers?: Record<string, string>;
    query?: Record<string, string>;
  } = {},
): AuthenticatedRequest {
  return {
    method: options.method || "GET",
    path,
    originalUrl: path,
    headers: options.headers || {},
    query: options.query || {},
    ip: "127.0.0.1",
    socket: { remoteAddress: "127.0.0.1" },
  } as unknown as AuthenticatedRequest;
}

async function runMiddleware(
  middleware: ReturnType<typeof createApiKeyAuthMiddleware>,
  req: AuthenticatedRequest,
  res: MockResponse,
): Promise<boolean> {
  let nextCalled = false;
  await middleware(req, res as any, () => {
    nextCalled = true;
  });
  return nextCalled;
}

describe("public key permission normalization", () => {
  it("upgrades the legacy default pair to the current browser-safe scopes", () => {
    expect(
      normalizeStoredPermissions("public", ["search:read", "tiles:read"]).sort(),
    ).toEqual(Array.from(PUBLIC_KEY_PERMISSIONS).sort());
  });

  it("preserves an explicitly customized public key permission list", () => {
    expect(normalizeStoredPermissions("public", ["tiles:read"])).toEqual(["tiles:read"]);
    expect(
      normalizeStoredPermissions("public", [
        "search:read",
        "tiles:read",
        "saved-places:write",
      ]),
    ).toEqual(["search:read", "tiles:read", "saved-places:write"]);
  });

  it("does not rewrite service key permissions", () => {
    expect(
      normalizeStoredPermissions("service", ["search:read", "tiles:read"]),
    ).toEqual(["search:read", "tiles:read"]);
  });
});

describe("API key permissions and authentication", () => {
  it("grants service keys only configured permissions, not implicit full access", () => {
    const service = new ApiKey(keyProps({ permissions: ["route:write", "session:read"] }));
    expect(service.canAccessPath("/api/v1/map/route", "POST")).toBe(true);
    expect(service.canAccessPath("/api/v1/map/saved-places", "POST")).toBe(false);
    expect(service.canAccessPath("/api/v1/map/traffic/telemetry", "POST")).toBe(false);
  });

  it("restricts public keys to browser-safe compute and read endpoints", () => {
    const publicKey = new ApiKey(
      keyProps({
        role: "public",
        permissions: ["search:read", "tiles:read", "route:read", "route:write", "matrix:read"],
      }),
    );
    expect(publicKey.canAccessPath("/api/v1/map/tiles/vector/1/2/3.pbf", "GET")).toBe(true);
    expect(publicKey.canAccessPath("/api/v1/map/sprites/poi@2x.png", "GET")).toBe(true);
    expect(publicKey.canAccessPath("/api/v1/map/autocomplete", "GET")).toBe(true);
    expect(publicKey.canAccessPath("/api/v1/map/route", "POST")).toBe(true);
    expect(publicKey.canAccessPath("/api/v1/map/matrix", "POST")).toBe(true);
    expect(publicKey.canAccessPath("/api/v1/map/saved-places", "GET")).toBe(false);
    expect(publicKey.canAccessPath("/api/v1/map/locations/ingest", "POST")).toBe(false);

    const overPrivileged = new ApiKey(
      keyProps({ role: "public", permissions: ["saved-places:write", "session:write"] }),
    );
    expect(overPrivileged.canAccessPath("/api/v1/map/saved-places", "POST")).toBe(false);
    expect(overPrivileged.canAccessPath("/api/v1/map/routes/create", "POST")).toBe(false);
    expect(overPrivileged.canAccessPath("/api/v1/map/matrix", "POST")).toBe(false);
  });

  it("rejects expired, revoked, and inactive keys", () => {
    const expired = new ApiKey(keyProps({
      expiresAt: new Date(Date.now() - 1000).toISOString(),
    }));
    const revoked = new ApiKey(keyProps({ revokedAt: new Date().toISOString() }));
    const inactive = new ApiKey(keyProps({ isActive: false }));

    expect(expired.isUsable()).toBe(false);
    expect(revoked.isUsable()).toBe(false);
    expect(inactive.isUsable()).toBe(false);
    expect(expired.canAccessPath("/api/v1/map/route", "POST")).toBe(false);
  });

  it("requires poi:write for POI mutation and scraper execution", () => {
    const service = new ApiKey(keyProps({ permissions: ["route:write"] }));
    const poiWriter = new ApiKey(
      keyProps({ permissions: ["poi:write"] }),
    );

    expect(service.canAccessPath("/api/v1/map/locations/ingest", "POST")).toBe(false);
    expect(service.canAccessPath("/api/v1/map/scrapers/run", "POST")).toBe(false);
    expect(poiWriter.canAccessPath("/api/v1/map/locations/ingest", "POST")).toBe(true);
    expect(poiWriter.canAccessPath("/api/v1/map/scrapers/run", "POST")).toBe(true);
  });
});

describe("API key middleware", () => {
  let repo: FakeKeyRepository;
  let middleware: ReturnType<typeof createApiKeyAuthMiddleware>;

  beforeEach(() => {
    repo = new FakeKeyRepository();
    repo.add(
      new ApiKey(keyProps({
        permissions: ["route:write", "tiles:read"],
        allowedOrigins: ["https://app.example.com"],
      })),
      "test_sk_valid",
    );
    repo.add(
      new ApiKey(keyProps({
        id: "key_public",
        role: "public",
        permissions: ["tiles:read", "search:read"],
        allowedOrigins: ["https://app.example.com"],
      })),
      "test_pk_valid",
    );
    middleware = createApiKeyAuthMiddleware(repo);
  });

  it("allows only exact public paths without a key", async () => {
    for (const path of ["/", "/health", "/health/live", "/health/ready", "/api/v1/map/health", "/portal", "/playground", "/docs"]) {
      const res = makeRes();
      expect(await runMiddleware(middleware, makeReq(path), res)).toBe(true);
      expect(res.statusCode).toBe(200);
    }

    const suspicious = makeRes();
    expect(await runMiddleware(middleware, makeReq("/health/extra"), suspicious)).toBe(false);
    expect(suspicious.statusCode).toBe(401);
  });

  it("allows public tile, style, font, and sprite assets without a browser-visible key", async () => {
    for (const path of [
      "/api/v1/map/styles/dark.json",
      "/api/v1/map/tiles/vector/1/2/3.pbf",
      "/api/v1/map/fonts/Noto Sans Regular/0-255.pbf",
      "/api/v1/map/sprites/poi@2x.json",
    ]) {
      const res = makeRes();
      expect(await runMiddleware(middleware, makeReq(path), res)).toBe(true);
      expect(res.statusCode).toBe(200);
    }
  });

  it("rejects protected requests with no key (no anonymous fallback)", async () => {
    const res = makeRes();
    expect(await runMiddleware(middleware, makeReq("/api/v1/map/route"), res)).toBe(false);
    expect(res.statusCode).toBe(401);
    expect(repo.usage).toHaveLength(0);
  });

  it("rejects query-string keys on protected endpoints but accepts them on public assets", async () => {
    const protectedRes = makeRes();
    expect(
      await runMiddleware(
        middleware,
        makeReq("/api/v1/map/route?key=test_sk_valid", {
          method: "POST",
          query: { key: "test_sk_valid" },
        }),
        protectedRes,
      ),
    ).toBe(false);
    expect(protectedRes.statusCode).toBe(401);

    const assetReq = makeReq("/api/v1/map/tiles/vector/1/2/3.pbf?key=test_pk_valid", {
      query: { key: "test_pk_valid" },
    });
    const assetRes = makeRes();
    expect(await runMiddleware(middleware, assetReq, assetRes)).toBe(true);
    expect(assetReq.tenantId).toBe("tenant-a");
  });

  it("accepts header and Bearer keys and records tenant-scoped usage", async () => {
    const headerReq = makeReq("/api/v1/map/route", {
      method: "POST",
      headers: { "x-api-key": "test_sk_valid", "x-user-id": "user-42" },
    });
    const headerRes = makeRes();
    expect(await runMiddleware(middleware, headerReq, headerRes)).toBe(true);
    expect(headerReq.tenantId).toBe("tenant-a");
    expect(headerReq.userId).toBe("user-42");
    headerRes.emit("finish");
    expect(repo.usage[0].context).toMatchObject({
      tenantId: "tenant-a",
      method: "POST",
      path: "/api/v1/map/route",
    });

    const bearerReq = makeReq("/api/v1/map/route", {
      method: "POST",
      headers: { authorization: "Bearer test_sk_valid" },
    });
    expect(await runMiddleware(middleware, bearerReq, makeRes())).toBe(true);
  });

  it("ignores x-user-id on public keys", async () => {
    const publicReq = makeReq("/api/v1/map/autocomplete", {
      headers: { "x-api-key": "test_pk_valid", "x-user-id": "victim-user" },
    });
    const publicRes = makeRes();

    expect(await runMiddleware(middleware, publicReq, publicRes)).toBe(true);
    expect(publicReq.tenantId).toBe("tenant-a");
    expect(publicReq.userId).toBeUndefined();
  });

  it("rejects admin creation of public keys with private permissions", async () => {
    const controller = new AdminPortalController(repo, {} as any);
    const req = makeReq("/api/v1/admin/api-keys", { method: "POST" });
    (req as any).body = {
      name: "browser",
      tenantId: "tenant-a",
      role: "public",
      permissions: ["search:read", "saved-places:write"],
    };
    const res = makeRes();

    await controller.createKey(req as any, res as any);

    expect(res.statusCode).toBe(400);
    expect(res.body).toMatchObject({ error: "Public API keys may only have browser-safe permissions" });
  });

  describe("Admin API key updates", () => {
    let repo: FakeKeyRepository;
    let controller: AdminPortalController;

    beforeEach(() => {
      repo = new FakeKeyRepository();
      controller = new AdminPortalController(repo, {} as any);
    });

    it("updates name, rate limit, origins, and permissions", async () => {
      repo.add(
        new ApiKey(keyProps({ id: "key_editable", permissions: ["tiles:read"] })),
        "test_sk_editable",
      );
      const req = makeReq("/api/v1/admin/api-keys/key_editable", { method: "PUT" });
      (req as any).params = { id: "key_editable" };
      (req as any).body = {
        name: "Renamed service key",
        rateLimit: 321,
        allowedOrigins: ["https://app.example.com"],
        permissions: ["search:read", "route:write"],
      };
      (req as any).adminUser = { email: "admin@example.com" };
      const res = makeRes();

      await controller.updateKey(req as any, res as any);

      expect(res.statusCode).toBe(200);
      expect(res.body.key).toMatchObject({
        name: "Renamed service key",
        rateLimit: 321,
        allowedOrigins: ["https://app.example.com"],
        permissions: ["search:read", "route:write"],
      });
      expect(repo.updates[0]).toMatchObject({
        id: "key_editable",
        actor: "admin@example.com",
        dto: {
          name: "Renamed service key",
          rateLimit: 321,
          allowedOrigins: ["https://app.example.com"],
          permissions: ["search:read", "route:write"],
        },
      });
    });

    it("rejects updating a public key with private permissions", async () => {
      const publicKey = new ApiKey(keyProps({
        id: "key_public_update",
        role: "public",
        permissions: ["tiles:read"],
      }));
      repo.add(publicKey, "test_pk_editable");
      const req = makeReq("/api/v1/admin/api-keys/key_public_update", { method: "PUT" });
      (req as any).params = { id: "key_public_update" };
      (req as any).body = { permissions: ["tiles:read", "saved-places:write"] };
      const res = makeRes();

      await controller.updateKey(req as any, res as any);

      expect(res.statusCode).toBe(400);
      expect(res.body).toMatchObject({ error: "Public API keys may only have browser-safe permissions" });
      expect(repo.updates).toHaveLength(0);
      expect(publicKey.permissions).toEqual(["tiles:read"]);
    });
  });

  it("enforces public-key origin restrictions", async () => {
    const blocked = makeRes();
    expect(
      await runMiddleware(
        middleware,
        makeReq("/api/v1/map/autocomplete", {
          headers: { "x-api-key": "test_pk_valid", origin: "https://evil.example" },
        }),
        blocked,
      ),
    ).toBe(false);
    expect(blocked.statusCode).toBe(403);

    const allowed = makeRes();
    expect(
      await runMiddleware(
        middleware,
        makeReq("/api/v1/map/autocomplete", {
          headers: { "x-api-key": "test_pk_valid", origin: "https://app.example.com" },
        }),
        allowed,
      ),
    ).toBe(true);
  });

  it("logs invalid submitted keys only as hashed fingerprints", async () => {
    const warnings: Array<{ message: string; context: any }> = [];
    const logger = {
      info() {},
      warn(message: string, context: any) { warnings.push({ message, context }); },
      error() {},
      debug() {},
    } as any;
    const loggedMiddleware = createApiKeyAuthMiddleware({ apiKeyRepository: repo, logger });
    const secret = "sk_live_super_secret_should_not_log";

    const res = makeRes();
    expect(
      await runMiddleware(
        loggedMiddleware,
        makeReq("/api/v1/map/route", {
          method: "POST",
          headers: { "x-api-key": secret },
        }),
        res,
      ),
    ).toBe(false);
    expect(res.statusCode).toBe(401);

    const serialized = JSON.stringify(warnings);
    expect(serialized).not.toContain(secret);
    expect(serialized).not.toContain(secret.slice(0, 16));
    expect(warnings[0].context.keyId).toMatch(/^[a-f0-9]{12}$/);
    expect(warnings[0].context.keyId).not.toBe(secret.slice(0, 12));
  });

  it("rejects revoked keys and secrets invalidated by rotation", async () => {
    await repo.revoke("key_test");
    const revokedRes = makeRes();
    expect(
      await runMiddleware(
        middleware,
        makeReq("/api/v1/map/route", {
          method: "POST",
          headers: { "x-api-key": "test_sk_valid" },
        }),
        revokedRes,
      ),
    ).toBe(false);
    expect(revokedRes.statusCode).toBe(401);

    const freshRepo = new FakeKeyRepository();
    freshRepo.add(new ApiKey(keyProps()), "test_sk_old");
    freshRepo.rotateSecret("key_test", "test_sk_old", "test_sk_new");
    const freshMiddleware = createApiKeyAuthMiddleware(freshRepo);
    const oldRes = makeRes();
    expect(
      await runMiddleware(
        freshMiddleware,
        makeReq("/api/v1/map/route", {
          method: "POST",
          headers: { "x-api-key": "test_sk_old" },
        }),
        oldRes,
      ),
    ).toBe(false);
    expect(
      await runMiddleware(
        freshMiddleware,
        makeReq("/api/v1/map/route", {
          method: "POST",
          headers: { "x-api-key": "test_sk_new" },
        }),
        makeRes(),
      ),
    ).toBe(true);
  });
});

describe("Admin authentication and POI guard", () => {
  const salt = "unit_test_salt";
  const password = "unit-test-password";
  const service = new AdminAuthService(
    {
      email: "admin@example.com",
      passwordHash: hashAdminPassword(password, salt),
      salt,
    },
    "unit-test-jwt-secret-with-32-chars-minimum",
  );

  it("uses env-provided credentials with hashed comparison and rejects bad input", () => {
    const ok = service.login("ADMIN@example.com", password);
    expect(ok).not.toBeNull();
    expect(service.login("admin@example.com", "wrong")).toBeNull();
    expect(service.login("other@example.com", password)).toBeNull();
  });

  it("verifies and rejects tampered admin tokens", () => {
    const result = service.login("admin@example.com", password)!;
    expect(service.verifyToken(result.token)?.email).toBe("admin@example.com");
    expect(service.verifyToken(`${result.token}tampered`)).toBeNull();
  });

  it("allows only signed admin sessions or keys with poi:write", () => {
    const guard = createAdminGuard();
    const denyRes = makeRes();
    let nextCalled = false;
    guard(makeReq("/api/v1/map/scrapers/run", { method: "POST" }), denyRes as any, () => {
      nextCalled = true;
    });
    expect(nextCalled).toBe(false);
    expect(denyRes.statusCode).toBe(403);

    const allowedReq = makeReq("/api/v1/map/scrapers/run", {
      method: "POST",
      headers: { "x-api-key": "test_sk_valid" },
    });
    allowedReq.apiKey = new ApiKey(keyProps({ permissions: ["poi:write"] as ApiKeyPermission[] }));
    guard(allowedReq, makeRes() as any, () => {
      nextCalled = true;
    });
    expect(nextCalled).toBe(true);
  });

  it("requires an authenticated admin session for admin middleware", () => {
    const middleware = createAdminAuthMiddleware(service);
    const res = makeRes();
    let nextCalled = false;
    middleware(makeReq("/api/v1/admin/api-keys"), res as any, () => {
      nextCalled = true;
    });
    expect(nextCalled).toBe(false);
    expect(res.statusCode).toBe(401);

    const token = service.login("admin@example.com", password)!.token;
    const authedReq = makeReq("/api/v1/admin/api-keys", {
      headers: { authorization: `Bearer ${token}` },
    });
    middleware(authedReq, makeRes() as any, () => {
      nextCalled = true;
    });
    expect(nextCalled).toBe(true);
    expect(authedReq.adminUser?.role).toBe("admin");
  });
});
