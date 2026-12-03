import crypto from "crypto";
import { PrismaClient } from "../../generated/map-client";
import {
  ApiKey,
  ApiKeyPermission,
  ApiKeyRole,
  ApiKeyProps,
  APP_KEY_PERMISSIONS,
  PUBLIC_KEY_PERMISSIONS,
  normalizeStoredPermissions,
} from "../../domain/entities/api-key.entity";
import {
  IApiKeyRepository,
  CreateApiKeyDto,
  UpdateApiKeyDto,
  CreateApiKeyResult,
  RotateApiKeyResult,
  RecordUsageContext,
  EnsureApiKeyOptions,
} from "../../domain/interfaces/api-key-repository.interface";
import { Logger } from "../../domain/interfaces";
import { config } from "../config";
import { getSharedPrismaClient } from "./prisma.factory";

const DEFAULT_PERMISSIONS: Record<ApiKeyRole, ApiKeyPermission[]> = {
  admin: ["*"],
  service: [
    "search:read",
    "tiles:read",
    "route:read",
    "route:write",
    "matrix:read",
    "dispatch:write",
    "session:read",
    "session:write",
    "telemetry:write",
    "map:match",
    "saved-places:read",
    "saved-places:write",
  ],
  public: Array.from(PUBLIC_KEY_PERMISSIONS),
  app: Array.from(APP_KEY_PERMISSIONS),
};

function hashSecret(secret: string, salt: string): string {
  return crypto.createHash("sha256").update(`${salt}:${secret}`).digest("hex");
}

function makeSecret(role: ApiKeyRole): string {
  const prefix =
    role === "public" ? "pk_live_" : role === "app" ? "pk_app_" : "sk_live_";
  return `${prefix}${crypto.randomBytes(24).toString("hex")}`;
}

function secretPrefix(secret: string): string {
  return secret.slice(0, 16);
}

function matchesSecret(storedHash: string, secret: string): boolean {
  const [salt, expectedHash] = storedHash.split(":");
  if (!salt || !expectedHash) return false;
  const actualHash = hashSecret(secret, salt);
  const a = Buffer.from(actualHash);
  const b = Buffer.from(expectedHash);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

function buildKeyHash(secret: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  return `${salt}:${hashSecret(secret, salt)}`;
}

/**
 * Requests per minute ceilings for bootstrapped keys. The public key is shared
 * by every browser/mobile client, so it needs a much higher ceiling than the
 * single internal service caller.
 */
function defaultRateLimit(role: ApiKeyRole): number {
  switch (role) {
    case "public":
    case "app":
      return 6000;
    case "admin":
      return 600;
    default:
      return 2400;
  }
}

function toIso(value: Date | null | undefined): string | null {
  return value ? value.toISOString() : null;
}

export class PrismaApiKeyRepository implements IApiKeyRepository {
  private readonly prisma: PrismaClient;

  constructor(private readonly logger?: Logger, prisma?: PrismaClient) {
    this.prisma = prisma ?? getSharedPrismaClient();
  }

  async findBySecret(secret: string): Promise<ApiKey | null> {
    const keyPrefix = secretPrefix(secret);
    const row = await this.prisma.apiKey.findUnique({ where: { keyPrefix } });
    if (!row) return null;
    if (!matchesSecret(row.keyHash, secret)) return null;
    return this.toEntity(row);
  }

  async findByPrefix(keyPrefix: string): Promise<ApiKey | null> {
    const row = await this.prisma.apiKey.findUnique({ where: { keyPrefix } });
    return row ? this.toEntity(row) : null;
  }

  async findById(id: string): Promise<ApiKey | null> {
    const row = await this.prisma.apiKey.findUnique({ where: { id } });
    return row ? this.toEntity(row) : null;
  }

  async listAll(tenantId?: string): Promise<ApiKey[]> {
    const rows = await this.prisma.apiKey.findMany({
      where: tenantId ? { tenantId } : undefined,
      orderBy: { createdAt: "desc" },
    });
    return rows.map((row) => this.toEntity(row));
  }

  async ensureSecret(secret: string, options: EnsureApiKeyOptions = {}): Promise<ApiKey> {
    const normalized = secret.trim();
    if (normalized.length < 16) {
      throw new Error("Bootstrap API key must be at least 16 characters.");
    }

    const keyPrefix = secretPrefix(normalized);
    const role = options.role ?? "service";
    const tenantId = options.tenantId ?? config.auth.bootstrapTenantId;
    const name = options.name ?? config.auth.bootstrapApiKeyName;
    // Look for an exact match first, then for the previously provisioned row of
    // this deployment. The second lookup is what makes a rotated env value
    // replace the old secret instead of leaving it active alongside a new one.
    const existing =
      (await this.prisma.apiKey.findUnique({ where: { keyPrefix } }))
      ?? (await this.prisma.apiKey.findFirst({ where: { tenantId, name, role } }));

    if (existing && matchesSecret(existing.keyHash, normalized)) {
      if (!existing.isActive || existing.revokedAt) {
        const reactivated = await this.prisma.apiKey.update({
          where: { id: existing.id },
          data: { isActive: true, revokedAt: null },
        });
        return this.toEntity(reactivated);
      }
      return this.toEntity(existing);
    }

    const keyHash = buildKeyHash(normalized);
    const row = existing
      ? await this.prisma.apiKey.update({
          where: { id: existing.id },
          data: {
            tenantId,
            name,
            keyPrefix,
            keyHash,
            role,
            permissions: DEFAULT_PERMISSIONS[role],
            rateLimit: options.rateLimit ?? defaultRateLimit(role),
            isActive: true,
            revokedAt: null,
          },
        })
      : await this.prisma.apiKey.create({
          data: {
            tenantId,
            name,
            keyPrefix,
            keyHash,
            role,
            permissions: DEFAULT_PERMISSIONS[role],
            rateLimit: options.rateLimit ?? defaultRateLimit(role),
            allowedOrigins: ["*"],
          },
        });

    await this.audit({
      tenantId,
      apiKeyId: row.id,
      action: existing ? "bootstrap-rotate" : "bootstrap-create",
      actor: config.auth.adminTenantId,
      details: { name: row.name, role: row.role },
    });

    return this.toEntity(row);
  }

  async create(dto: CreateApiKeyDto): Promise<CreateApiKeyResult> {
    const secret = makeSecret(dto.role);
    const keyHash = buildKeyHash(secret);
    const keyPrefix = secretPrefix(secret);

    const row = await this.prisma.apiKey.create({
      data: {
        tenantId: dto.tenantId,
        name: dto.name,
        keyPrefix,
        keyHash,
        role: dto.role,
        permissions: dto.permissions || DEFAULT_PERMISSIONS[dto.role],
        rateLimit: dto.rateLimit ?? defaultRateLimit(dto.role),
        allowedOrigins: dto.allowedOrigins && dto.allowedOrigins.length > 0 ? dto.allowedOrigins : ["*"],
        expiresAt: dto.expiresAt || null,
      },
    });

    await this.audit({
      tenantId: dto.tenantId,
      apiKeyId: row.id,
      action: "create",
      actor: config.auth.adminTenantId,
      details: { name: row.name, role: row.role },
    });

    return { key: this.toEntity(row), secret };
  }

  async update(id: string, dto: UpdateApiKeyDto, actor?: string): Promise<ApiKey | null> {
    const existing = await this.prisma.apiKey.findUnique({ where: { id } });
    if (!existing) return null;

    const row = await this.prisma.apiKey.update({
      where: { id },
      data: {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.rateLimit !== undefined && { rateLimit: dto.rateLimit }),
        ...(dto.allowedOrigins !== undefined && { allowedOrigins: dto.allowedOrigins }),
        ...(dto.permissions !== undefined && { permissions: dto.permissions }),
        ...(dto.expiresAt !== undefined && { expiresAt: dto.expiresAt }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      },
    });

    await this.audit({
      tenantId: row.tenantId,
      apiKeyId: row.id,
      action: "update",
      actor: actor || config.auth.adminTenantId,
      details: { fields: Object.keys(dto) },
    });

    return this.toEntity(row);
  }

  async revoke(id: string, actor?: string): Promise<boolean> {
    const existing = await this.prisma.apiKey.findUnique({ where: { id } });
    if (!existing) return false;

    await this.prisma.apiKey.update({
      where: { id },
      data: { isActive: false, revokedAt: new Date() },
    });
    await this.audit({
      tenantId: existing.tenantId,
      apiKeyId: existing.id,
      action: "revoke",
      actor: actor || config.auth.adminTenantId,
    });
    return true;
  }

  async rotate(id: string, actor?: string): Promise<RotateApiKeyResult | null> {
    const existing = await this.prisma.apiKey.findUnique({ where: { id } });
    if (!existing) return null;
    if (existing.revokedAt) return null;

    const secret = makeSecret(existing.role as ApiKeyRole);
    const salt = crypto.randomBytes(16).toString("hex");
    const keyHash = `${salt}:${hashSecret(secret, salt)}`;
    const keyPrefix = secretPrefix(secret);

    const row = await this.prisma.apiKey.update({
      where: { id },
      data: {
        keyPrefix,
        keyHash,
        isActive: true,
        revokedAt: null,
      },
    });

    await this.audit({
      tenantId: row.tenantId,
      apiKeyId: row.id,
      action: "rotate",
      actor: actor || config.auth.adminTenantId,
    });

    return { key: this.toEntity(row), secret };
  }

  async recordUsage(id: string, context: RecordUsageContext): Promise<void> {
    // Usage tracking must never span multiple statements. A serverless function
    // can be frozen right after the response is sent, and an open transaction
    // (for example Prisma's nested update + insert) would stay idle in
    // transaction and keep the API key row locked. Insert the usage row as a
    // single autocommit statement instead.
    await this.prisma.apiKeyUsage.create({
      data: {
        apiKeyId: id,
        tenantId: context.tenantId || "default",
        method: context.method,
        path: context.path,
        statusCode: context.statusCode ?? null,
      },
    });

    // Refresh lastUsedAt at most once per five minutes. updateMany is one
    // autocommit UPDATE, so it cannot leave a transaction open.
    const staleBefore = new Date(Date.now() - 5 * 60 * 1000);
    void this.prisma.apiKey
      .updateMany({
        where: {
          id,
          OR: [{ lastUsedAt: null }, { lastUsedAt: { lt: staleBefore } }],
        },
        data: { lastUsedAt: new Date() },
      })
      .catch(() => undefined);
  }

  private async audit(input: {
    tenantId: string;
    apiKeyId?: string;
    action: string;
    actor: string;
    details?: Record<string, unknown>;
  }): Promise<void> {
    try {
      await this.prisma.apiKeyAudit.create({
        data: {
          tenantId: input.tenantId,
          apiKeyId: input.apiKeyId || null,
          action: input.action,
          actor: input.actor,
          ...(input.details ? { details: JSON.stringify(input.details) } : {}),
        },
      });
    } catch (err) {
      this.logger?.error("Failed to write API key audit record", {
        action: input.action,
        error: (err as Error).message,
      });
    }
  }

  private toEntity(row: {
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
    lastUsedAt: Date | null;
  }): ApiKey {
    const props: ApiKeyProps = {
      id: row.id,
      tenantId: row.tenantId,
      name: row.name,
      keyPrefix: row.keyPrefix,
      keyHash: row.keyHash,
      role: row.role as ApiKeyRole,
      permissions: normalizeStoredPermissions(
        row.role as ApiKeyRole,
        row.permissions as ApiKeyPermission[],
      ),
      rateLimit: row.rateLimit,
      allowedOrigins: row.allowedOrigins,
      isActive: row.isActive,
      expiresAt: toIso(row.expiresAt),
      revokedAt: toIso(row.revokedAt),
      createdAt: row.createdAt.toISOString(),
      lastUsedAt: toIso(row.lastUsedAt),
    };
    return new ApiKey(props);
  }
}
