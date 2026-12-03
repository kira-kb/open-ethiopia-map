import crypto from "crypto";
import { Request, Response, NextFunction } from "express";
import { ApiKey } from "../../domain/entities/api-key.entity";
import { IApiKeyRepository } from "../../domain/interfaces/api-key-repository.interface";
import { AdminAuthService } from "../../application/services/admin-auth.service";
import { config } from "../../infrastructure/config";
import { Logger } from "../../domain/interfaces";

export interface AuthenticatedRequest extends Request {
  apiKey?: ApiKey;
  project?: {
    id: string;
    name: string;
    role: string;
    tenantId: string;
  };
  tenantId?: string;
  userId?: string;
  correlationId?: string;
  /** Hashed key prefix; safe for structured logs, never a metric label. */
  redactedKeyId?: string;
  adminUser?: {
    email: string;
    role: string;
  };
}

export function redactApiKeyId(apiKey: ApiKey): string {
  const source = apiKey.keyPrefix || apiKey.id;
  return crypto.createHash("sha256").update(source).digest("hex").slice(0, 12);
}

/** Fingerprint an untrusted submitted credential without logging any part of it. */
function redactSubmittedKey(key: string): string {
  return crypto.createHash("sha256").update(key).digest("hex").slice(0, 12);
}

const OPEN_PATHS = new Set([
  "/",
  "/health",
  "/health/live",
  "/health/ready",
  "/api/v1/map/health",
  "/docs",
  "/playground",
  "/portal",
  "/portal/login",
]);

function normalizePath(req: Request): string {
  const raw = req.originalUrl || req.url || req.path || "/";
  const withoutQuery = raw.split("?")[0];
  const trimmed = withoutQuery.length > 1 ? withoutQuery.replace(/\/+$/, "") : withoutQuery;
  return trimmed || "/";
}

function isOpenPath(path: string): boolean {
  return OPEN_PATHS.has(path) || path === "/api/v1/admin" || path.startsWith("/api/v1/admin/");
}

/**
 * Only these browser-facing asset endpoints may carry a key in the query string.
 * MapLibre tile/style/font/sprite sources cannot set headers, so this is the
 * sole exception.
 */
function isPublicAssetPath(path: string, method: string): boolean {
  if (method.toUpperCase() !== "GET") return false;
  return /^\/api\/v1\/map\/(tiles|styles|fonts|sprites)(?:\/|$)/.test(path);
}

function normalizeOrigin(origin: string): string {
  return origin.trim().replace(/\/+$/, "").toLowerCase();
}

function isOriginAllowed(origin: string, allowedOrigins: string[]): boolean {
  if (allowedOrigins.includes("*")) return true;
  const normalized = normalizeOrigin(origin);
  return allowedOrigins.some((allowed) => normalizeOrigin(allowed) === normalized);
}

interface MiddlewareDeps {
  apiKeyRepository: IApiKeyRepository;
  logger?: Logger;
}

export function createApiKeyAuthMiddleware(
  apiKeyRepositoryOrDeps: IApiKeyRepository | MiddlewareDeps,
  maybeLogger?: Logger,
) {
  const repository =
    "apiKeyRepository" in apiKeyRepositoryOrDeps
      ? apiKeyRepositoryOrDeps.apiKeyRepository
      : apiKeyRepositoryOrDeps;
  const logger =
    "logger" in apiKeyRepositoryOrDeps
      ? apiKeyRepositoryOrDeps.logger
      : maybeLogger;

  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    const path = normalizePath(req);
    const method = req.method.toUpperCase();
    const publicAsset = isPublicAssetPath(path, method);

    if (isOpenPath(path)) {
      next();
      return;
    }

    let key: string | undefined;
    const xApiKey = req.headers["x-api-key"];
    if (typeof xApiKey === "string" && xApiKey.trim()) {
      key = xApiKey.trim();
    }

    if (!key) {
      const authHeader = req.headers.authorization;
      if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
        const candidate = authHeader.substring(7).trim();
        if (candidate) key = candidate;
      }
    }

    const queryKey =
      typeof req.query?.key === "string"
        ? req.query.key
        : typeof req.query?.apiKey === "string"
          ? req.query.apiKey
          : undefined;

    if (queryKey && !key) {
      if (!isPublicAssetPath(path, method)) {
        logger?.warn("Rejected query-string API key on protected endpoint", { path, method, ip: req.ip });
        res.status(401).json({
          error: "Unauthorized",
          message:
            "API keys in query strings are only accepted for public tile, style, font, and sprite endpoints. Use the X-API-Key header or Authorization: Bearer.",
        });
        return;
      }
      key = queryKey.trim();
    }

    // MapLibre tile/style/font requests are public rendering assets. They may
    // carry a key for usage accounting, but they must also work without one so
    // the public map never depends on a browser-visible credential.
    if (!key && publicAsset) {
      next();
      return;
    }

    if (!key && config.auth.devBypass && config.server.nodeEnv !== "production") {
      logger?.warn("Development API key bypass is active", { path, method });
      req.apiKey = new ApiKey({
        id: "dev-bypass",
        tenantId: "default",
        name: "Development bypass",
        keyPrefix: "dev_bypass_",
        keyHash: "dev",
        role: "service",
        permissions: ["*"],
        rateLimit: 600,
        allowedOrigins: ["*"],
        isActive: true,
        createdAt: new Date().toISOString(),
      });
      req.tenantId = "default";
      req.redactedKeyId = redactApiKeyId(req.apiKey);
      req.project = {
        id: "dev-bypass",
        name: "Development bypass",
        role: "service",
        tenantId: "default",
      };
      next();
      return;
    }

    if (!key) {
      logger?.warn("Unauthorized API call attempt - missing key", { path, method, ip: req.ip });
      res.status(401).json({
        error: "Unauthorized",
        message: "Missing API key. Provide the X-API-Key header or Authorization: Bearer.",
      });
      return;
    }

    let apiKey: ApiKey | null;
    try {
      apiKey = await repository.findBySecret(key);
    } catch (err) {
      logger?.error("API key lookup failed", { error: (err as Error).message });
      res.status(503).json({
        error: "Service Unavailable",
        message: "API key validation is temporarily unavailable.",
      });
      return;
    }

    if (!apiKey || !apiKey.isUsable()) {
      logger?.warn("Unauthorized API call attempt - invalid, revoked, or expired key", {
        path,
        method,
        keyId: redactSubmittedKey(key),
      });
      res.status(401).json({
        error: "Unauthorized",
        message: "Invalid, revoked, or expired API key.",
      });
      return;
    }

    if (!apiKey.canAccessPath(path, method)) {
      logger?.warn("Forbidden API access attempt", {
        path,
        method,
        keyRole: apiKey.role,
        keyName: apiKey.name,
      });
      res.status(403).json({
        error: "Forbidden",
        message: `API key with role '${apiKey.role}' is not authorized to access ${method} ${path}.`,
      });
      return;
    }

    const origin = req.headers.origin || req.headers.referer;
    if (apiKey.isPublicKey() && origin && !isOriginAllowed(String(origin), apiKey.allowedOrigins)) {
      res.status(403).json({
        error: "Forbidden",
        message: "Request origin is not authorized for this API key.",
      });
      return;
    }

    const tenantId = apiKey.tenantId || "default";
    const rawUserId = req.headers["x-user-id"];
    // Public/browser keys are origin-scoped and anonymous. Trusted service keys
    // and first-party app keys may assert an end-user identity; otherwise any
    // browser caller could impersonate another user's saved places.
    const mayAssertUser = apiKey.isServiceKey() || apiKey.isAppKey();
    const userId = mayAssertUser &&
      typeof rawUserId === "string" && rawUserId.trim().length > 0 && rawUserId.trim().length <= 128
        ? rawUserId.trim()
        : undefined;

    req.apiKey = apiKey;
    req.tenantId = tenantId;
    req.userId = userId;
    req.redactedKeyId = redactApiKeyId(apiKey);
    req.project = {
      id: apiKey.id,
      name: apiKey.name,
      role: apiKey.role,
      tenantId,
    };

    const recordUsage = (statusCode?: number): void => {
      repository
        .recordUsage(apiKey.id, {
          tenantId,
          method,
          path,
          statusCode,
        })
        .catch((err) => {
          logger?.warn("Failed to record API key usage", { error: (err as Error).message });
        });
    };

    if (typeof res.on === "function") {
      res.on("finish", () => recordUsage(res.statusCode));
    } else {
      recordUsage();
    }

    next();
  };
}

export function createAdminAuthMiddleware(adminAuthService: AdminAuthService) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    let token: string | undefined;

    const authHeader = req.headers.authorization;
    if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
      token = authHeader.substring(7).trim();
    } else if (typeof req.headers["x-admin-token"] === "string") {
      token = String(req.headers["x-admin-token"]).trim();
    }

    if (!token) {
      res.status(401).json({
        error: "Unauthorized",
        message: "Admin authentication required. Sign in at /portal/login.",
      });
      return;
    }

    const payload = adminAuthService.verifyToken(token);
    if (!payload) {
      res.status(401).json({
        error: "Unauthorized",
        message: "Invalid or expired admin session token.",
      });
      return;
    }

    req.adminUser = {
      email: payload.email,
      role: payload.role,
    };

    next();
  };
}

/**
 * Defense in depth for POI mutation and scraper execution. The API key rules already
 * require `poi:write`; this guard additionally accepts a signed admin session.
 */
export function createAdminGuard() {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const hasAdminSession = req.adminUser?.role === "admin";
    const hasAdminKey = req.apiKey?.role === "admin" || req.apiKey?.hasPermission("poi:write");
    if (!hasAdminSession && !hasAdminKey) {
      res.status(403).json({
        error: "Forbidden",
        message: "POI mutation and scraper execution require an admin session or an admin API key.",
      });
      return;
    }
    next();
  };
}
