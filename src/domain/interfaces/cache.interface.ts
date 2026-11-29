export interface CacheOptions {
  ttlSeconds?: number;
}

export interface ICache {
  get<T>(key: string): Promise<T | null>;
  mget<T>(keys: string[]): Promise<Array<T | null>>;
  set<T>(key: string, value: T, ttlSeconds?: number): Promise<void>;
  del(key: string): Promise<void>;
  delPattern(pattern: string): Promise<number>;
  exists(key: string): Promise<boolean>;
  increment(key: string): Promise<number>;
  getAndSet<T>(key: string, factory: () => Promise<T>, ttlSeconds?: number): Promise<T>;
  /** Optional capability: callers that cannot tolerate silent cache loss check this first. */
  isAvailable?(): boolean;
  /** Optional atomic counter with first-hit TTL; avoids get/set races when supported. */
  incrementWithTtl?(key: string, ttlSeconds: number): Promise<number>;
}
