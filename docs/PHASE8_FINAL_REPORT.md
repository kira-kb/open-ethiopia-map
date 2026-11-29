# Phase 8 final report — Open Ethiopia Map

**Date:** 2026-11-26  
**Scope:** `open-ethiopia-map` only. No Pack-Man, customer, driver, Telegram, or other repository was modified. No commit, push, deploy, or publish was performed. Existing staged/unstaged work was preserved.

**Summary:** All seven focused verification workstreams pass, the repository-wide audit fixes are verified, the full test suite passes, and a fresh migration rehearsal plus isolated HTTP load/failure baselines are recorded. No critical security, routing-safety, or data-integrity failure remains in this repository. The documented `>=150 RPS` with `p95 < 80ms` target was **not** exercised at target rate, and production rollout prerequisites remain open. The final decision is **NO-GO**.

---

## 1. Improvements

- **Security and tenant isolation**
  - Public API keys are read-only (`search:read`, `tiles:read`, `route:read`), cannot assert `x-user-id`, and cannot be created with private/mutating permissions.
  - Invalid submitted credentials are logged as SHA-256 fingerprints, never as raw key prefixes.
  - Protected routes keep header/bearer API-key auth and exact-path public exceptions; query-string keys remain rejected on protected endpoints.
  - Search cache invalidation is tenant-scoped and glob-escaped; transport keys, tenants, corridors, and entity identifiers remain out of metric labels.

- **Routing truthfulness**
  - Cycling/walking map matching returns explicit `PROFILE_NOT_SUPPORTED` and never contacts the motorized-only OSRM graph under a non-motorized label.
  - Provider exhaustion returns `503 ROUTING_UNAVAILABLE`; no synthetic route success is reported.
  - Readiness probes no longer trip the routing circuit breaker or change provider eligibility.
  - Cycling/walking matrices remain explicitly `estimated`, and dispatch assignment stays disabled for those estimates.

- **Session and event integrity**
  - Route-history DTOs include additive `previousRevisionId`, making the immutable revision chain visible over HTTP.
  - Delivery vehicle aliases normalize to canonical session profiles.
  - Fallback confidence event IDs are SHA-256 hashes of the full semantic payload, so distinct events with identical coarse fields do not collapse.
  - `RedisEventBridge` now uses one connection for stream commands and a separate connection for Pub/Sub. The isolated live run logged `RedisEventBridge attached...` with zero setup failures; the prior repeated `Connection in subscriber mode...` failures are fixed.

- **Deployment correctness**
  - The Phase 6 search-index migration was corrected after a real fresh-database failure. Immutable `map_concat_ws` and `map_array_to_string` wrappers now back both the GIN indexes and the repository query expressions.
  - Fresh `npm run db:migrate:deploy` applied all three checked-in migrations to PostgreSQL 16 and `npm run db:migrate:status` reported up to date.
  - Startup remains fail-closed when migrations fail or when `GRAPHHOPPER_API_KEY` is absent under the default provider configuration.

- **Measured evidence**
  - Added isolated local HTTP load/failure evidence with deterministic upstream stubs: latency percentiles, RPS, endpoint/status mix, PostgreSQL/Redis deltas, CPU/memory samples, and error/cache ratios.

---

## 2. Remaining issues

No critical security, routing-safety, or data-integrity failure remains. Open or non-blocking items:

1. **Target throughput unvalidated.** The documented `>=150 RPS` with `p95 < 80ms` target was not exercised at target rate. The measured baseline is 12.03 RPS with p95 `34.46ms`; it does not prove the target.
2. **Route-class rate limit.** The route endpoint is limited to 60 requests/minute per tenant/key. A sustained high-RPS routing workload needs a deliberate limit/key-distribution policy before target-rate validation.
3. **Redis reconnect budget.** The default five-attempt budget is exhausted in roughly six seconds. The measured 15-second outage left cache/event-bridge health `unavailable` even after Redis restarted. This matches the intentionally bounded design but requires `MAP_REDIS_MAX_RECONNECT_ATTEMPTS` tuning or a process restart for longer outages.
4. **Production migrations not applied.** The configured host database still reports three unapplied checked-in migrations. The fresh rehearsal validates the migration set; rollout remains a separate backup/deployment window.
5. **Stale Compose image.** The already-running Compose `map-server` returns 404 on `/health/live` and `/health/ready` and lacks `db:migrate:status`. It was not used as readiness evidence.
6. **External producer contract.** Producers must publish directly to `delivery:lifecycle:stream` with stable event IDs for end-to-end exactly-once confidence processing. This is outside this repository.
7. **Credential rotation.** Exposed credentials are denied by repository fingerprint, but provider-side rotation and replacement key issuance are operator tasks.
8. **Benchmarks are local/synthetic.** In-process Phase 6 benchmarks and isolated stub-backed HTTP baselines are not evidence from the production OSRM graph, live GraphHopper account, or production traffic shape.
9. **Failover events are diagnostic.** Provider-switch events are not persisted into session history; persisted immutable revisions remain the audit source.
10. **External app cleanup.** Client-side route fallbacks and non-canonical vehicle vocabularies must be removed by the consuming apps; this repository only exposes canonical signals and explicit degraded states.
11. **`MAP_REQUIRE_API_KEY` nuance.** It is validated in production, but API-key middleware is mounted unconditionally on protected map routes in all environments.
12. **Aggregate health nuance.** `/health` intentionally reports PostgreSQL as `unknown`; `/health/ready` performs the real database probe.

---

## 3. Failed tests

The **final** verification run has zero failing tests. Historical failures encountered and resolved during the audit:

| Failure | Type | Resolution |
|---|---|---|
| Phase 7 security-config tests failed because a legacy fake controller lacked `live()`/`ready()` | Product wiring | Guarded router registration; focused rerun 19/19 and full suite passed |
| Fresh PostgreSQL migration failed with `P3018` / `42P17` (`functions in index expression must be marked IMMUTABLE`) | Real deployment blocker | Added immutable SQL wrappers and matched repository expressions; fresh deploy and status passed |
| Combined audit rerun failed one Phase 6 assertion because `map_concat_ws(` contains the substring `concat_ws(` | Test assertion only | Changed assertion to reject only unwrapped functions; combined rerun 126/126 |
| Isolated live server repeatedly logged `RedisEventBridge setup failed` with `Connection in subscriber mode...` | Real runtime bug | Split Pub/Sub and stream connections; added regression; zero setup failures after fix |
| First load run had two client-side `status: 0` errors and contaminated provider-failure results (`429`/cache hits) | Harness only | Disabled stale keep-alive sockets, added a dedicated failure key, and used unique 6-decimal route coordinates; rerun clean |

Final verification: `npm test` 26 files, 249/249; combined audit-fix suite 126/126; infrastructure suite 58/58; root/web `npx tsc --noEmit`; `npx prisma validate`; `docker compose config --quiet`; `git diff --check`.

---

## 4. Security findings

- **Critical findings fixed:** public-key privilege overreach, public `x-user-id` assertion, over-privileged public-key admin creation, raw invalid-key-prefix logging, and tenant/glob-unsafe cache invalidation.
- **Verified controls:** exact-path auth exemptions, anonymous public tile/style/font rendering, revoked/rotated key rejection, tenant-derived request context, saved-place IDOR protection, and no query-string auth on protected endpoints.
- **Metrics:** bounded registry with high-cardinality labels dropped; correlation IDs, tenants, hashed key identifiers, paths, cell keys, delivery IDs, and key IDs stay in structured logs, not metric labels.
- **Production config:** fails closed on dev auth bypass, missing API-key requirement, missing CORS allowlist, and missing GraphHopper key when GraphHopper is the configured fallback.
- **Residual security work is operational:** rotate exposed credentials at providers, issue a restricted `pk_live_` browser key, and keep service/admin keys server-side only.

No critical security finding remains open in this repository.

---

## 5. Performance results

Environment: isolated local PostgreSQL 16, Redis, Node/ts-node service, and deterministic stubs for OSRM, Photon, and GraphHopper. These are local, controlled measurements, not production-routing evidence.

### Normal mixed load

- Duration 30s, target 12 RPS, 16 concurrent workers.
- **360/360 HTTP 200**; measured **12.03 RPS**; error rate **0**.
- Latency: **p50 16.69ms**, **p95 34.46ms**, **p99 46.53ms**, client max 2101.15ms.
- The max was a single client-observed outlier; no structured server request duration exceeded 200ms.
- Endpoint mix: autocomplete 135, nearby 90, route 45, readiness 45, metrics 45.
- Cache-hit ratio **0.75** across 180 cache-bearing responses.
- Stub calls: 90 OSRM route calls, 45 GraphHopper health calls, 0 Photon calls.

### Provider failure

- Duration 10s, target 3 RPS, dedicated API key, unique 6-decimal destinations.
- **30/30 `503 ROUTING_UNAVAILABLE`**; no `200`, `429`, or cache hit.
- Latency: p50 29.39ms, p95 43.85ms, p99 46.08ms; measured 3.10 RPS.
- Stub calls: 30 failed OSRM route calls and 30 unhealthy GraphHopper probes.

### Redis outage

- Duration 12s, target 4 RPS, autocomplete + nearby.
- **48/48 HTTP 200** by DB degradation; cache-hit ratio **0**.
- Latency: p50 38.73ms, p95 61.20ms, p99 68.85ms; measured 4.08 RPS.
- `/health/ready` returned **503 on 6/6** probes during the outage.
- The 15-second outage exceeded the bounded reconnect budget; recovery required a longer configured budget or process restart.

### Dependency and resource deltas (normal load)

| Resource | Measured |
|---|---|
| PostgreSQL transactions | +604 |
| PostgreSQL blocks hit / read | +38068 / +89 |
| PostgreSQL connections | +8 |
| Redis commands | +1237 |
| Redis hits / misses | +594 / +270 |
| Redis evictions / expiries | 0 / 0 |
| Node CPU / RSS during active load | 5.1%–13.7% / 220.7MiB–358.4MiB |
| PostgreSQL CPU / memory | 0.06%–0.39% / 38.21MiB–57.09MiB |
| Redis CPU / memory | 0.50%–1.48% / 12.53MiB–12.77MiB |

**Target status:** the documented `>=150 RPS` with `p95 < 80ms` target is **unvalidated**. No 150 RPS claim is made.

---

## 6. Migration status

- Checked-in migrations: `202611260001_phase1_security_tenant`, `202611260002_phase5_confidence_events`, `202611260003_phase6_search_indexes`.
- First fresh-database rehearsal failed on the Phase 6 migration with `P3018` / `42P17`.
- Fixed by immutable wrappers `map_concat_ws` and `map_array_to_string`; repository query expressions now use the same wrappers so the expression indexes remain usable.
- Fresh PostgreSQL 16 rehearsal then applied all three migrations; `npm run db:migrate:status` reported **Database schema is up to date**.
- `scripts/start.sh` applies migrations before listening; failure exits before the HTTP listener is created. There is no automated down-migration path.
- The configured host database still reports three unapplied migrations. Production rollout remains a separate backup/deployment/rollback window.

---

## 7. Deployment and rollback instructions

### Deployment

1. Back up PostgreSQL and record the currently deployed image digest.
2. Configure environment variables below, including a real `GRAPHHOPPER_API_KEY`; Compose fails closed when it is empty under the default fallback configuration.
3. Rotate exposed provider/admin credentials and issue a new origin-restricted `pk_live_` browser key for the web app.
4. Build a fresh image from current source; do not reuse the stale running Compose image.
5. Apply checked-in migrations with `npm run db:migrate:status` and `npm run db:migrate:deploy`, or let `scripts/start.sh` apply them before listening.
6. Restart the map service and verify:
   - `GET /health/live` → 200 `live`
   - `GET /health/ready` → 200 `ready`/`degraded`, with real PostgreSQL/Redis/provider checks
   - `GET /metrics` → bounded low-cardinality series
   - one sample route, autocomplete, and map-match request with the new service key
   - anonymous browser map rendering with the new public key
7. Re-run target-rate load testing against production-shaped providers before declaring the performance target met.

### Rollback

- Migrations are forward-only; there is no automated down migration.
- Stop the newly deployed image and redeploy the recorded prior image digest.
- If schema changes must be undone, restore the pre-deployment PostgreSQL backup first; do not point old code at a newer schema or new code at the restored old schema.
- Restart with the previous environment set and verify `/health/ready` again.
- Clear stale route/search caches if rolling back across a cache-namespace or profile-authority change.

No deployment or rollback was executed during this audit.

---

## 8. Required environment variables

Minimum production set:

- `NODE_ENV=production`
- `PORT` / `WEB_PORT`
- `MAP_DATABASE_URL` (and optional `MAP_DATABASE_URL_UNPOOLED`, pool/timeout settings)
- `MAP_REDIS_URL` and Redis timeout/reconnect settings; raise `MAP_REDIS_MAX_RECONNECT_ATTEMPTS` if outages longer than the default budget must self-recover
- `MAP_REQUIRE_API_KEY=true`, `MAP_DEV_AUTH_BYPASS=false`
- `ALLOWED_ORIGINS`
- `MAP_ADMIN_EMAIL`, `MAP_ADMIN_PASSWORD_HASH`, `MAP_ADMIN_PASSWORD_SALT`, `ADMIN_JWT_SECRET`
- `OSRM_BASE_URL`, `OSRM_ALLOW_PUBLIC_FALLBACK=false`
- `MAP_ROUTE_PROVIDER=osrm`, `MAP_ROUTE_PROVIDER_FALLBACK=graphhopper`
- `GRAPHHOPPER_BASE_URL`, `GRAPHHOPPER_API_KEY` (required by default fail-closed production config)
- `PHOTON_BASE_URL`, `PHOTON_TIMEOUT_MS`
- Tile-cache settings (`MAP_TILE_CACHE_ENABLED`, directory, byte/file/TTL limits) if raster caching is enabled
- Web build: `NEXT_PUBLIC_MAP_PUBLIC_API_KEY` containing only a restricted `pk_live_` key

See `.env.example` for the full bounded defaults.

---

## 9. Readiness assessment

- **Functional/security posture:** strong. No critical security, routing-safety, or data-integrity test is failing; the repository-level critical findings found during the audit were fixed and re-verified.
- **Verification posture:** strong for correctness. Seven focused workstreams, a combined nine-file audit suite, the full suite, TypeScript, Prisma validation, Compose validation, and diff checks all pass.
- **Migration posture:** improved but not deployed. The broken Phase 6 migration was found and fixed by fresh rehearsal; production application remains pending.
- **Performance posture:** measured but incomplete against the documented target. The isolated baseline is clean at 12.03 RPS with p95 34.46ms, but the `>=150 RPS` target was not exercised at target rate and the route-class limit needs a deliberate policy.
- **Operational posture:** conditional. Required keys/rotation, fresh image deployment, and migration rollout are outside the repository and were not performed. Redis outage recovery is intentionally bounded and needs tuning for longer outages.

---

## 10. Readiness decision

**NO-GO for production rollout at this time.**

Rationale: the documented throughput target is unvalidated, production migrations are not applied, and credential/deployment prerequisites remain open. This is not a finding of unresolved critical code defects; those were fixed and verified.

Reconsider the decision when all of the following are recorded:

1. Target-rate load test at `>=150 RPS` with measured `p95 < 80ms` against production-shaped providers and an explicit route-rate-limit policy.
2. Checked-in migrations applied to a backed-up production database with status verified.
3. Fresh image running `/health/live` and `/health/ready` successfully.
4. Provider/admin credentials rotated and a restricted public browser key issued.
5. External producers confirmed publishing stable-ID events directly to `delivery:lifecycle:stream`.
6. A documented rollback rehearsal completed for the exact deployment image and database backup.

---

## 11. Gazetteer Phase 8 addendum (local/fake-based audit)

**Decision: NO-GO for production rollout.** This addendum is separate from the core Phase 8 decision above and does not change it.

Recorded 2026-11-27 after explicit approval for Gazetteer Phase 8, audit sequence item 7. The local/fake-based test pass is complete; production verification was not performed.

Verified locally:

- Ethiopia/Addis fixtures for truncated PBF reads, interrupted batch callbacks, unverified archive refusal, and truthful dry-run failure reports.
- Redis/cache and DB/repository failure behavior on existing search paths: explicit failures, no fabricated autocomplete results, no fallback reverse-geocode address on DB failure, and no invented admin levels on hierarchy failure.
- Amharic, Afaan Oromo, Somali, and Tigrinya fixture evidence with preserved source names, alias ranking, and language/filter-safe cache keys.
- Point-to-record hierarchy evidence only: no `locationId` link means no admin levels, and no polygon/containment result is produced.
- Synthetic in-process search and route-planning coexistence with injected fakes and an in-memory cache.

Not verified:

- Production behavior, production-shaped load, and `>=150 RPS` target-rate evidence.
- Applied gazetteer import or live reconciliation; Phase 3 and Phase 4 remain dry-run-only.
- Real backup, restore, or recovery; geographic archive/DR Phase 7 remains blocked.
- Polygon/PostGIS containment, nationwide coverage, and live provider/admin workflows.

Verification recorded in `docs/PHASE_TRACKER.md`: focused Gaz-8 suite 41/41, `npm test` 40 files 366/366, root/web TypeScript checks, Prisma validation, Compose config, and diff check all passed. No live dependencies, apply path, schema change, deployment, or destructive git operation was performed.

A documentation-only remediation checklist is recorded in `docs/PHASE8_REMEDIATION_PLAN.md`. It does not implement or authorize any remediation workstream and does not change this NO-GO decision.
