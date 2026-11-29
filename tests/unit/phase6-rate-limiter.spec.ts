import { describe, expect, it, vi } from "vitest";
import { createRateLimiter } from "../../src/presentation/middleware/rate-limiter";

function makeReq(id = "client-a"): any {
  return {
    apiKey: { id, rateLimit: 100 },
    tenantId: "tenant-a",
    originalUrl: "/api/v1/map/autocomplete",
    ip: "127.0.0.1",
    socket: { remoteAddress: "127.0.0.1" },
    headers: {},
  };
}

function makeRes(): any {
  return {
    statusCode: 200,
    headers: {} as Record<string, string>,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json() {
      return this;
    },
    setHeader(name: string, value: string) {
      this.headers[name] = value;
      return this;
    },
  };
}

function invoke(limiter: ReturnType<typeof createRateLimiter>, req: any, res: any): Promise<void> {
  return limiter(req, res, () => undefined);
}

describe("Gazetteer Phase 6 — rate limiting survives cache failure", () => {
  it("uses an atomic counter with a bounded TTL on a healthy cache", async () => {
    const counts = new Map<string, number>();
    const cache: any = {
      isAvailable: () => true,
      incrementWithTtl: async (key: string, ttlSeconds: number) => {
        expect(ttlSeconds).toBe(60);
        const value = (counts.get(key) ?? 0) + 1;
        counts.set(key, value);
        return value;
      },
    };
    const limiter = createRateLimiter(cache, {
      windowMs: 60000,
      max: 2,
      keyFn: (req) => String(req.apiKey?.id),
    });

    const first = makeRes();
    const second = makeRes();
    const third = makeRes();
    await invoke(limiter, makeReq(), first);
    await invoke(limiter, makeReq(), second);
    await invoke(limiter, makeReq(), third);

    expect([first.statusCode, second.statusCode, third.statusCode]).toEqual([200, 200, 429]);
    expect(third.headers["X-RateLimit-Remaining"]).toBe("0");
    expect([...counts.values()]).toEqual([3]);
  });

  it("keeps limiting when the cache reports itself unavailable", async () => {
    const metrics = { incrementCounter: vi.fn() };
    const cache: any = {
      isAvailable: () => false,
      get: async () => null,
      set: async () => undefined,
    };
    const limiter = createRateLimiter(cache, {
      windowMs: 60000,
      max: 2,
      keyFn: (req) => String(req.apiKey?.id),
      metrics: metrics as any,
    });

    const responses = [makeRes(), makeRes(), makeRes()];
    for (const response of responses) await invoke(limiter, makeReq(), response);

    expect(responses.map((response) => response.statusCode)).toEqual([200, 200, 429]);
    expect(metrics.incrementCounter).toHaveBeenCalledWith(
      "map_rate_limit_cache_fallbacks",
      {},
      1,
    );
  });

  it("falls back in-process when a cache operation throws", async () => {
    const cache: any = {
      isAvailable: () => true,
      get: async () => { throw new Error("redis command failed"); },
      set: async () => undefined,
    };
    const limiter = createRateLimiter(cache, {
      windowMs: 60000,
      max: 1,
      keyFn: (req) => String(req.apiKey?.id),
    });

    const first = makeRes();
    const second = makeRes();
    await invoke(limiter, makeReq(), first);
    await invoke(limiter, makeReq(), second);

    expect([first.statusCode, second.statusCode]).toEqual([200, 429]);
  });

  it("treats a cache without an availability capability as unavailable", async () => {
    const values = new Map<string, unknown>();
    const noOpCache: any = {
      get: async (key: string) => values.get(key) ?? null,
      set: async (key: string, value: unknown) => { values.set(key, value); },
    };
    const limiter = createRateLimiter(noOpCache, {
      windowMs: 60000,
      max: 1,
      keyFn: (req) => String(req.apiKey?.id),
    });

    const first = makeRes();
    const second = makeRes();
    await invoke(limiter, makeReq(), first);
    await invoke(limiter, makeReq(), second);

    expect([first.statusCode, second.statusCode]).toEqual([200, 429]);
  });

  it("bounds the in-process fallback map with FIFO eviction", async () => {
    const cache: any = { isAvailable: () => false };
    const limiter = createRateLimiter(cache, {
      windowMs: 60000,
      max: 2,
      maxFallbackKeys: 2,
      keyFn: (req) => String(req.apiKey?.id),
    });

    const statusFor = async (id: string): Promise<number> => {
      const response = makeRes();
      await invoke(limiter, makeReq(id), response);
      return response.statusCode;
    };

    expect(await statusFor("a")).toBe(200);
    expect(await statusFor("b")).toBe(200);
    expect(await statusFor("a")).toBe(200);
    expect(await statusFor("c")).toBe(200);
    // "a" was evicted when "c" arrived, so its count cannot grow unbounded.
    expect(await statusFor("a")).toBe(200);
  });
});
