# Redis for AI Agents

This document describes how Redis is actually used by the map service. It is written for an AI agent that needs to reason about correctness, cache freshness, event delivery, and failure modes without guessing.

## 1. Mental model

Redis is **not** the source of truth. PostgreSQL is the canonical store for places, locations, route sessions, API keys, and audit records. Redis is used for three independent jobs:

1. **Read-through cache** for expensive, deterministic reads (autocomplete, nearby, reverse geocode, routes, recommendations, route sessions).
2. **Operational counters and telemetry aggregation** for rate limits and time-bucketed observed-speed evidence.
3. **Delivery lifecycle event transport** through a Redis Stream, with a Pub/Sub ingress bridge, consumer group, retries, and a dead-letter stream.

The service is designed for **graceful degradation**:

- If Redis is unavailable, cached reads are treated as misses and recomputed from PostgreSQL/providers.
- Rate limiting falls back to a bounded in-process limiter when Redis is unavailable, rather than silently opening the limiter.
- Telemetry writes fail with `503 TELEMETRY_UNAVAILABLE`; Redis is required for that specific feature.
- The delivery stream bridge marks itself degraded or unhealthy in `/health/ready` when it cannot attach to Redis, but it does not make the HTTP service not ready.

An AI agent must never interpret a cache miss as missing canonical data, and must never interpret a healthy HTTP response as proof that Redis is available.

---

## 2. Connections and lifecycle

### 2.1 Cache client

Implementation: `src/infrastructure/cache/redis.cache.ts`.

Shared options come from `src/infrastructure/cache/redis-client-options.ts`:

| Setting | Default | Meaning |
|---|---:|---|
| `MAP_REDIS_URL` | `redis://localhost:6379/1` | Redis connection URL |
| `MAP_REDIS_CONNECT_TIMEOUT_MS` | 1500 | Initial connection timeout |
| `MAP_REDIS_COMMAND_TIMEOUT_MS` | 2000 | Per-command timeout |
| `MAP_REDIS_MAX_RECONNECT_ATTEMPTS` | 5 | Reconnect attempts before the state becomes `unavailable` |
| `MAP_REDIS_RECONNECT_BASE_DELAY_MS` | 200 | First reconnect delay |
| `MAP_REDIS_RECONNECT_MAX_DELAY_MS` | 5000 | Reconnect delay cap |

The client uses `lazyConnect: true`, `maxRetriesPerRequest: 0`, `enableOfflineQueue: false`, and `retryStrategy: () => null`. The service owns reconnection explicitly, using exponential backoff. Commands fail fast instead of queuing while offline.

Connection states, from `getState()`:

```text
disconnected -> connecting -> connected
                   |            |
                   v            v
              reconnecting <-> unavailable
```

State rules:

- `connected` is the only state where reads/writes are attempted.
- `reconnecting` means an attempt is scheduled or in progress; commands still degrade.
- `unavailable` means reconnect attempts were exhausted. The client does not keep scheduling timers in this state.
- `ping()` performs a real Redis `PONG` probe and returns `false` for any unusable state or command failure.

### 2.2 Event bridge client

Implementation: `src/infrastructure/workers/redis-event-bridge.ts`.

The bridge uses **two separate Redis connections**:

- one for stream commands (`XREADGROUP`, `XACK`, `XPENDING`, `XCLAIM`/`XAUTOCLAIM`, `XADD`),
- one dedicated Pub/Sub subscriber for `delivery:lifecycle`.

This is required because ioredis forbids regular commands on a subscribed connection.

The bridge has its own connection state and backoff. It is started in `src/index.ts`, and `/health/ready` reports it as `eventBridge`.

---

## 3. Key namespaces and TTLs

All cache values written through `RedisCache` receive the prefix `map:`. Telemetry aggregates use the same `map:` prefix but are hashes managed by a Lua script. Streams and the DLQ are top-level Redis keys and do **not** use the `map:` prefix.

### 3.1 Deterministic cache keys

| Feature | Logical key pattern | Full Redis key example | Default TTL |
|---|---|---|---:|
| Autocomplete | `search:<tenant>:<user>autocomplete:<query>:<limit>:<city>:<coords>:<bbox>:<categories>:<type>:<language>` | `map:search:default:autocomplete:bole:8::9.010000,38.750000:bbox:12.2,37.2,13.1,38.2::all:` | 1800s (30m) |
| Route geometry | MD5 from `routeCacheNamespace()` | `map:<md5>` | 3600s (1h) |
| Reverse geocode | `reverse:<coordinateKey>:<radius>` | `map:reverse:9.010000,38.750000:50` | 86400s (24h) |
| Nearby search | `nearby:<coordinateKey>:<radius>:<category>:<limit>` | `map:nearby:9.010000,38.750000:500:all:10` | 900s (15m) |
| Recommendations | `recommendation:<coordHash>` plus `recommendation:index:*` and `recommendation:geo:*` | `map:recommendation:9.0100:38.7500` | 604800s (7d) |
| Route sessions | `session:<tenant>:<sessionId>` and `session:<tenant>:delivery:<deliveryId>` | `map:session:default:<id>` | 86400s (24h) |
| Matrix dispatch cache | hashed key built from profile, origins, destinations, tenant | `map:<hash>` | 30s |
| Rate limits | caller-derived key from `src/presentation/middleware/rate-limiter.ts` | `map:ratelimit:*` | policy-specific |
| Telemetry aggregate | caller cell key with `map:` prefix | `map:<cellKey>` | rolling by newest observation + retention |

Important key rules:

- **The autocomplete bbox is part of the cache key.** A Gondar rectangle cannot reuse an Addis rectangle's results.
- Route cache keys include the origin, all stops, destination, profile, alternatives, language, and a namespace derived from the OSRM Lua profile checksum. A rebuilt routing graph invalidates routes by changing the namespace.
- The base route cache is deliberately tenant-independent because road geometry is shared. Tenant-specific observed ETA evidence uses a separate tenant-scoped overlay key.
- Route session caches are tenant-scoped and keyed by both session id and delivery id.
- Metric labels never include cache keys, tenant ids, user ids, delivery ids, event ids, or paths. Those belong in structured logs.

### 3.2 TTL refresh caveat

TTLs are set on write. Reading a key does **not** currently refresh its TTL. A hot key can expire and be recomputed. Do not assume read access extends freshness.

### 3.3 Revision cache

Individual route revision lookup is not cached separately. Only the active session is cached. Historical revisions come from PostgreSQL.

---

## 4. Cache semantics an agent can rely on

### 4.1 Read-through behavior

`RedisCache.get<T>()`:

- returns `null` when Redis is unusable,
- returns `null` on a real miss,
- returns parsed JSON on a hit,
- logs and returns `null` on parse or command error.

`RedisCache.getAndSet(key, factory, ttl)` is read-through: miss or unavailable cache runs the factory, then attempts to write. A failed write is not an error to the caller.

`RedisCache.delPattern()` uses `SCAN`, not `KEYS`, and deletes in batches. It is used for broad autocomplete invalidation. It can return `0` when Redis is unavailable.

### 4.2 Graceful degradation rules

When Redis is unavailable:

| Operation | Behavior |
|---|---|
| `get`, `mget`, `exists` | return miss/empty/false |
| `set`, `del`, `delPattern` | no-op, counted as `unavailable` |
| `increment` | returns 0 |
| `incrementWithTtl` | throws; rate limiter switches to a bounded in-process counter and increments `map_rate_limit_cache_fallbacks` |
| telemetry aggregation | throws `503 TELEMETRY_UNAVAILABLE` |
| cache-backed HTTP reads | recompute from DB/provider; may be slower but correct |

An agent should therefore expect `cached: false` or a cache-miss metric during Redis outages. That is not necessarily an application error.

### 4.3 Observability

`RedisCache` records `map_cache_operations` with coarse labels:

```text
operation: get | mget | set | del | del_pattern | exists | increment |
            increment_with_ttl | increment_with_ttl_expire
result:    hit | miss | ok | error | unavailable
```

Use `/metrics` to inspect these. Never use a cache key as a metric label.

Use `/health/ready` to check real dependency health. `/health/live` is process-only and does not prove Redis works.

---

## 5. Delivery lifecycle stream

Implementation: `src/infrastructure/workers/redis-event-bridge.ts`.

### 5.1 Redis objects

| Name | Type | Purpose |
|---|---|---|
| `delivery:lifecycle:stream` | Stream | Canonical event queue consumed by the map service |
| `delivery:lifecycle` | Pub/Sub channel | Compatibility ingress; messages are copied into the stream |
| `map-service` | Consumer group | The map service's stream consumer group |
| `delivery:lifecycle:dlq` | Stream | Dead-letter stream for invalid or repeatedly failing events |
| `delivery:lifecycle:attempts:<streamId>` | Hash | Per-message attempt counter and last error, TTL 24h |

External producers should publish **directly to the stream** with stable event ids. The Pub/Sub channel is a bridge for compatibility, not the preferred path.

### 5.2 Event envelope

Stream entries contain a `data` field with a JSON payload and coarse fields used for dead-letter metadata:

```json
{
  "data": "{\"type\":\"DELIVERY_COMPLETED\",\"eventId\":\"...\",\"deliveryId\":\"...\",\"tenantId\":\"...\",\"timestamp\":\"...\"}",
  "eventId": "...",
  "tenantId": "...",
  "type": "DELIVERY_COMPLETED",
  "deliveryId": "..."
}
```

Required fields after parsing:

- `type`: one of `DELIVERY_CREATED`, `DELIVERY_COMPLETED`, `DELIVERY_CANCELLED`, `ADDRESS_CORRECTED`, `DELIVERY_FAILED_LOCATION`, `DRIVER_HELP_REQUESTED`
- `deliveryId`: non-empty string

Optional but important: `eventId`, `tenantId`, `routeSessionId`, coordinates, `placeId`, `locationId`, `userId`, `vehicleType`, `reason`, `firstAttempt`, `timestamp`.

### 5.3 Freshness validation

Events are rejected to the DLQ when:

- required fields are missing,
- JSON is invalid,
- `timestamp` is unparseable,
- timestamp is more than `MAP_CONFIDENCE_FUTURE_SKEW_SECONDS` in the future (default 60s),
- timestamp is older than `MAP_CONFIDENCE_MAX_EVENT_AGE_SECONDS` (default 30 days).

This prevents replaying ancient delivery outcomes and accidentally corrupting location confidence.

### 5.4 Retry and DLQ behavior

- Batch size: `MAP_EVENT_STREAM_BATCH_SIZE` (default 20).
- Block time: `MAP_EVENT_STREAM_BLOCK_MS` (default 1000).
- Idle claim age: `MAP_EVENT_STREAM_MAX_IDLE_MS` (default 30000).
- Max attempts: `MAP_EVENT_STREAM_MAX_ATTEMPTS` (default 5).
- Pending entries are reclaimed with `XAUTOCLAIM` when available, otherwise `XPENDING` + `XCLAIM`.
- Attempt state gets a 24h TTL.
- Invalid or exhausted events are added to `delivery:lifecycle:dlq`, ACKed on the main stream, and counted in `map_delivery_events_dead_lettered`.

DLQ entries preserve the original stream id, event id, tenant, delivery id, type, reason, attempt count, error, and original data.

### 5.5 Stable event IDs

Pub/Sub messages without an explicit `eventId` get a deterministic id:

```text
pubsub:sha256(type|tenantId|deliveryId|rawMessage)
```

Confidence fallback events also use deterministic ids derived from type, tenant, delivery, coordinate hash, timestamp, place/location/user ids, reason, and first-attempt flag.

An agent integrating with this system must send a stable `eventId` from the producer. This makes confidence application exactly-once end to end when combined with the consumer's idempotent handling.

### 5.6 Retention

Retention runs periodically inside the consume loop.

| Setting | Default |
|---|---:|
| `MAP_EVENT_RETENTION_SWEEP_INTERVAL_MS` | 60000 |
| `MAP_EVENT_RETENTION_BATCH_SIZE` | 500 |
| `MAP_EVENT_STREAM_RETENTION_MAX_AGE_SECONDS` | 604800 (7d) |
| `MAP_EVENT_STREAM_RETENTION_MAX_ENTRIES` | 50000 |
| `MAP_EVENT_DLQ_RETENTION_MAX_AGE_SECONDS` | 2592000 (30d) |
| `MAP_EVENT_DLQ_RETENTION_MAX_ENTRIES` | 10000 |

Retention preserves pending messages. It trims by age first, then by max entries, and never deletes entries that are still pending in `map-service`.

### 5.7 Stream metrics

Useful `/metrics` names:

```text
map_event_stream_errors
map_event_stream_reconnects
map_event_retention_errors
map_event_retention_sweeps
map_event_stream_entries
map_event_stream_entries_trimmed
map_event_dlq_entries
map_event_dlq_entries_trimmed
map_event_stream_pending_preserved
map_delivery_event_pending
map_delivery_event_oldest_pending_age_ms
map_delivery_events_enqueued
map_delivery_event_enqueue_errors
map_delivery_events_processed
map_delivery_events_failed
map_delivery_events_ack_failed
map_delivery_events_dead_lettered
map_delivery_event_processing_ms
```

Interpretation:

- rising `map_delivery_event_pending` and `oldest_pending_age_ms` means consumers are falling behind or failing.
- `map_delivery_events_dead_lettered{reason="STALE_EVENT"}` suggests producer timestamp problems.
- `map_delivery_events_ack_failed` means business handling succeeded but ACK did not; messages may be reclaimed and handled again, so downstream effects must tolerate duplicate delivery.
- `map_event_stream_entries_trimmed` and `map_event_dlq_entries_trimmed` are normal maintenance, not data deletion bugs.

---

## 6. Telemetry aggregation

Implementation: `src/infrastructure/cache/redis-telemetry-aggregator.ts`.

`RedisTelemetryAggregator` stores time-bucketed speed evidence in Redis hashes. Writes use a Lua script (`AGGREGATE_SCRIPT`) pipelined with `EVAL`.

For each cell key, the hash stores:

```text
tenantId              first write only
profile               first write only
bucketStartMs         first write only
observationCount      HINCRBY
speedSumKmh           HINCRBYFLOAT
minSpeedKmh           minimum observed
maxSpeedKmh           maximum observed
firstObservedAtMs     earliest observation
lastObservedAtMs      latest observation
lastBearingDegrees    latest bearing when supplied
```

The script sets expiry to:

```text
PEXPIREAT key (lastObservedAtMs + retentionMs)
```

The retention window comes from `MAP_TELEMETRY_RETENTION_SECONDS` (default 3600s, clamped to 600–86400; see `src/infrastructure/config/index.ts`). Because expiry is recalculated from the newest observation, active cells stay alive while stale cells expire.

Important agent rules:

- Telemetry aggregation is **evidence**, not canonical traffic truth. It needs a minimum number of samples (`MAP_TELEMETRY_MIN_SAMPLES`, default 3) before consumers use it.
- Telemetry is tenant-private for observed ETA overlays. Do not share raw tenant telemetry across tenants.
- `readMany()` returns `null` for unavailable Redis; `aggregateMany()` throws when Redis cannot serve the write.
- `map_telemetry_evidence_lookups`, `map_telemetry_lookup_fanout`, `map_telemetry_lookup_duration_ms`, `map_telemetry_pings`, and `map_telemetry_ingest_errors` are the relevant metrics.

---

## 7. What an AI agent must not assume

1. **Do not assume Redis contains canonical data.** Read PostgreSQL for authoritative state.
2. **Do not assume a cache hit is current.** TTLs are finite and are not refreshed on read.
3. **Do not assume cache invalidation is instantaneous.** Broad invalidation uses `SCAN` and is best-effort when Redis is degraded.
4. **Do not put secrets in browser builds.** Only `pk_live_` public API keys may be embedded in the web app.
5. **Do not use query-string API keys except for tiles/styles/fonts.** Protected map APIs require `X-API-Key` or `Authorization: Bearer`.
6. **Do not treat Pub/Sub as the canonical event path.** Publish directly to `delivery:lifecycle:stream` with a stable `eventId`.
7. **Do not assume at-most-once execution.** ACK failures and pending claims can duplicate handling; consumers should be idempotent.
8. **Do not add high-cardinality metric labels.** Tenant, user, delivery, session, event, cache key, and path identifiers must stay in structured logs.
9. **Do not bypass bbox filtering when querying autocomplete.** The bbox order is `minLatitude,minLongitude,maxLatitude,maxLongitude`; it is a coordinate rectangle, not an administrative boundary.
10. **Do not call `/health/live` a dependency check.** Use `/health/ready`.

---

## 8. Quick verification recipe

Local Compose service is exposed on port `7860` by default.

```bash
# Process only; does not prove Redis works.
curl -fsS http://127.0.0.1:7860/health/live

# Real PostgreSQL, Redis, event bridge, and route provider checks.
curl -fsS http://127.0.0.1:7860/health/ready

# Operation and stream metrics.
curl -fsS http://127.0.0.1:7860/metrics | grep -E 'map_cache_operations|map_delivery_event|map_event_|map_telemetry_'
```

For direct Redis inspection inside Compose:

```bash
docker compose exec map-redis redis-cli -n 1 --scan --pattern 'map:*' | head
docker compose exec map-redis redis-cli -n 1 XLEN delivery:lifecycle:stream
docker compose exec map-redis redis-cli -n 1 XINFO GROUPS delivery:lifecycle:stream
docker compose exec map-redis redis-cli -n 1 XLEN delivery:lifecycle:dlq
```

Use these controls only for local diagnosis. Do not modify production streams or cache keys as a debugging shortcut.
