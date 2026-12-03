export type ApiKeyRole = "service" | "public" | "app" | "admin";

export type ApiKeyPermission =
  | "*"
  | "search:read"
  | "tiles:read"
  | "route:read"
  | "route:write"
  | "matrix:read"
  | "dispatch:write"
  | "session:read"
  | "session:write"
  | "telemetry:write"
  | "map:match"
  | "poi:write"
  | "saved-places:read"
  | "saved-places:write"
  | "admin:keys";

export interface ApiKeyProps {
  id: string;
  tenantId: string;
  name: string;
  keyPrefix: string;
  keyHash: string;
  role: ApiKeyRole;
  permissions: ApiKeyPermission[];
  rateLimit: number;
  allowedOrigins: string[];
  isActive: boolean;
  expiresAt?: string | null;
  revokedAt?: string | null;
  createdAt: string;
  lastUsedAt?: string | null;
}

export type ApiKeyView = Omit<ApiKeyProps, "keyHash">;

/**
 * Browser-issued public keys may only reach non-persisting developer endpoints.
 * `route:write` and `matrix:read` describe compute-only POST APIs; they do not
 * mutate canonical data and are rate-limited for browser playground use.
 */
export const PUBLIC_KEY_PERMISSIONS: ReadonlySet<ApiKeyPermission> = new Set([
  "search:read",
  "tiles:read",
  "route:read",
  "route:write",
  "matrix:read",
]);

/**
 * First-party mobile/app keys. These ship inside the customer and driver apps,
 * so they are treated like public keys for secret handling, but they need the
 * user-scoped endpoints those apps call (route sessions, saved places,
 * enrichment, telemetry). They may assert an end-user id via X-User-Id.
 */
export const APP_KEY_PERMISSIONS: ReadonlySet<ApiKeyPermission> = new Set([
  "search:read",
  "tiles:read",
  "route:read",
  "route:write",
  "matrix:read",
  "session:read",
  "session:write",
  "saved-places:read",
  "saved-places:write",
  "telemetry:write",
  "map:match",
]);

/**
 * Public keys issued before route/matrix scopes were added were stored with
 * only these two defaults. Treat exactly that pair as "not customized" so the
 * key picks up the current PUBLIC_KEY_PERMISSIONS instead of silently keeping
 * the older, narrower set. Any other stored list is an explicit admin choice
 * and is preserved as-is.
 */
const LEGACY_PUBLIC_DEFAULT_PERMISSIONS: ReadonlySet<ApiKeyPermission> = new Set([
  "search:read",
  "tiles:read",
]);

export function normalizeStoredPermissions(
  role: ApiKeyRole,
  permissions: readonly ApiKeyPermission[],
): ApiKeyPermission[] {
  if (role !== "public") return [...permissions];
  const stored = new Set(permissions);
  const isLegacyDefault =
    stored.size === LEGACY_PUBLIC_DEFAULT_PERMISSIONS.size &&
    [...LEGACY_PUBLIC_DEFAULT_PERMISSIONS].every((permission) => stored.has(permission));
  if (!isLegacyDefault) return [...permissions];
  return Array.from(PUBLIC_KEY_PERMISSIONS);
}

interface AccessRule {
  method: string;
  pattern: RegExp;
  permission: ApiKeyPermission;
}

const ADMIN_RULES: AccessRule[] = [
  { method: "GET", pattern: /^\/api\/v1\/admin(?:\/|$)/, permission: "admin:keys" },
];

const MAP_RULES: AccessRule[] = [
  { method: "GET", pattern: /^\/api\/v1\/map\/tiles(?:\/|$)/, permission: "tiles:read" },
  { method: "GET", pattern: /^\/api\/v1\/map\/styles(?:\/|$)/, permission: "tiles:read" },
  { method: "GET", pattern: /^\/api\/v1\/map\/fonts(?:\/|$)/, permission: "tiles:read" },
  { method: "GET", pattern: /^\/api\/v1\/map\/sprites(?:\/|$)/, permission: "tiles:read" },
  { method: "GET", pattern: /^\/api\/v1\/map\/autocomplete$/, permission: "search:read" },
  { method: "GET", pattern: /^\/api\/v1\/map\/nearby$/, permission: "search:read" },
  { method: "GET", pattern: /^\/api\/v1\/map\/reverse-geocode$/, permission: "search:read" },
  {
    method: "GET",
    pattern: /^\/api\/v1\/map\/places\/[^/]+(?:\/hierarchy)?$/,
    permission: "search:read",
  },
  { method: "POST", pattern: /^\/api\/v1\/map\/route$/, permission: "route:write" },
  { method: "POST", pattern: /^\/api\/v1\/map\/matrix$/, permission: "matrix:read" },
  { method: "POST", pattern: /^\/api\/v1\/map\/dispatch\/nearby$/, permission: "dispatch:write" },
  { method: "POST", pattern: /^\/api\/v1\/map\/match$/, permission: "map:match" },
  { method: "POST", pattern: /^\/api\/v1\/map\/traffic\/telemetry$/, permission: "telemetry:write" },
  {
    method: "POST",
    pattern: /^\/api\/v1\/map\/location-enrichment$/,
    permission: "saved-places:write",
  },
  { method: "GET", pattern: /^\/api\/v1\/map\/saved-places$/, permission: "saved-places:read" },
  { method: "POST", pattern: /^\/api\/v1\/map\/saved-places$/, permission: "saved-places:write" },
  {
    method: "PUT",
    pattern: /^\/api\/v1\/map\/saved-places\/[^/]+$/,
    permission: "saved-places:write",
  },
  {
    method: "DELETE",
    pattern: /^\/api\/v1\/map\/saved-places\/[^/]+$/,
    permission: "saved-places:write",
  },
  { method: "GET", pattern: /^\/api\/v1\/map\/routes(?:\/|$)/, permission: "session:read" },
  { method: "POST", pattern: /^\/api\/v1\/map\/routes(?:\/|$)/, permission: "session:write" },
  { method: "POST", pattern: /^\/api\/v1\/map\/locations\/ingest$/, permission: "poi:write" },
  { method: "POST", pattern: /^\/api\/v1\/map\/places\/ingest$/, permission: "poi:write" },
  { method: "POST", pattern: /^\/api\/v1\/map\/scrapers\/run$/, permission: "poi:write" },
  { method: "GET", pattern: /^\/api\/v1\/map\/scrapers(?:\/|$)/, permission: "search:read" },
];

export class ApiKey {
  public readonly id: string;
  public readonly tenantId: string;
  public name: string;
  public readonly keyPrefix: string;
  public readonly keyHash: string;
  public readonly role: ApiKeyRole;
  public permissions: ApiKeyPermission[];
  public rateLimit: number;
  public allowedOrigins: string[];
  public isActive: boolean;
  public readonly expiresAt: Date | null;
  public readonly revokedAt: Date | null;
  public readonly createdAt: Date;
  public lastUsedAt: Date | null;

  constructor(props: ApiKeyProps) {
    this.id = props.id;
    this.tenantId = props.tenantId;
    this.name = props.name;
    this.keyPrefix = props.keyPrefix;
    this.keyHash = props.keyHash;
    this.role = props.role;
    this.permissions = props.permissions;
    this.rateLimit = props.rateLimit;
    this.allowedOrigins = props.allowedOrigins || ["*"];
    this.isActive = props.isActive;
    this.expiresAt = props.expiresAt ? new Date(props.expiresAt) : null;
    this.revokedAt = props.revokedAt ? new Date(props.revokedAt) : null;
    this.createdAt = new Date(props.createdAt);
    this.lastUsedAt = props.lastUsedAt ? new Date(props.lastUsedAt) : null;
  }

  public isServiceKey(): boolean {
    return this.role === "service" || this.role === "admin";
  }

  public isPublicKey(): boolean {
    return this.role === "public";
  }

  public isAppKey(): boolean {
    return this.role === "app";
  }

  public isExpired(now: Date = new Date()): boolean {
    return this.expiresAt !== null && this.expiresAt.getTime() <= now.getTime();
  }

  public isRevoked(): boolean {
    return this.revokedAt !== null || !this.isActive;
  }

  public isUsable(now: Date = new Date()): boolean {
    return !this.isRevoked() && !this.isExpired(now);
  }

  public hasPermission(permission: ApiKeyPermission): boolean {
    return this.permissions.includes("*") || this.permissions.includes(permission);
  }

  public canAccessPath(path: string, method: string): boolean {
    if (!this.isUsable()) return false;
    const normalizedMethod = method.toUpperCase();
    const rules = [...ADMIN_RULES, ...MAP_RULES];
    const rule = rules.find((r) => r.method === normalizedMethod && r.pattern.test(path));
    if (!rule) return false;
    if (this.role === "admin") return true;
    if (this.role === "public" && !PUBLIC_KEY_PERMISSIONS.has(rule.permission)) return false;
    if (this.role === "app" && !APP_KEY_PERMISSIONS.has(rule.permission)) return false;
    return this.hasPermission(rule.permission);
  }

  public toJSON(): ApiKeyView {
    return {
      id: this.id,
      tenantId: this.tenantId,
      name: this.name,
      keyPrefix: this.keyPrefix,
      role: this.role,
      permissions: this.permissions,
      rateLimit: this.rateLimit,
      allowedOrigins: this.allowedOrigins,
      isActive: this.isActive,
      expiresAt: this.expiresAt ? this.expiresAt.toISOString() : null,
      revokedAt: this.revokedAt ? this.revokedAt.toISOString() : null,
      createdAt: this.createdAt.toISOString(),
      lastUsedAt: this.lastUsedAt ? this.lastUsedAt.toISOString() : null,
    };
  }
}
