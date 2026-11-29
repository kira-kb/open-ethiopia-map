# Open Ethiopia Map — Production Upgrade Roadmap

**Scope:** Open Ethiopia Map only. Do not modify Pack-Man, customer apps, driver apps, Telegram apps, or any other consuming application.  
**Rule:** Move to the next phase only after the current phase passes its gate. Update `docs/PHASE_TRACKER.md` at every gate.

---

## Roadmap summary

| Phase | Goal | Gate | Current status |
|---|---|---|---|
| Phase 0 | Read-only architecture audit and issue register | Report delivered; approval obtained | Complete |
| Phase 1 | Secure the service: auth, secrets, tenant isolation, IDOR, Redis namespaces, key storage, hardening | All P0 security tests pass; public map rendering still works; migration reviewed | Complete; user approved Phase 2 |
| Phase 2 | Routing correctness and safety | No fake successful routes; restrictions enforced; failover respects profiles | Complete; user approved Phase 3 |
| Phase 3 | Route-session integrity and cache architecture | Database state correct even with Redis unavailable; session tests pass | Complete; user approved Phase 4 |
| Phase 4 | Matrix, dispatch, and map-matching reliability | Every response identifies real / estimated / partial / unavailable | Complete; user approved Phase 5 |
| Phase 5 | Traffic telemetry and location confidence | No duplicate confidence counting; telemetry aggregates evidence | Complete; Phase 5 gate approved by user |
| Phase 6 | Search, nearby places, and geospatial performance | Search correctness and performance measured | Complete; gate verified |
| Phase 7 | Production infrastructure and observability | Readiness, metrics, Redis recovery, migrations, docs verified | Complete; gate verified |
| Phase 8 | Production-readiness audit | No critical security, routing-safety, or data-integrity failures | Audit complete; no critical failures remain, but final readiness decision is NO-GO pending target-rate load evidence and deployment prerequisites. Gaz-8 local/fake audit is complete with a separate NO-GO addendum |

---

## Phase 0 — Architecture audit

Complete. Outputs:

- Architecture audit report delivered in chat.
- Ordered issue register: P0 / P1 / P2.
- Approval received for Phase 1.
- No files modified during Phase 0.

---

## Phase 1 — Secure Open Ethiopia Map

### Goal

Make authentication, authorization, API-key management, tenant isolation, and operational configuration production-safe without breaking public map rendering.

### Ordered workstreams

1. Prepare tracker and roadmap.
2. Inventory secrets and rotation plan.
3. Add validated production configuration and fail startup on missing secrets.
4. Rewrite API-key authentication with exact, normalized path allowlists.
5. Remove insecure fallback authentication and query-string auth on protected routes.
6. Add database-backed API keys with hashed secrets, expiration, revocation, rotation, tenant association, permissions, and audit records.
7. Introduce tenant context and propagate it into use cases, repositories, and cache keys.
8. Add tenant-owned schema changes and migration; keep shared geographic reference data global.
9. Fix saved-place IDOR.
10. Remove caller-controlled dispatch Redis namespaces.
11. Add admin-only POI mutation and scraping protection.
12. Add per-key, tenant, and route-class rate limits; production CORS allowlist; CSP.
13. Rewrite security tests; run full regression suite.
14. Update documentation only after implementation verification.
15. End-of-phase report and gate review.

### Gate evidence

- Authentication bypass tests pass.
- Missing, invalid, expired, revoked, and rotated key tests pass.
- Cross-tenant and cross-user tests pass.
- Redis namespace isolation tests pass.
- Production startup without required secrets fails.
- Public tiles, styles, fonts, health, and frontend rendering continue to work.
- Migration reviewed and applied on a fresh database.
- `npx tsc --noEmit` and `npm test` pass.
- No hardcoded production secrets remain.

### Phase 1 verification record (2026-11-26)

- Root and web TypeScript checks passed; `npm test` passed 99/99 across 16 files.
- Prisma schema validated; baseline migration applied successfully to a fresh PostgreSQL 16 container.
- Live HTTP smoke check: public style and font assets returned 200 without a key, protected route returned 401 with no key, and the vector tile request returned 404 only because PMTiles data is absent in the local dev run (no auth failure).
- Production startup without required admin configuration exited 1 with a clear validation error.
- Compromised plaintext credentials are no longer present in repository files; they are denied by SHA-256 fingerprint and must be rotated operationally.

---

## Phase 2 — Routing engine correctness and safety

### Goal

Ensure every successful route comes from a valid supported provider and obey legal/road restrictions.

### Workstreams

1. Disable synthetic emergency fallback by default; return explicit degraded/failed response.
2. Distinguish actual road route, estimated distance, unavailable route, unsupported profile, and provider failure.
3. Enforce `isLegalProfile === false` and `isBlocked === true` with machine-readable codes.
4. Fix GraphHopper profile mapping; disable unsupported profiles.
5. Add independent provider health checks, latency tracking, observable failover, and context-preserving provider-change events.
6. Validate provider response geometry and metadata after the response.
7. Bound route request size with `maxRoutePoints` and maximum stops.

### Gate evidence

- OSRM unavailable, GraphHopper unavailable, both unavailable, timeout, unsupported profile, restricted road, blocked intersection, and oversized request are tested in `tests/unit/routing-safety.spec.ts`.
- No fake successful road navigation is returned; synthetic fallback is not wired into runtime routing and is rejected at the application boundary and in cached data.
- Provider failures are visible to API consumers via typed HTTP errors and to operators via context-preserving events and health/latency details.
- Verified 2026-11-26: root and web `tsc --noEmit` passed; `npm test` 113/113 passed; focused routing suite 27/27 passed.

---

## Phase 3 — Route-session integrity and cache architecture

### Goal

Make route-session persistence authoritative even when Redis is unavailable.

### Workstreams

1. Idempotent session creation by tenant and `deliveryId` using database uniqueness and conflict handling.
2. One canonical route cache key builder shared by planning and session creation.
3. Tenant- and status-aware session reads with safe DB fallback.
4. Transactional, concurrency-safe replanning with optimistic conflict response.
5. Complete session and delivery-index cache invalidation on close.
6. Tenant-aware Redis key architecture; separate shared geographic cache data.

### Gate evidence

- Concurrent and repeated creation, canonical key equality, cache-hit auditing, stale/closed cache rejection, concurrent replan conflicts, conditional close, cross-tenant denial, and Redis-outage DB fallback are covered in `tests/unit/route-session-integrity.spec.ts`.
- Verified 2026-11-26: root and web `npx tsc --noEmit` passed; `npm test` 18 files, 128/128 passed; focused route-session suite 15/15 passed; `npx prisma validate` passed.
- No Prisma migration was required; existing composite uniqueness on `(tenantId, deliveryId)` and `(sessionId, version)` is unchanged.

---

## Phase 4 — Matrix, dispatch, and map-matching reliability

### Goal

Make matrix, dispatch, and map-matching responses accurately describe their evidence.

### Workstreams

1. Remove map-matching fake success; distinguish matched, partially matched, and unmatched.
2. Mark matrix fallback estimates explicitly; prevent assignment from low-confidence estimates inside map service.
3. Bound matrix dimensions, cell counts, TTL, and quotas.
4. Add bounded concurrency to dispatch matrix chunks while preserving deterministic ordering.
5. Define one canonical vehicle-profile definition: `bajaj`, `car`, `bike`, `truck`, `any`.

### Gate evidence

- OSRM success/timeout, invalid candidates, stale GPS, unsupported vehicle, large matrix, partial results, fallback ranking, concurrent dispatch, and map-match failure tests pass.
- Verified 2026-11-26: focused Phase 4 suite 40/40 and full `npm test` 145/145 passed; root/web `npx tsc --noEmit` and `npx prisma validate` passed.

---

## Phase 5 — Traffic telemetry and location confidence

### Goal

Aggregate evidence instead of overwriting it, and process confidence events exactly once.

### Workstreams

1. Replace last-writer-wins telemetry with time-bucketed aggregation or Redis Streams.
2. Add retention, observation count, time range, and freshness.
3. Establish one authoritative confidence event path with event IDs and deduplication.
4. Use atomic SQL increments or transactional aggregation.
5. Define explainable confidence semantics, time decay, and low-sample protection.
6. Add retry, dead-letter, lag monitoring, and Redis outage recovery.

### Gate evidence

- Duplicate events, retries, concurrent workers, stale telemetry, conflicting samples, and Redis recovery tests pass.
- Verified 2026-11-26: focused Phase 5 suite 16/16 and full `npm test` 158/158 passed; root/web `npx tsc --noEmit`, `npx prisma validate`, fresh PostgreSQL migration deployment, and live Redis/PostgreSQL checks passed.
- Final remediation verification: all seven Phase 5 batches passed; focused Batch 7 suite 8/8, full `npm test` 204/204, root/web `npx tsc --noEmit`, `npx prisma validate`, `git diff --check`, and fresh/legacy/recovery PostgreSQL migration rehearsals passed. User approved the Phase 5 gate after Batch 7.

---

## Phase 6 — Search, nearby places, and geospatial performance

### Goal

Improve search accuracy, nearby lookup, and geospatial performance.

### Workstreams

1. Remove 2-decimal coordinate rounding from location-sensitive cache keys.
2. Use geospatial index strategy (PostGIS, Redis GEO, geohash) and bounding-box filtering.
3. Review ILIKE text search; add trigram/GIN indexes where beneficial.
4. Eliminate nested Redis GET loops for nearby recommendation grids.
5. Keep ranking in map service and expose explainable/degraded result states.
6. Restrict POI ingestion/scraping and validate imported data.

### Gate evidence

- Nearby, autocomplete, Ethiopian place-name, concurrent search, cache hit/miss, and large POI benchmark results recorded.
- Verified 2026-11-26: focused Phase 6 suite 14/14 and full `npm test` 218/218 passed; root/web `npx tsc --noEmit`, `npx prisma validate`, and `git diff --check` passed.

---

## Phase 7 — Production infrastructure and observability

### Goal

Make deployment, failure detection, and operation reliable.

### Workstreams

1. Checked-in Prisma migrations; `prisma migrate deploy`; fail startup on migration error.
2. One shared Prisma client factory and explicit pooling.
3. Redis bounded reconnect/backoff, recovery, connection-state logs.
4. `/health/live` and `/health/ready` with real dependency checks.
5. Replace noop metrics with real metrics; avoid high-cardinality labels.
6. Propagate correlation IDs with tenant and redacted key identifier.
7. Bound raster tile disk cache with eviction and source validation.
8. Same-origin frontend config; no private browser keys.
9. Update README, deployment docs, env docs, AGENTS.md, provider docs, API docs.

### Gate evidence

- Readiness, metrics, migration deployment, correlation propagation, and tile-cache bounds verified. Redis recovery tests from the prior remediation batches remain green; no new live outage rehearsal was added.
- `/health/live` is process-only; `/health/ready` probes PostgreSQL, Redis, and provider health. `/health` keeps its existing response shape. Protected endpoints still require header/bearer keys; health, metrics, docs, portal, and public tile/style/font paths remain open by exact path.
- Metrics remain bounded and low-cardinality. Correlation IDs, tenants, and hashed key identifiers appear only in structured logs, never metric labels.
- Raster tiles validate PNG/JPEG bytes and size, use an expired/LRU bounded cache, preserve operator-managed `data/tiles`, and return explicit `400`/`502`/`504` failures. `X-Tile-Cache-Status` is additive.
- Browser builds default to same-origin API URLs and reject non-`pk_live_` public keys.
- Verified 2026-11-26: focused Phase 7 suite 11/11; tile/auth/observability suite 40/40; security-config + Phase 7 suite 19/19; `npm test` 26 files 229/229; root/web `npx tsc --noEmit`; `npx prisma validate`; `git diff --check`; `docker compose config --quiet`. No live container restart or production deploy was executed.
- `docs/PHASE_TRACKER.md` updated with checklist, evidence, changed-file log, and test-results log; Phase 8 started after explicit approval and is now complete with the final decision recorded in `docs/PHASE8_FINAL_REPORT.md`.

---

## Phase 8 — Production-readiness audit

### Goal

Independently verify all previous phases before declaring production readiness.

### Workstreams

1. Security tests.
2. Routing correctness tests.
3. Session integrity tests.
4. Matrix and map-matching tests.
5. Traffic and confidence tests.
6. Geospatial search tests.
7. Infrastructure tests.
8. Load and failure testing with measured baselines.
9. Final report with improvements, remaining issues, failed tests, security findings, performance results, migration status, deployment/rollback instructions, required env vars, and readiness assessment.

### Gate evidence

- No critical security, routing-safety, or data-integrity test is failing.
- Performance targets are based on measured baseline, not invented numbers.
- 2026-11-26: security workstream passed 67/67 focused tests; invalid submitted credentials are logged only as hash fingerprints.
- 2026-11-26: routing workstream passed 71/71 focused tests; no profile remapping, no synthetic route success, and explicit provider failures.
- 2026-11-26: session, matrix/matching, and traffic/confidence workstreams passed 21/21, 44/44, and 41/41 focused tests; duplicate confidence events are tenant-scoped and provider failures remain explicit.
- 2026-11-26: geospatial search workstream passed 22/22 focused tests; coordinate, tenant, and user cache separation and additive degraded-state metadata remain covered.
- 2026-11-26: infrastructure workstream passed 58/58 focused tests; root/web TypeScript, Prisma validation, Compose config, and diff checks passed.
- 2026-11-26: repository-wide audit fixed five critical gaps; a combined 9-file, 126/126 focused run passed. Public keys are read-only, map matching fails explicitly for non-motorized profiles, history exposes the revision chain, confidence IDs are payload-stable, and cache invalidation is tenant-scoped.
- 2026-11-26: fresh-database rehearsal found and fixed a broken Phase 6 index migration; all three checked-in migrations now apply cleanly to PostgreSQL 16 and status reports up to date.
- 2026-11-26: isolated live run found and fixed a Pub/Sub/stream connection conflict in `RedisEventBridge`; zero setup failures after the fix.
- 2026-11-26: measured isolated baselines recorded: 360/360 normal requests at 12.03 RPS with p95 `34.46ms`; 30/30 explicit `503 ROUTING_UNAVAILABLE` under provider failure; 48/48 degraded-success with Redis down and `/health/ready` 503. The documented 150 RPS target was not exercised at target rate.
- 2026-11-26: final full verification passed `npm test` 26 files, 249/249; root/web `npx tsc --noEmit`; `npx prisma validate`; `docker compose config --quiet`; `git diff --check`.
- Audit gate closed with NO-GO production-readiness decision in `docs/PHASE8_FINAL_REPORT.md`: no critical security/routing/data-integrity failures remain, but target-rate performance evidence and deployment prerequisites are not complete.

### Gazetteer Phase 8 addendum

- 2026-11-27: Gaz-8 local/fake-based tests completed after explicit approval: focused 41/41 and full 366/366, plus root/web typechecks, Prisma validation, Compose config, and diff check.
- Evidence covers interrupted import, unverified archive refusal, cache/DB/hierarchy failure behavior, Amharic/Afaan Oromo/Somali/Tigrinya fixtures, point-to-record hierarchy negatives, and synthetic search/routing coexistence only.
- Separate `NO-GO` decision recorded in `docs/PHASE8_FINAL_REPORT.md` and `docs/PHASE_TRACKER.md`; no production verification, applied gazetteer data, verified recovery, polygon containment, nationwide coverage, or target-rate throughput evidence was produced.
- Documentation-only remediation checklist recorded in `docs/PHASE8_REMEDIATION_PLAN.md`; no workstream is implemented, approved, or executed by that plan.
- Operator/external evidence template recorded in `docs/PHASE8_OPERATOR_EVIDENCE_CHECKLIST.md`; WS-3/WS-4/WS-5 fields remain PENDING and no evidence was collected or accepted.

---

## External dependencies

These may be documented but must not be implemented in this repository:

- Pack-Man publishing all delivery lifecycle events from every status boundary.
- Customer/driver/Telegram apps removing client-side route fallbacks.
- Driver app sending `lastSeenAt` for dispatch candidates.
- Any consuming application changing its vehicle vocabulary.

Open Ethiopia Map must expose canonical signals and explicit degraded states; it must not depend on external changes to remain internally correct.
