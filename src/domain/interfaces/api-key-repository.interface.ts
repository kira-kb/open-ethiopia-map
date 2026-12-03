import { ApiKey, ApiKeyPermission, ApiKeyRole } from "../entities/api-key.entity";

export interface CreateApiKeyDto {
  name: string;
  role: ApiKeyRole;
  tenantId: string;
  rateLimit?: number;
  allowedOrigins?: string[];
  permissions?: ApiKeyPermission[];
  expiresAt?: Date | null;
}

export interface UpdateApiKeyDto {
  name?: string;
  rateLimit?: number;
  allowedOrigins?: string[];
  permissions?: ApiKeyPermission[];
  isActive?: boolean;
  expiresAt?: Date | null;
}

export interface CreateApiKeyResult {
  key: ApiKey;
  secret: string;
}

export interface RotateApiKeyResult {
  key: ApiKey;
  secret: string;
}

export interface RecordUsageContext {
  tenantId: string;
  method: string;
  path: string;
  statusCode?: number;
}

export interface EnsureApiKeyOptions {
  name?: string;
  tenantId?: string;
  role?: ApiKeyRole;
  rateLimit?: number;
}

export interface IApiKeyRepository {
  findBySecret(secret: string): Promise<ApiKey | null>;
  findByPrefix(keyPrefix: string): Promise<ApiKey | null>;
  findById(id: string): Promise<ApiKey | null>;
  listAll(tenantId?: string): Promise<ApiKey[]>;
  /**
   * Idempotently provision a known plaintext key. Used at startup for a
   * deployment-supplied service key; rotating the env value updates the row in
   * place instead of creating a duplicate.
   */
  ensureSecret(secret: string, options?: EnsureApiKeyOptions): Promise<ApiKey>;
  create(dto: CreateApiKeyDto): Promise<CreateApiKeyResult>;
  update(id: string, dto: UpdateApiKeyDto, actor?: string): Promise<ApiKey | null>;
  revoke(id: string, actor?: string): Promise<boolean>;
  rotate(id: string, actor?: string): Promise<RotateApiKeyResult | null>;
  recordUsage(id: string, context: RecordUsageContext): Promise<void>;
}
