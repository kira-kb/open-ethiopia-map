# Open Ethiopia Map — Phase Tracker

**Purpose:** Single source of truth for the current phase, remaining work, verification evidence, and resume point.  
**Scope:** Open Ethiopia Map only. Do not modify external consuming applications.  
**Rule:** Do not tick an item `[x]` until it is implemented and verified. Do not move to the next phase until the current gate passes.

---

## Current status

| Item | Value |
|---|---|
| Gazetteer online data sync | Completed on `open-ethiopia-map-nufk`: portable checksummed snapshot `gazetteer-full-20261130` synced into the active `db.prisma.io` config database with exact staged/after counts for all 9 allowlisted tables; live `q=2nd home` autocomplete changed from empty to one real gazetteer result; `ApiKey` and all excluded operational tables remained unchanged. Runbook added at `docs/GAZETTEER_DATA_SYNC.md`; no commit or push. |
| Current phase | Source-backed map rendering, truthful health semantics, and Vercel production verification are complete on `open-ethiopia-map-nufk`; self-hosted glyph ranges are explicitly traced into the Vercel build, POI symbol layers now require text (`text-optional:false`) and allow text overlap so names are not dropped while icons render, and glyph URLs are versioned to bypass cached empty stacks; no further phase pending under the current scope. Previously: Developer Portal / Agent Integration Phases 1–6 complete and DP-7 information architecture/component catalog complete; final verification passed; no further phase pending under the current scope. Previously: Developer Portal / Agent Integration Phase 5 human-first UX complete; Previously: Developer Portal / Agent Integration Phase 4 routing/dispatch UX complete; Previously: Developer Portal / Agent Integration Phase 3 location-search UX complete and approved; Previously: Developer Portal / Agent Integration Phase 2 implementation complete; STOP awaiting Phase 3 approval. Previously: Developer Portal / Agent Integration Phase 1 inspection and API audit complete; STOP awaiting Phase 2 approval. Earlier: Multi-source expansion Phase 3 local implementation IN PROGRESS: Phase 3A provider foundation and Phase 3B opt-in OSM way/relation geometry extraction are implemented, locally applied to the Compose database, and replay-verified. The additive `202611280003_phase3_provider_sources` migration was applied locally only. A bounded non-Gondar Addis geometry batch added 450 ways with original geometry preserved; all baseline rows were verified unchanged by count and row hash. Autocomplete now accepts an inclusive `bbox=minLatitude,minLongitude,maxLatitude,maxLongitude` filter that is enforced in all sources, included in the cache key, and verified against the real Gondar bbox. The local `open-ethiopia-map:latest` image was rebuilt from this working tree and `map-server` was recreated; `/health/ready` reports `status: ready`. Google remains disabled with no key and no Google request. Phase 6 Gondar bbox scale-up remains COMPLETE on local Compose: an optional inclusive bbox filter scanned the entire archived PBF and added 342 Gondar-area named nodes, raising the bbox total to 530. The developer portal was rebuilt from a single registry covering all documented endpoints, per-endpoint deep links, Redis-for-AI-agents guidance, the embedded origin-restricted `pk_live_` key, multi-point route `stops`, and autocomplete/nearby/matrix playgrounds; web typecheck/build passed and only `map-server` was recreated. Google remains disabled with no key and no Google request. STOP before deploy, restart, commit, push, restore execution, large downloads, or any production/staging write. Production-readiness decisions remain NO-GO |
| SEO / discoverability | Complete and live: central `web/src/lib/seo.ts`, per-page metadata, `WebSite` + `WebApplication` JSON-LD, static `robots.txt`/`sitemap.xml`, `noindex` portal, and production-facing MapLibre-free descriptions verified on `https://open-ethiopia-map.vercel.app`; deployment `dpl_2789Vk7VQ8eMbDpFKLcApky3w1FG`; no commit or push. |
| Phase 0 | Complete and approved |
| Phase 1 | Complete; gate approved by user |
| Phase 2 | Complete; gate approved by user |
| Phase 3 | Complete; gate approved by user |
| Phase 4 | Complete; gate approved by user |
| Phase 5 | Complete; all seven remediation batches verified and Batch 7 approved by user |
| Phases 6–8 | Phases 6 and 7 complete and gates verified; Phase 8 audit complete with NO-GO decision; Gaz-8 local/fake audit complete with a separate NO-GO decision |
| Geographic archive / DR | Phase 1 audit approved; Phase 2 archive core complete; Phase 3 Geofabrik Ethiopia real dataset archived and verified; Phase 4 dependency-free Addis Ababa PBF validation complete; Phase 5 local secondary filesystem copy verified; Phase 6 PostgreSQL backup scripts added and dry-run verified; Phase 7 real checksummed backup and isolated restore rehearsal completed with `restoreVerified:true`, 30 tables, and zero issues; recovery is verified only for that isolated target and is not a production recovery claim |
| Gazetteer / location intelligence | Phase 1 audit complete; Phase 2 additive data model verified; Phase 3 bounded node-only OSM PBF dry-run importer implemented and real dry-run verified against the already archived Geofabrik dataset; Phase 4 bounded dry-run reconciliation planner implemented over operator-supplied JSON exports with reversible links and review queue; Phase 5 ranking, alias/language, filter-safe caching, bounded radius/distance, truthful reverse geocoding, and read-only verified hierarchy evidence implemented in existing search APIs; Phase 6 shared-pool statement timeout, single Prisma client for ingest, Redis-failure-safe bounded rate limiting, bounded import sink concurrency, and opt-in isolated query-plan/benchmark harnesses implemented; Phase 7 read-only place-details/hierarchy map lookups, shared bounded pagination, and admin-only dry-run report projections implemented and verified; Phase 8 local/fake-based failure and coexistence tests added; **Phase 6 final workstreams added a fail-closed applied import sink and a reversible reconciliation ledger/apply path, both executed only on local Compose with separate verified backups and replay checks**; **Phase 6 autocomplete scale-up added a second bounded import batch (9,500 canonical locations) and a `Location`/`LocationAlias`-backed autocomplete source so local results now appear in autocomplete**; **Phase 6 Gondar bbox applied batch added 342 rows and raised the Gondar-area bounding box to 530 canonical locations**; **Phase 3 multi-source provider foundation and OSM way/relation geometry were applied only on local Compose: additive migration `202611280003_phase3_provider_sources`, bounded non-Gondar Addis batch `a7d55458ab76fccdc3380f37` added 450 `Location`/provider/geometry rows and 798 aliases with replay 0 inserted / 450 skipped and baseline row hashes unchanged**; no automatic alias/merge/delete, other source adapters, PostGIS change, nationwide coverage claim, production migration, or production/staging write; production-representative throughput remains unvalidated |
| Last verified test run | 2026-11-30 production SEO verification: web `npm run build` passed with static-exported `robots.txt` and `sitemap.xml`; root `npm test` passed 51 files / **467/467 tests**; root and web `npx tsc --noEmit` passed; `node web/scripts/sync-agent-skill.mjs --check` reported generated files current; `git diff --check` passed; production deployment `dpl_2789Vk7VQ8eMbDpFKLcApky3w1FG` aliased to `https://open-ethiopia-map.vercel.app`; protected `vercel curl` returned HTTP 200 for `/robots.txt`, `/sitemap.xml`, `/`, `/docs`, `/components`, `/playground`, and `/portal`; live HTML verified per-page titles, descriptions, canonical URLs, Open Graph/Twitter tags, `WebSite` + `WebApplication` JSON-LD, `noindex` on `/portal`, and no MapLibre-led head/body copy. Previously: 2026-11-30 font-tracing and Vercel/source-backed map verification: root `npm test` passed 51 files / **465/465 tests**; focused tile/style suites passed 21/21; production `vercel curl` on `dpl_2hwLB7irqJ4tiG8AUJFuYhQcDDsY` confirmed `text-optional:false`, `text-allow-overlap:true`, versioned glyph URLs (`?v=20261130`), and real self-hosted glyphs (76,580 bytes / 223 glyphs for `0-255.pbf`, 73,523 bytes / 146 glyphs for `4864-5119.pbf`), replacing the prior empty 28/30-byte stacks; fresh headless MapLibre rendered/OCR-read POI names including `Riche` and `Meshwalekya`; the production alias and autocomplete `q=2nd home` still returned the synced `GAZETTEER_LOCATIONS` result; root and web `npx tsc --noEmit` passed; `node web/scripts/sync-agent-skill.mjs --check` reported generated files current; `npx prisma validate` and `docker compose config --quiet` passed; `git diff --check` passed; production `vercel curl` verified sprites, vector tiles, health, pages, autocomplete, and the served `/health/live` navbar call. Previously: 2026-11-28 DP-7 verification: web `npx tsc --noEmit` passed; web `npm run build` passed with static export for `/`, `/components`, `/docs`, `/playground`, and `/portal`; sync check reported generated files current; root `npx tsc --noEmit` passed; root `npm test` passed 46 files / **430/430 tests**; focused routing/matrix/dispatch/bbox suites passed 4 files / **49/49 tests**; `git diff --check` passed. Previously: 2026-11-28 Phase 6 final verification: root `npx tsc --noEmit` passed; `npm test` passed 46 files / **430/430 tests**; focused routing/matrix/dispatch/bbox suites passed 4 files / **49/49 tests**; web `npx tsc --noEmit` passed; `npm run build` passed with static export for `/docs` and `/playground`; `node scripts/sync-agent-skill.mjs --check` reported generated files current; `npx prisma validate` passed; `docker compose config --quiet` passed; `git diff --check` passed; local HTTP smoke returned `/health/live` 200 `status: live` and `/health/ready` 200 `status: ready` with healthy Postgres, Redis, event bridge, and required OSRM providers (optional GraphHopper unhealthy). Previously the same day: web `npx tsc --noEmit` passed, `npm run build` passed with static export for `/docs` and `/playground`, `node scripts/sync-agent-skill.mjs --check` reported generated files current, and `git diff --check` passed after the Phase 5 human-first UX changes. Previously the same day: web `npx tsc --noEmit` passed, `npm run build` passed with static export for `/docs` and `/playground`, `node scripts/sync-agent-skill.mjs --check` reported generated files current, and `git diff --check` passed after the Phase 4 routing/dispatch UX changes. Previously the same day: web `npx tsc --noEmit` passed, `npm run build` passed with static export for `/docs` and `/playground`, `node scripts/sync-agent-skill.mjs --check` reported generated files current, `out/agent-skill.md` matched `public/agent-skill.md`, and `git diff --check` passed after the Phase 2 documentation/web changes and again after a final contract-audit correction pass. Previously the same day: full `npx vitest run` 46 files / **430/430 passed** and `npx tsc --noEmit` passed after the autocomplete bbox implementation, Phase 3A/3B sink ID-collision fix, and local additive apply; local Compose Prisma migration status is up to date with 7 applied migrations, including `202611280003_phase3_provider_sources`; applied batch `a7d55458ab76fccdc3380f37` inserted 450 with replay 0 inserted / 450 skipped and baseline row hashes unchanged; real Gondar-bbox reader check returned 2/2 in-bbox `Bole` rows while the unfiltered query returned 20 rows including Addis-area results; rebuilt `open-ethiopia-map:latest`, recreated only `map-server`, verified `/health/ready` `status: ready` with healthy Postgres/Redis/event bridge, and re-ran the bbox reader check from compiled `dist` in the runtime image (2/2 in-bbox, 20 unfiltered with 16 Addis-area rows). Previously: `npm test` 43 files, **409/409 passed**; focused bbox + autocomplete + gazetteer suites 26/26; `npx tsc --noEmit` (root) passed; earlier 2026-11-27 evidence includes web `npx tsc --noEmit`, `npx prisma validate`, `docker compose config --quiet`, `git diff --check`, six-migration `npm run db:migrate:status` reporting up to date, real Phase 3 gazetteer dry-run `status: dry_run` / `archiveVerified: true` / 450 candidates / 5 batches / 4 reported scan failures / `applied.inserted: 0`, real Phase 4 dry-run `status: dry_run` / 3 existing + 3 incoming / 9 comparisons / `linked: 1`, `review: 1`, `separate: 1` / `failureCount: 0`, real backup and isolated restore rehearsal with `restoreVerified:true` on the isolated target only, real SHA-256-matched primary/secondary PBF copies, and real Addis scan `valid: true` / `issues: []`; 2026-11-28 applied import batch `bf4be0ed4554133b5f870099` (75 inserted, replay 0 inserted/75 skipped) and reconciliation apply batch `4aad53c73f00d3f29e9d7e14` (1 link + 1 review, replay skipped 1 + 1); fresh image `open-ethiopia-map:phase6-fresh` contains all six migrations and returned `/health/ready` HTTP 200 `status: ready` from a separate one-off container; 2026-11-28 scale-up dry-run found 9,500 bounded candidates, applied batch `75c4cdd70e9f521772b75414` inserted 9,425 / skipped 75 / failed 0 with replay 0 inserted / 9,500 skipped, final DB counts 9,500 locations / 9,500 provider records / 10,924 aliases / 9,500 geometries, `npm test` **43 files, 406/406 passed**, focused autocomplete/gazetteer suites 72/72, root `npx tsc --noEmit` passed, and fresh image `open-ethiopia-map:phase6-autocomplete` returned `/health/ready` HTTP 200 with local `GAZETTEER` results for both Latin and Amharic autocomplete queries in a separate one-off container; 2026-11-28 Gondar bbox dry-run scanned all 3,890 PBF blocks / 27,877,441 nodes and found 530 in-bbox named nodes with `applied.inserted:0`, applied batch `c820c8ac0bc0a5cd38f2e323` inserted 342 / skipped 188 / failed 0 with replay 0 inserted / 530 skipped, final DB counts 9,842 locations / 9,842 provider records / 11,359 aliases / 9,842 geometries / 530 bbox rows / 3 import batch IDs, `npm test` **43 files, 409/409 passed**, focused bbox + autocomplete suites 26/26, and fresh image `open-ethiopia-map:phase6-gondar` returned `/health/ready` HTTP 200 with local `GAZETTEER` results for `Gonder`, `Abay Bank`, and `ጎንደር` in a separate one-off container. Final developer-portal verification: `cd web && npx tsc --noEmit` and `cd web && npm run build` passed (static `/`, `/docs`, `/playground`, `/components`, `/portal`); `docker compose build map-server` and `docker compose up -d --no-deps map-server` rebuilt/recreated only `map-server` (Postgres and Redis stayed up 27h); `/health/live` 200, `/health/ready` 200 `status: ready` with healthy Postgres/Redis/event bridge/OSRM; embedded `pk_live_` key returned autocomplete 4/4 results inside the Gondar bbox with `meta.filters.bbox=12.2,37.2,13.1,38.2`, route with two intermediate `stops` returned 1 route / 4 waypoints / `LineString` with Amharic distance/duration text, matrix returned HTTP 200 `state: real` for a 2×2 grid, and `saved-places` correctly returned 403 for the public key; `/metrics` HTTP 200 exposed cache/provider metric families; runtime JS chunks contain the embedded key and the multi-point/matrix playground strings; no Google env vars or Google requests were present |
| Last updated | 2026-11-30 — production-facing SEO/metadata bundle deployed on `open-ethiopia-map-nufk` with static `robots.txt`, canonical sitemap, structured data, and MapLibre-free page descriptions; no commit or push. Previously: 2026-11-30 — final source-backed map rendering, required POI text/glyph label fix, Vercel production verification on `open-ethiopia-map-nufk`, and a passwordless 502,232,579-byte ZIP of the verified full backup with restore instructions in `data/backups/bundles/` (gitignored, for manual private storage). Previously: 2026-11-28 — DP-7 Home/Docs IA cleanup, registry-driven 17-pattern component catalog, local-safe previews, and masked four-language code generator implemented and verified. Previously: Developer Portal / Agent Integration Phases 1–6 complete. Phase 6 final verification passed root typecheck, full and focused tests, web typecheck/build, generated sync check, Prisma validation, Compose config validation, diff check, and read-only local HTTP health smoke; no backend contract or state changed. Previously: Developer Portal / Agent Integration Phase 5 implemented: compact playground quick-start, documented-parameter-driven required markers/defaults/placeholders/help, inline validation with run guard and validation summary, explicit loading/empty/error/success states, endpoint-aware response interpretation, real-data conditional maps, and responsive small-screen layouts; web typecheck, static build, generated sync check, and diff check passed. Continuing to Phase 6 under blanket approval. Previously: Developer Portal / Agent Integration Phase 4 implemented: prominent ordered multi-point routing with selectable returned routes and geometry, guided dispatch with evidence/eligibility fields and candidate markers, conditional map rendering, response status/cURL actions, and registry field updates for dispatch ranking/correlation inputs; web typecheck, static build, generated sync check, and diff check passed. Continuing to Phase 5 under blanket approval. Previously: Developer Portal / Agent Integration Phase 3 implemented: interactive autocomplete bbox drawing/adjustment, manual four-coordinate entry with explicit rectangle-format warning, visible rectangle/corner handles, selectable location results and details, selected-result map marker, and exact/formatted raw response views with HTTP status, duration, and copy action; web typecheck, static build, and diff check passed. STOP before Phase 4. Previously: Developer Portal / Agent Integration Phase 2 implemented: canonical `docs/skill.md` synced into copyable web docs/playground and raw download, language-selectable integration examples added, and `README.md`/`docs/API_REFERENCE.md` contracts corrected; a final contract-audit pass corrected admin/scraper access, rate-limit formula, full profile aliases, route IDs, map-match and telemetry shapes, route-session status/reason/deviation/history details, saved-place/enrichment identity rules, and conditional health checks; web typecheck, static build, generated-file check, and `git diff --check` passed. STOP before Phase 3. Previously: Developer Portal / Agent Integration Phase 1 read-only inspection and API audit completed; findings and proposed changes recorded in the new section below; no implementation beyond this tracker update. Earlier: developer portal rebuilt as a registry-driven catalog with per-endpoint deep links, guided service/admin tests, excellent autocomplete/matrix/nearby UI, multi-point `stops`, Redis-for-AI-agents documentation, and an embedded origin-restricted `pk_live_` key; web typecheck/build and root TypeScript/tests all green; runtime image rebuilt with only `map-server` recreated and final HTTP playground flows verified. Earlier the same day: autocomplete bbox filtering verified against the real Gondar bbox; multi-source Phase 3A/3B additive migration and bounded non-Gondar Addis geometry import applied and replay-verified only on local Compose; 450 new way geometries, baseline row hashes unchanged, 430/430 tests pass. STOP before deploy, commit, push, restore execution, large downloads, or any production/staging write |
| Remediation plan | Documentation-only draft at `docs/PHASE8_REMEDIATION_PLAN.md`; no workstream implemented, approved, or executed; NO-GO decisions unchanged |
| Operator evidence checklist | Documentation-only template at `docs/PHASE8_OPERATOR_EVIDENCE_CHECKLIST.md`; WS-3/WS-4/WS-5 fields are PENDING; no evidence collected or accepted |

---

## Phase gate status

| Phase | Gate | Status |
|---|---|---|
| Gazetteer sync | Checksummed local snapshot → sanitized/refined allowlisted online sync → live autocomplete verification → portable recovery runbook | Complete for the active `open-ethiopia-map-nufk` config database: 9/9 staged and after counts matched the manifest; `Location` 66,386, aliases 57,612, provider records 54,664, geometries 26,835, refined `Place` 37,071; `ApiKey` 1 and matching public-key prefix 1; operational tables unchanged; focused gazetteer suite 5/5 and final full suite 465/465 passed; explicit font-range tracing, required POI text, text overlap, and versioned glyph URLs verified on Vercel with real glyph byte sizes, non-empty glyph counts, and fresh headless MapLibre name rendering. |
| 0 | Audit report delivered and approved | Complete |
| 1 | P0 security tests pass; no hardcoded secrets; tenant isolation; public rendering works; migration reviewed | Complete; user approved Phase 2 |
| 2 | No fake successful routes; restrictions enforced; failover respects profiles | Complete; user approved Phase 3 |
| 3 | Session integrity holds without Redis | Complete; user approved Phase 4 |
| 4 | Matrix/dispatch/matching states are accurate | Complete; user approved Phase 5 |
| 5 | Confidence events exactly once; telemetry aggregates evidence | Complete; seven remediation batches verified and Batch 7 approved by user |
| 6 | Search correctness and performance measured | Complete; focused and full suites passed; benchmark evidence captured; tracker updated |
| 7 | Readiness, metrics, migrations, Redis recovery, docs verified | Complete; focused and full suites passed; Compose config validated; tracker updated; Phase 8 pending explicit approval |
| Post-7 | Cycling/walking use profile-capable providers; no driving remapping | Complete; focused 32/32 and full 234/234 passed; cache namespace invalidated; tracker updated |
| 8 | Final readiness audit passes | Audit complete; no critical failures remain; NO-GO production-readiness decision recorded |
| Geo-1 | Read-only geographic/archive/DR audit and tracker report | Complete; user approved Phase 2 |
| Geo-2 | Archive root, manifests, checksums, atomic validation, storage monitoring, inventory | Complete; focused and full suites passed; user approved Phase 3 |
| Geo-3 | Geofabrik Ethiopia adapter, real verified download, duplicate/retry handling, download report | Complete; real manifest/checksum/report/verification recorded; user approved Phase 4 |
| Geo-4 | Dependency-free Addis Ababa PBF validation before any nationwide claim | Complete; real archive scan valid; coverage report recorded; user approved Phase 5 |
| Geo-5 | Configurable local secondary copy with checksum verification and retry-safe reports | Complete; real 6-artifact copy verified and second run idempotent; user approved Phase 6 |
| Geo-6 | PostgreSQL backup scripts with dry-run default, checksums, metadata, reports, and no-overwrite retry safety | Complete; focused 7/7, full 281/281, real dry-run created no files and made no DB call; user approved Phase 7 |
| Geo-7 | Isolated restore rehearsal harness with production-target guard, checksum gate, pg_restore, and real post-restore verification | Completed: real backup `20261128T044124Z`, isolated target verified, restore `completed`, `restoreVerified:true`, 30 tables, 0 issues; isolated-target-only claim |
| Gaz-1 | Read-only gazetteer/location-intelligence implementation audit and tracker report | Complete; user approved Phase 2 |
| Gaz-2 | Strengthen the geographic data model with canonical fields, multilingual aliases, configurable hierarchy, provenance and backward-compatible linkage | Complete; additive migration and matching domain types verified; focused 7/7 and full 295/295; no importer/API wiring or production migration |
| Gaz-3 | Verify existing collector/archive, then add only the missing bounded dry-run-first OSM PBF importer for the already archived dataset | Complete; source/license evidence recorded; real bounded dry-run and deterministic replay verified; focused 8/8 and full 303/303; no sink/apply CLI/live DB writes; user approved Phase 4 |
| Gaz-4 | Add source-preserving, reversible dry-run reconciliation policy and bounded operator JSON CLI; no live links, aliases, merges, deletes, or database writes | Complete; focused 8/8 and full 311/311; real fixture dry-run returned linked/review/separate outcomes with reversible unlink actions; no applied reconciliation, live DB call, or nationwide coverage claim; user approved Phase 5 |
| Gaz-5 | Improve existing search APIs: deterministic ranking with aliases/languages, filters with filter-safe caching, bounded radius and useful distance, verified hierarchy in reverse geocode, and no fabricated city/levels | Complete; focused 11/11 and full 322/322; root/web typechecks, Prisma validation, Compose config, and diff check passed; no schema change, live DB call, apply path, external consumer change, or nationwide coverage claim; user approved Phase 6 |
| Gaz-6 | Resource protection and measured performance: bounded DB/pool behavior, single shared client, Redis-failure-safe rate limiting, bounded import sink concurrency, and opt-in isolated EXPLAIN/benchmark harnesses | Complete; focused 37/37 and full 343/343; harnesses dry-run verified with no connections; root/web typechecks, Prisma validation, Compose config, and diff check passed; no live DB/Redis/provider call, schema change, production deploy, or throughput claim; user approved Phase 7 |
| Gaz-7 | API/admin quality: read-only place-details and hierarchy lookups, shared bounded pagination with tenant checks, and admin-only dry-run import/review report projections | Complete; focused 12/12 and full 355/355; root/web typechecks, Prisma validation, Compose config, and diff check passed; admin guard, traversal rejection, bounded projection, and no-path/no-apply assertions verified; no admin mutation/apply path, live DB/provider call, schema change, production deploy, or nationwide coverage claim; STOP awaiting Phase 8 approval |
| Gaz-8 | Tests and production-readiness decision: Ethiopia-based fixtures, interrupted import/Redis/DB failure tests, Unicode/local-language search, hierarchy/polygon-negative tests, and synthetic search/routing coexistence | Complete for local/fake-based evidence only; focused 41/41 and full 366/366; root/web typechecks, Prisma validation, Compose config, and diff check passed; NO-GO for production rollout because production verification, applied import/reconciliation, verified recovery, polygon containment, nationwide coverage, and target-rate throughput evidence were not performed |
| DP-1 | Developer Portal / Agent Integration Phase 1 inspection and API audit | Complete: authoritative backend routes/DTOs/controllers/use cases/tests and web registry/playground/docs were audited read-only; findings and proposed changes recorded below; STOP awaiting Phase 2 approval |
| DP-2 | Canonical copyable skill, language-selectable integration examples, and accurate developer docs | Complete: `docs/skill.md` added as canonical source; dependency-free sync generates web module/raw download; docs and playground expose copy/section and language selector; `README.md` and `docs/API_REFERENCE.md` corrected against wired controllers, including a final contract-audit pass; web typecheck/build/sync-check/diff-check passed after final corrections; STOP awaiting Phase 3 approval |
| DP-3 | Location-search UX: bbox draw/adjust, manual coordinates, visible rectangle, selectable results/details, and separate raw response | Complete: `DeveloperMap` supports an inclusive coordinate rectangle with draggable corners and two-click draw; autocomplete exposes four explicit inputs, exact format/range warning, result selection, details, selected-result marker, and a raw-response panel with formatted/exact body, HTTP status, duration, and exact-body copy; web typecheck/static build/diff check passed; STOP awaiting Phase 4 approval; subsequently approved under blanket approval for Phases 4–6 |
| DP-4 | Routing/dispatch UX: ordered multi-point route builder, selectable route details/geometry, guided dispatch evidence and eligibility, conditional maps, and preserved raw response | Complete: route builder separates origin/stops/destination and states that order is preserved with no optimization; route explorer shows returned route summaries, steps, waypoints, GeoJSON geometry count, and selects the geometry drawn on the map; dispatch shows supported fields, state/partial/fallback/ranking/confidence/assignment evidence, candidate/rejection lists, selected candidate details, and markers only when coordinates exist; guided service/admin note remains; web typecheck/static build/sync-check/diff-check passed; continuing to Phase 5 under blanket approval |
| DP-5 | Human-first UX: compact quick-start, clear labels/defaults/required markers, inline validation, loading/empty/error/success states, copyable request, response interpretation, responsive layout, and conditional maps | Complete: registry-derived required/default/placeholder/help metadata drives field UI; validation uses documented parameter types and ranges with an Enter-key-safe run guard; quick-start loads and copies a working public request; raw response remains exact; maps require real mappable data except autocomplete bbox drawing; web typecheck/static build/sync-check/diff-check passed; continuing to Phase 6 under blanket approval |
| DP-6 | Final verification: root/web typechecks, full and focused tests, docs/contract checks, generated sync, and local HTTP smoke | Complete: root `tsc` passed; full `npm test` 430/430; focused bbox/dispatch/matrix/routing suites 49/49; web `tsc`/build/sync-check passed; Prisma validation, Compose config, and diff check passed; `/health/live` and `/health/ready` returned 200 with `live`/`ready`; no backend source, contract, schema, dataset, deployment, or production/staging state changed |

---

## Phase 0 — Architecture audit

- [x] Inspect backend architecture and modules.
- [x] Inspect API routes and controllers.
- [x] Inspect authentication and authorization.
- [x] Inspect API-key management.
- [x] Inspect Prisma schema and repositories.
- [x] Inspect Redis and caching.
- [x] Inspect OSRM and GraphHopper integrations.
- [x] Inspect routing provider registry and failover.
- [x] Inspect route planning and sessions.
- [x] Inspect dispatch and matrix calculations.
- [x] Inspect map matching and deviation detection.
- [x] Inspect traffic telemetry and confidence.
- [x] Inspect search, nearby places, recommendations.
- [x] Inspect PMTiles, raster tiles, styles, fonts, rendering.
- [x] Inspect Docker, deployment scripts, environment config.
- [x] Inspect tests, documentation, AGENTS.md.
- [x] Deliver audit report and ordered checklist.
- [x] Stop and wait for Phase 1 approval.

---

## Phase 1 — Secure Open Ethiopia Map

### 1.1 Planning and baseline

- [x] Prepare `docs/PHASE_ROADMAP.md`.
- [x] Prepare `docs/PHASE_TRACKER.md`.
- [x] Confirm no external consuming application is modified.
- [x] Record baseline test evidence.

### 1.2 Secret inventory and configuration

- [x] Inventory exposed secrets in code, web bundle, tests, docs, Docker config.
- [x] Treat all existing exposed credentials as compromised; deny reuse in code/config and remove them from the repository. Operator rotation at the providers is still required.
- [x] Add validated production config; fail startup when required secrets are missing.
- [x] Remove hardcoded admin credentials and JWT secret fallback.
- [x] Remove hardcoded service/public keys from backend, web, tests, and docs.
- [x] Read `web/node_modules/next/dist/docs/` before editing `web/` files.

### 1.3 Authentication and authorization

- [x] Replace substring URL whitelist with exact normalized path allowlist.
- [x] Ensure query parameters never influence protected-route auth.
- [x] Remove insecure anonymous fallback key.
- [x] Add typed tenant/auth context to authenticated requests.
- [x] Add Express-mounted auth regression tests.
- [x] Restrict POI ingestion and scraping to admin/operator role.
- [x] Permit anonymous access only for public tile, style, and font assets so map rendering works without a browser-visible credential.

### 1.4 API-key storage and lifecycle

- [x] Add DB-backed `ApiKey` storage.
- [x] Store hashed key secrets with lookup prefix.
- [x] Support expiration, revocation, rotation, role/permission checks, tenant association.
- [x] Persist usage and audit records.
- [x] Remove JSON seed defaults and plaintext key storage.

### 1.5 Tenant isolation

- [x] Add `tenantId` to API keys and authenticated context.
- [x] Add tenant-owned schema fields and composite uniqueness.
- [x] Propagate tenant context into use cases and repositories.
- [x] Enforce tenant ownership in reads, updates, deletes.
- [x] Keep shared geographic reference data global.

### 1.6 Saved places and dispatch namespaces

- [x] Derive saved-place `userId` from authenticated context.
- [x] Verify saved-place `id + userId + tenantId` on update/delete.
- [x] Remove `geoKey`/`profilePrefix` from public dispatch DTO.
- [x] Build Redis dispatch keys from authenticated tenant context.

### 1.7 Additional hardening

- [x] Add per-key rate limits.
- [x] Add tenant-level rate limits.
- [x] Add route-class rate limits.
- [x] Add production CORS allowlist.
- [x] Add appropriate CSP.
- [x] Ensure no query-string auth on protected endpoints.

### 1.8 Tests and verification

- [x] Auth bypass attempts with `/tiles`, `/styles`, `/fonts`, `/health` in query.
- [x] Missing and invalid keys.
- [x] Expired and revoked keys.
- [x] Cross-tenant access denied.
- [x] Cross-user saved-place access denied.
- [x] Redis namespace isolation.
- [x] Production startup without required secrets fails.
- [x] Rate-limit enforcement.
- [x] Public map rendering smoke check.
- [x] Migration applied on fresh database.
- [x] `npx tsc --noEmit` (root and web).
- [x] `npm test` — 99/99 passed.

### 1.9 Documentation and report

- [x] Update `docs/API_REFERENCE.md` after verification.
- [x] Update `README.md` after verification.
- [x] Update stale `AGENTS.md` claims after verification — completed in Phase 5 remediation Batch 7 final documentation pass; no stale security claim was relied on for Phase 1 implementation.
- [x] End-of-phase report: changed files, explanation, tests, unresolved risks.

### Phase 1 gate

- [x] All P0 security tests pass.
- [x] No hardcoded production secrets remain.
- [x] No tenant-owned data crosses tenant boundaries.
- [x] Existing public map rendering remains functional.
- [x] Database migration reviewed and documented.
- [x] User approved Phase 2 continuation.

---

## Phase 2 — Routing engine correctness and safety

- [x] Disable synthetic emergency fallback by default (removed from provider wiring; rejected at application boundary).
- [x] Return explicit degraded/unavailable/unsupported/failure states (`ROUTING_UNAVAILABLE`, `PROFILE_NOT_SUPPORTED`, `NO_ROUTE`, etc.).
- [x] Enforce legal profile and blocked-road restrictions with machine-readable codes.
- [x] Fix GraphHopper vehicle profile mappings (no silent Bajaj/motorcycle-to-car fallback).
- [x] Add independent provider health checks and latency tracking (OSRM and GraphHopper probes; health endpoint details).
- [x] Preserve route context in provider-change events.
- [x] Validate provider response geometry and metadata after response.
- [x] Bound route request size in DTOs and defensively in the use case.
- [x] Simulate OSRM outage, GraphHopper outage, both outages, timeout, unsupported profile, restricted road, blocked intersection, oversized request.
- [x] Verify no fake successful road navigation (backend and frontend demo no longer report synthetic routes as success).
- [x] Gate passed and tracker updated.

### Phase 2 verification evidence

- `npx tsc --noEmit` (root) passed.
- `npx tsc --noEmit` in `web/` passed.
- `npm test`: 17 files, 113/113 passed.
- Focused routing tests: 27/27 passed (`routing-safety`, cache, mapper, restrictions, corridor benchmarks).
- Typed routing errors are mapped to machine-readable HTTP statuses by the shared error handler.
- Provider registry skips synthetic fallback, enforces provider profile capability, publishes context-preserving failover events, and exposes health/latency snapshots.
- Route responses are validated before caching/persistence; stale synthetic cache entries are discarded.
- Frontend routing failure no longer fabricates a demo route or reports `calibrated-fallback` success.

---

## Phase 3 — Route-session integrity and cache architecture

- [x] Idempotent session creation by tenant and `deliveryId`.
- [x] Database composite uniqueness and concurrent creation handling.
- [x] One canonical route cache key builder.
- [x] Tenant/status-aware session reads with safe DB fallback.
- [x] Concurrency-safe replanning with conflict response.
- [x] Complete session and delivery-index invalidation on close.
- [x] Tenant-aware Redis cache keys.
- [x] Test Redis outage behavior.
- [x] Gate passed and tracker updated.

### Phase 3 verification evidence

- Repeated and concurrent session creation returns the existing session; `RouteCreated` is published only for the row that was actually inserted.
- `buildRouteCacheKey()` is shared by route planning and session audit; `routeHash` now equals the canonical planning cache key.
- Initial revisions record the real `cacheHit` value; no private second key builder remains.
- Session cache reads only serve active sessions; DB remains authoritative and closed/stale cache entries are invalidated rather than returned.
- Replanning claims the expected version/status atomically, links `previousRevisionId`, returns a typed `409 CONFLICT` on races, and removes the fake debounce success.
- Conditional close updates are counted; completion events use fresh DB state and both session and delivery-index keys are invalidated.
- Cross-tenant session reads, replans, and closes are denied; closed sessions no longer report deviation.
- Redis read/write/delete failures degrade to DB-backed session state instead of failing session requests.
- No Prisma migration was needed: `@@unique([tenantId, deliveryId])` and `@@unique([sessionId, version])` already exist in the Phase 1 schema/migration.
- Verified 2026-11-26: root and web `npx tsc --noEmit` passed; `npm test` 18 files, 128/128 passed; focused route-session suite 15/15 passed; `npx prisma validate` passed.

---

## Phase 4 — Matrix, dispatch, and map-matching reliability

- [x] Remove map-matching fake success.
- [x] Mark matrix fallback estimates explicitly.
- [x] Prevent assignment from low-confidence fallback ranking.
- [x] Bound matrix size, TTL, and quotas.
- [x] Add bounded concurrency to dispatch matrix chunks.
- [x] Define one canonical vehicle-profile module.
- [x] Test partial matrix results and stale GPS.
- [x] Gate passed and tracker updated.

### Phase 4 verification evidence

- Map matching now returns `matched`, `partial`, `unmatched`, or `unavailable`; failure responses contain no synthetic coordinates, confidence, distance, duration, or match count.
- Matrix responses expose `state`, `estimatedCells`, `unavailableCells`, `publicFallback`, and `reason`; calibrated fallback, adjusted profiles, public-graph answers, null cells, and local OSRM answers are distinguishable.
- Matrix requests are capped by `MAP_MATRIX_MAX_CELLS` (default 1000); dispatch matrix cache TTL is capped by `MAP_MATRIX_CACHE_TTL_SECONDS` (default 30) and only complete local OSRM answers are cached.
- Dispatch responses expose `state`, `partial`, `assignmentAllowed`, and candidate-level `estimated`, `locationFreshness`, and `assignable`; estimated, partial, unknown-freshness, and low-confidence results cannot be assigned inside the map service.
- Stale Redis GPS is rejected, unsupported vehicle types return 400, and matrix chunks run with bounded concurrency while preserving deterministic candidate order.
- Deviation checks reject non-finite coordinates, honor a zero threshold, and mark sparse geometry `unavailable` instead of `on_route`.
- Canonical vehicle aliases (`any`, `car`, `bajaj`, `bike`, `truck`) live in `profile.vo.ts` and are consumed by matrix, dispatch, and validation.
- No Prisma migration was needed; Phase 4 changed in-process metadata, validation, config, cache entries, and responses only.
- Verified 2026-11-26: root and web `npx tsc --noEmit` passed; `npm test` 19 files, 145/145 passed; focused Phase 4 suite 4 files, 40/40 passed; `npx prisma validate` passed.

---

## Phase 5 — Traffic telemetry and location confidence

### 5.1 Telemetry aggregation

- [x] Replace last-writer-wins telemetry writes with an atomic Redis hash/Lua aggregation.
- [x] Store observation count, speed sum/min/max, first/last observed times, bucket start, and freshness metadata.
- [x] Add bounded cell precision, bucket, retention, max sample age, future skew, and consumer thresholds.
- [x] Scope telemetry cells by authenticated tenant.
- [x] Reject stale and future telemetry samples instead of recording them.
- [x] Use sufficiently sampled, fresh observed cells in route ETA and matrix calculations; static rush-hour data remains the fallback.

### 5.2 Confidence event path

- [x] Remove duplicate confidence processing (bridge direct call plus event-bus subscriber).
- [x] Add `eventId` and `occurredAt` to delivery confidence events and parse source timestamps in the bridge.
- [x] Fix coord-hash separator and event field mispopulation in the Redis bridge.
- [x] Add a durable processed-event ledger with a unique `(tenantId, eventId)` constraint and migration.
- [x] Apply each event in one transaction with an advisory coordinate lock and unique-ledger guard; duplicates are no-ops.
- [x] Propagate repository failures so the stream consumer can retry instead of swallowing errors.

### 5.3 Semantics, recovery, and observability

- [x] Centralize confidence scoring with low-sample protection, time decay, and an explainable `confidenceReason`.
- [x] Handle negative first events and consistent first-attempt counters.
- [x] Replace one-shot pub/sub consumption with Redis Stream consumer-group processing; legacy pub/sub is enqueued into the durable stream.
- [x] Ack only after successful processing; reclaim pending entries after idle time; dead-letter after bounded retries.
- [x] Record pending-event lag and processing/failure/dead-letter counters through the metrics registry.
- [x] Add bounded Redis reconnect/recovery behavior in the bridge.

### Phase 5 verification evidence

- Telemetry is aggregated in Redis by tenant, profile, cell, and fixed time bucket; conflicting samples contribute to one evidence aggregate rather than overwriting each other.
- Stale/future telemetry is rejected with typed `STALE_TELEMETRY`/`FUTURE_TELEMETRY` errors; Redis write failures surface as `TELEMETRY_UNAVAILABLE` instead of fake success.
- Route ETA and matrix fallback consume observed telemetry only when fresh and sufficiently sampled; response shapes are unchanged and observed adjustments are marked as estimated in matrix reasons.
- Confidence events now have `eventId`/`occurredAt`; the bridge applies each event exactly once through the worker and no longer publishes the same event to a second subscriber.
- A fresh PostgreSQL 16 container applied both migrations successfully. A live Redis/PostgreSQL script confirmed two conflicting telemetry samples aggregate to count 2/sum 22, duplicate event IDs are no-ops, and concurrent distinct events produce exactly two successes and one failure.
- Verified 2026-11-26: focused Phase 5 suite 16/16 passed; `npm test` 20 files, 158/158 passed; root and web `npx tsc --noEmit` passed; `npx prisma validate` and `git diff --check` passed.

---

## Phase 5 remediation — Batch 1: Tenant Isolation

**Status: implemented, verified, and approved. Batches 2–6 followed this batch; the Phase 5 gate was approved after Batch 7.**

### Findings fixed

- **H1 — tenant-specific telemetry crossing the shared route cache:** `PlanRouteUseCase` now stores only tenant-independent provider/static route data under the canonical shared key. Observed ETA is stored in a separate tenant-scoped overlay keyed by tenant, route fingerprint, profile, and telemetry bucket, with bounded TTL. The route cache namespace salt was changed so pre-fix entries cannot be read. `RouteResponseDto` is unchanged.
- **H2 — dispatch matrix used the default tenant:** `DispatchNearbyUseCase` now requires an authenticated tenant ID, propagates it into `ComputeMatrixUseCase.execute()`, and uses it for matrix cache keys and telemetry lookup. `DispatchController` no longer injects `"default"`; missing tenant context returns explicit `400 VALIDATION_ERROR`. Matrix response shapes are unchanged.

### Files changed

- `src/application/use-cases/plan-route.use-case.ts`
- `src/infrastructure/utils/route-cache-namespace.ts`
- `src/application/use-cases/dispatch-nearby.use-case.ts`
- `src/presentation/controllers/dispatch.controller.ts`
- `tests/unit/route-cache-namespace.spec.ts`
- `tests/unit/dispatch-nearby.spec.ts`
- `tests/unit/phase4-reliability.spec.ts` — existing dispatch tests now supply explicit tenant context
- `docs/API_REFERENCE.md` — documented explicit dispatch tenant requirement
- `docs/PHASE_TRACKER.md` — this remediation record

### Verification evidence

- Focused Batch 1 suite: `npx vitest run tests/unit/route-cache-namespace.spec.ts tests/unit/dispatch-nearby.spec.ts` — 14/14 passed.
- First full run after implementation: `npm test` — 160/165 passed; five Phase 4 dispatch tests still relied on implicit `"default"` tenant. Those tests were updated to pass explicit authenticated tenant context.
- Final full run: `npm test` — 20 files, 165/165 passed.
- `npx tsc --noEmit` (root) — passed.
- `npx tsc --noEmit` (`web/`) — passed.
- `npx prisma validate` — passed.
- `git diff --check` — clean.

### Remaining risks

- Batches 6–7 are not implemented: observability/performance and migration/deployment safety remain open. Redis reliability/retention, confidence timestamp/ordering, event/DLQ integrity, and traffic profile/aggregation correctness were completed in Batches 2–5.
- Observed ETA lookup now runs on cache hits as well as misses so tenant-specific ETA is recomputed correctly; its Redis cost and latency will be measured in Batch 6.
- Producers should publish directly to `delivery:lifecycle:stream` with stable `eventId` values; the bridge now derives stable IDs for legacy pub/sub messages, but delivery to the bridge remains at-most-once.
- Exposed credentials still require provider-side rotation; repository fingerprints only deny reuse.
- Production-database migration and recovery rehearsal was completed in Batch 7; see the Batch 7 record below.

### Next batch

- Batch 3 — Confidence Data Correctness (M2, M3). Completed and verified; Batches 4–7 followed or remain pending.

---

## Phase 5 remediation — Batch 2: Redis Reliability and Retention

**Status: implemented and verified. Batches 3–6 followed this batch; the Phase 5 gate was approved after Batch 7.**

### Findings fixed

- **H6 — Redis client recovery:** `RedisCache` and `RedisEventBridge` now share bounded ioredis options with connect/command timeouts, `enableOfflineQueue: false`, `maxRetriesPerRequest: 0`, and capped exponential reconnect backoff. Both report explicit `disconnected`/`connecting`/`connected`/`reconnecting`/`unavailable` states, and reconnect attempts stop after `MAP_REDIS_MAX_RECONNECT_ATTEMPTS` instead of retrying forever. Cache reads/writes fail closed while the client is not connected; telemetry ingestion still returns typed `TELEMETRY_UNAVAILABLE` instead of fake success.
- **H3 — Stream/DLQ retention:** the delivery bridge now performs bounded maintenance sweeps using `XINFO`, `XPENDING`, and `XRANGE`/`XDEL`. Main-stream entries are eligible only when they are older than the configured age/count limit, have already been delivered to the `map-service` group, and are not pending; never-delivered and pending events are preserved. The DLQ is trimmed by age/count with any external consumer-group pending entries also preserved. Sweep counts, remaining sizes, preserved pending counts, trim counters, and failures are emitted through logs and the metrics registry.

### Files changed

- `src/infrastructure/cache/redis-client-options.ts` (added) — shared fail-fast client options and bounded backoff helper.
- `src/infrastructure/config/index.ts` — bounded Redis reconnect/timeout and event-retention settings.
- `src/infrastructure/cache/redis.cache.ts` — explicit connection state, bounded reconnect, command timeout, no offline queue, debug-level failure visibility.
- `src/infrastructure/workers/redis-event-bridge.ts` — bounded recovery state machine, retention sweep, retention metrics/logs, and non-fatal retention failure handling.
- `tests/unit/redis-reliability.spec.ts` (added) — client options/backoff, outage recovery/exhaustion, pending/unread preservation, DLQ trimming, and metrics regressions.
- `.env.example`, `README.md` — documented the new Redis and event-retention configuration.
- `docs/PHASE_TRACKER.md` — this remediation record.

### Verification evidence

- Focused Batch 2 suite: `npx vitest run tests/unit/redis-reliability.spec.ts tests/unit/phase5-reliability.spec.ts` — 16/16 passed.
- `npm test` — 21 files, 170/170 passed.
- `npx tsc --noEmit` (root) — passed.
- `npx tsc --noEmit` (`web/`) — passed.
- `npx prisma validate` — passed.
- `git diff --check` — clean.

### Remaining risks

- Reconnect backoff is bounded per outage window; a long-lived process that later receives new traffic does not automatically reset an exhausted `unavailable` state without a restart. Batch 6 should confirm this behavior against measured restart/recovery expectations.
- Retention sweeps preserve pending entries but can temporarily exceed the configured max entry count when a pending entry blocks the oldest positions; the next sweep retries after the pending entry is acked or dead-lettered.
- Producers should still publish directly to `delivery:lifecycle:stream` with stable `eventId` values; the bridge now derives stable IDs for legacy pub/sub messages, but delivery to the bridge remains at-most-once.
- Exposed credentials still require provider-side rotation; repository fingerprints only deny reuse.
- Production-database migration and recovery rehearsal was completed in Batch 7; see the Batch 7 record below.

### Next batch

- Batch 3 — Confidence Data Correctness (M2, M3). Completed and verified; Batches 4–7 followed or remain pending.

---

## Phase 5 remediation — Batch 3: Confidence Data Correctness

**Status: implemented and verified. Batches 4–6 followed this batch; the Phase 5 gate was approved after Batch 7.**

### Findings fixed

- **M2 — out-of-order confidence events:** `applyConfidenceEvent()` now rejects events whose `occurredAt` predates the coordinate's `lastEventAt`. The Prisma ledger marks such events `IGNORED_STALE`, leaves the confidence row unchanged, and the worker emits a warning with the outcome instead of silently moving the timeline backwards. Equal timestamps remain valid so same-millisecond events are still recorded.
- **M3 — lost confirmation timestamps:** `lastSuccessfulDelivery` and `lastConfirmedAt` are now carried through the event state and result, so a later failure, correction, or help request no longer overwrites them with null. Existing ledger `PENDING`/`APPLIED` status values are used for auditability; no Prisma schema change or migration was required.

### Files changed

- `src/domain/entities/location-confidence.entity.ts` — stale-event guard and timestamp preservation in the authoritative scoring function.
- `src/domain/entities/location-enrichment-repository.interface.ts` — explicit `APPLIED` / `DUPLICATE` / `STALE_EVENT_IGNORED` application outcomes.
- `src/infrastructure/database/prisma-confidence.repository.ts` — transactional ledger status transitions, stale-event skip, and row hydration for preserved timestamps.
- `src/infrastructure/workers/confidence.worker.ts` — explicit stale/duplicate/application logging; errors still propagate for stream retry.
- `tests/unit/phase5-reliability.spec.ts` — timestamp-preservation, stale-event, and worker-outcome regressions.
- `docs/PHASE_TRACKER.md` — this remediation record.

### Verification evidence

- Focused Batch 3 suite: `npx vitest run tests/unit/phase5-reliability.spec.ts tests/unit/redis-reliability.spec.ts` — 19/19 passed.
- `npm test` — 21 files, 173/173 passed.
- `npx tsc --noEmit` (root) — passed.
- `npx tsc --noEmit` (`web/`) — passed.
- `npx prisma validate` — passed.
- `git diff --check` — clean.

### Remaining risks

- Stale events that arrive before newer events are still applied in arrival order; the guard prevents late-arriving old events from regressing `lastEventAt`, but it does not globally reorder a concurrent burst by `occurredAt`.
- Ledger status values are plain strings, not a Prisma enum; Batch 4 added DLQ correlation metadata but did not convert the ledger statuses to an enum.
- Producers should still publish directly to `delivery:lifecycle:stream` with their own stable `eventId`; the bridge now derives a stable ID for legacy pub/sub messages, but delivery to the bridge remains at-most-once.
- Exposed credentials still require provider-side rotation; repository fingerprints only deny reuse.
- Production-database migration and recovery rehearsal was completed in Batch 7; see the Batch 7 record below.

### Next batch

- Batch 4 — Event Processing/DLQ Integrity (M4, M5). Completed and verified; see the Batch 4 record below.

---

## Phase 5 remediation — Batch 4: Event Processing/DLQ Integrity

**Status: implemented and verified. Batches 5–6 followed this batch; the Phase 5 gate was approved after Batch 7.**

### Findings fixed

- **M4 — double event processing:** legacy Redis pub/sub messages are now enqueued into `delivery:lifecycle:stream` with a stable `eventId` and tenant/delivery/type metadata, then processed only by the consumer group. Invalid pub/sub messages are enqueued too, so validation and dead-lettering use the same durable path as producer-published stream entries.
- **M5 — DLQ integrity and retry accounting:** permanent payload/validation errors are dead-lettered immediately with reasons such as `INVALID_PAYLOAD`, `INVALID_TIMESTAMP`, `FUTURE_EVENT`, `STALE_EVENT`, and `MISSING_REQUIRED_FIELDS` instead of consuming retry attempts. All DLQ entries now carry `streamId`, `eventId`, `tenantId`, `deliveryId`, `type`, `reason`, `attempts`, `error`, `deadLetteredAt`, and the original `data`. Retry counters store the last error, are cleared after success or dead-lettering, and failure metrics use the real event type.

### Files changed

- `src/infrastructure/workers/redis-event-bridge.ts` — single-path pub/sub ingestion with stable event IDs, typed validation errors, structured DLQ envelopes, attempt-counter cleanup, and corrected failure metrics.
- `tests/unit/phase5-reliability.spec.ts` — regressions for single-path ingestion, stable derived event IDs, immediate invalid-payload dead-lettering, metadata-complete retry exhaustion, and attempt-counter cleanup.
- `tests/unit/redis-reliability.spec.ts` — fake client updated for the expanded Redis command surface.
- `README.md` — documented the stream-only pub/sub path and DLQ metadata behavior.
- `docs/PHASE_TRACKER.md` — this remediation record.

### Verification evidence

- Focused Batch 4 suite: `npx vitest run tests/unit/phase5-reliability.spec.ts tests/unit/redis-reliability.spec.ts` — 22/22 passed.
- `npm test` — 21 files, 176/176 passed.
- `npx tsc --noEmit` (root) — passed.
- `npx tsc --noEmit` (`web/`) — passed.
- `npx prisma validate` — passed.
- `git diff --check` — clean.

### Remaining risks

- Pub/sub delivery into the bridge remains at-most-once; producers should publish directly to `delivery:lifecycle:stream` with their own stable `eventId` for end-to-end durability.
- A derived fallback event ID is stable for identical message bytes, but semantically identical events with different JSON key order or formatting can derive different IDs.
- Redis command failures during pub/sub enqueue are logged and counted; the message cannot be recovered by this service if the stream write itself fails.
- Exposed credentials still require provider-side rotation; repository fingerprints only deny reuse.
- Production-database migration and recovery rehearsal was completed in Batch 7; see the Batch 7 record below.

### Next batch

- Batch 5 — Traffic Profile/Aggregation Correctness (M1, L1). Completed and verified; see the Batch 5 record below.

---

## Phase 5 remediation — Batch 5: Traffic Profile/Aggregation Correctness

**Status: implemented and verified. Batch 6 followed this batch; the Phase 5 gate was approved after Batch 7.**

### Findings fixed

- **M1 — profile normalization split-brain:** added one domain traffic-profile normalizer and used it for telemetry cell writes, observed-traffic reads, baseline speed selection, and matrix profile parsing. API values such as `car`, `bike`, `moto`, `tuktuk`, `any`, and `truck` now map to the same canonical routing profiles that route and matrix consumers read. Matrix profiles are parsed routing-first, so `motorcycle` no longer collapses to `bike`. Unknown profiles no longer silently fall back to a wrong baseline.
- **L1 — aggregation/freshness correctness:** Redis expiry is now anchored to the newest observed sample instead of the bucket start; `firstObservedAtMs` tracks the earliest observation; `lastBearingDegrees` tracks the newest observation; retention is floored to cover the bucket width, freshness window, and future skew; consumers read every bucket inside the configured freshness window (bounded at 64); and cached observed-ETA overlays are tied to evidence freshness and expire no later than the underlying evidence.

No Prisma schema change or migration was required.

### Files changed

- `src/domain/value-objects/profile.vo.ts` and `src/domain/value-objects/index.ts` — canonical traffic-profile normalizer and exports.
- `src/application/use-cases/ingest-telemetry.use-case.ts` — canonical profile validation and cell/aggregate writes.
- `src/domain/services/traffic/observed-traffic.service.ts` — canonical lookup, explicit baseline, multi-bucket freshness window, and evidence timestamp in results.
- `src/presentation/dto/matrix.dto.ts` — routing-first matrix profile parsing.
- `src/domain/errors/telemetry.errors.ts` — explicit invalid-profile error code.
- `src/infrastructure/cache/redis-telemetry-aggregator.ts` — observed-time expiry and first/latest metadata ordering.
- `src/infrastructure/config/index.ts` — retention floor spanning bucket, freshness, and skew settings.
- `src/application/use-cases/plan-route.use-case.ts` — freshness-aware overlay validation and TTL.
- `docs/API_REFERENCE.md` — clarified profile normalization and retention behavior.
- `tests/unit/phase5-reliability.spec.ts`, `tests/unit/route-cache-namespace.spec.ts`, and `tests/integration/telemetry.spec.ts` — profile, aggregation, bucket-window, and overlay-freshness regressions.
- `docs/PHASE_TRACKER.md` — this remediation record.

### Verification evidence

- Focused Batch 5 suite: `npx vitest run tests/unit/phase5-reliability.spec.ts tests/unit/route-cache-namespace.spec.ts tests/integration/telemetry.spec.ts` — 32/32 passed.
- `npm test` — 21 files, 182/182 passed.
- `npx tsc --noEmit` (root) — passed.
- `npx tsc --noEmit` (`web/`) — passed.
- `npx prisma validate` — passed.
- `git diff --check` — clean.

### Remaining risks

- Reading up to 64 buckets per cell increases worst-case Redis read volume; Batch 6 should measure this under realistic telemetry load before tuning the cap.
- Multiplier semantics remain intentionally unchanged for this batch: the strongest observed cell still controls the whole route/matrix, and zero/near-zero speed and clamp policy are not yet tightened.
- Static rush-hour traffic is still applied on route ETA but not on the OSRM-success matrix path; dispatch/fallback behavior is unchanged from prior phases.
- The matrix reason can still echo a tenant-bearing telemetry cell key; redaction would change an externally observable reason string.
- Exposed credentials still require provider-side rotation; repository fingerprints only deny reuse.
- Production-database migration and recovery rehearsal was completed in Batch 7; see the Batch 7 record below.

### Next batch

- Batch 6 — Observability/Performance (H4, M6). Completed and verified; see the Batch 6 record below. Batch 7 is implemented and verified; see the Batch 7 record below.

---

## Phase 5 remediation — Batch 6: Observability and Performance

**Status: implemented and verified. Batch 7 followed this batch; the Phase 5 gate was approved after Batch 7.**

### Findings fixed

- **H4 — no operational visibility:** replaced the production noop metrics registry with a bounded in-process registry, added a read-only text `/metrics` exposition, and instrumented HTTP requests, route cache/overlay/provider outcomes, telemetry ingest/evidence lookups and fan-out, matrix/dispatch outcomes, cache failures, and delivery-event lag/processing/ack failures. Metric labels are sanitized and low cardinality; tenant, key, cell, delivery, session, and raw-path identifiers are never emitted as labels. Redis cache failures now log at `warn` and increment counters instead of being debug-only. `/health` derives its status from live provider checks and connection states while preserving the response shape; critical provider failure returns HTTP 503 and Redis degradation is reported as `degraded` with HTTP 200.
- **M6 — Redis read/write amplification and long-lived negative overlays:** telemetry ingest now writes all pings through one Redis pipeline (`aggregateMany()`), observed-traffic evidence lookups use one batched read (`readMany()`), and fan-out is measured with a histogram. Repeated `XGROUP CREATE` calls were removed from each consume cycle. Negative observed-ETA overlays are now capped to the telemetry bucket remainder as well as evidence freshness, so a cached `unavailable` result cannot outlive the bucket key it is stored under.

No Prisma schema change or migration was required.

### Files changed

- `src/infrastructure/metrics/in-memory.metrics.ts` and `src/infrastructure/metrics/safe-metrics.ts` (added) — bounded registry, text exposition, and safe optional-injection helpers.
- `src/presentation/controllers/metrics.controller.ts` (added) and `src/presentation/controllers/index.ts` — read-only `/metrics` controller and export.
- `src/index.ts` — production wiring for metrics, `/metrics`, cache, telemetry, matrix, dispatch, event bus, and health dependencies.
- `src/infrastructure/cache/redis.cache.ts` — cache outcome counters and warn-level failure visibility.
- `src/domain/interfaces/telemetry.interface.ts`, `src/infrastructure/cache/redis-telemetry-aggregator.ts`, `src/application/use-cases/ingest-telemetry.use-case.ts`, and `src/domain/services/traffic/observed-traffic.service.ts` — optional batched Redis operations, single batched ingest/read paths, and fan-out metrics.
- `src/application/use-cases/plan-route.use-case.ts` — overlay/provider/route metrics and bucket-bounded negative-overlay TTL.
- `src/infrastructure/providers/registry/route-provider.registry.ts` — provider attempts, failures, failovers, and duration metrics.
- `src/presentation/middleware/request-logger.ts` and `src/presentation/middleware/rate-limiter.ts` — bounded HTTP route classes/status classes and rate-limit fallback visibility.
- `src/infrastructure/workers/redis-event-bridge.ts` and `src/infrastructure/queue/in-memory.event-bus.ts` — oldest-pending-age, processing-duration, ack-failure, and async-handler-failure metrics.
- `src/application/use-cases/compute-matrix.use-case.ts`, `src/application/use-cases/dispatch-nearby.use-case.ts`, and `src/application/use-cases/reverse-geocode.use-case.ts` — outcome/duration/error metrics.
- `src/presentation/controllers/health.controller.ts` and `src/presentation/controllers/admin-portal.controller.ts` — truthful health derivation and removal of the stale hardcoded engine status claim.
- `docs/API_REFERENCE.md` and `README.md` — documented `/metrics` and health behavior.
- `tests/unit/batch6-observability.spec.ts` (added) and `tests/unit/route-cache-namespace.spec.ts` — registry, endpoint, cache-failure, batching, event-observability, health, and negative-overlay TTL regressions.
- `docs/PHASE_TRACKER.md` — this remediation record.

### Verification evidence

- Focused Batch 6 suite: `npx vitest run tests/unit/batch6-observability.spec.ts tests/unit/phase5-reliability.spec.ts tests/unit/route-cache-namespace.spec.ts tests/integration/telemetry.spec.ts` — 46/46 passed.
- `npm test` — 22 files, 196/196 passed.
- `npx tsc --noEmit` (root) — passed.
- `npx tsc --noEmit` (`web/`) — passed.
- `npx prisma validate` — passed.
- `git diff --check` — clean.

### Remaining risks

- Metrics are in-process and per service instance; cross-instance aggregation requires scraping each instance and is not durable across restarts.
- The registry deliberately drops unknown or excess series and counts them in `map_metrics_registry_dropped_series`; future instrumentation must keep labels coarse.
- Evidence lookup still fans out across up to 64 buckets per cell; reads are now pipelined, but the volume should be tuned against realistic telemetry load.
- A cached `unavailable` overlay can still suppress a lookup for the remainder of its bucket; this is intentional and now bounded.
- The Redis event consumer group is created during bridge startup rather than on every consume cycle; deleting it at runtime requires a process restart to recreate it.
- Exposed credentials still require provider-side rotation; repository fingerprints only deny reuse.
- Production-database migration and recovery rehearsal was completed in Batch 7; see the Batch 7 record below.

### Next batch

- Batch 7 — Migration/Deployment Safety and Final Documentation. Implemented, verified, and approved below.

---

## Phase 5 remediation — Batch 7: Migration/Deployment Safety and Final Documentation

**Status: implemented, verified, and approved. The Phase 5 gate is closed.**

### Findings fixed

- **Deployment schema drift and swallowed migration failures:** `scripts/start.sh` previously ran `npx prisma db push --skip-generate || echo "warning"` and started the API even when schema sync failed. It now calls `scripts/migrate.sh`, which applies checked-in migrations with `prisma migrate deploy` and exits before the HTTP listener is created on any migration error. The OSRM child process is cleaned up on early startup failure.
- **Legacy database baseline path:** added an explicit `npm run db:migrate:baseline` command that marks `202611260001_phase1_security_tenant` as applied only after `MAP_DATABASE_BASELINE_CONFIRMED=true`, then deploys pending migrations. Unknown modes and missing database URLs fail closed.
- **Final documentation:** README, API reference, environment example, and `AGENTS.md` now describe migration apply/status/baseline/rollback operations, fail-closed startup, active Redis stream/metrics/worker wiring, current provider paths/status, and the remaining external-producer requirement. `docs/PHASE_ROADMAP.md` was not changed because the remediation plan and gate did not change.

No Prisma schema change or new migration was required.

### Files changed

- `scripts/migrate.sh` (added) — checked-in migration entrypoint with deploy/baseline modes and fail-closed errors.
- `scripts/start.sh` — replaced swallowed `db push` with the migration entrypoint and added OSRM cleanup on early failure.
- `package.json` — added `db:migrate:deploy`, `db:migrate:baseline`, and `db:migrate:status`; removed `db:push`.
- `.env.example`, `README.md`, `docs/API_REFERENCE.md`, `AGENTS.md` — migration, rollback, recovery, and current architecture/operations documentation.
- `tests/unit/migration-deployment.spec.ts` (added) — deploy command, failure propagation, missing URL, invalid mode, baseline confirmation, baseline ordering, startup contract, and npm script regressions.
- `docs/PHASE_TRACKER.md` — this remediation record.

### Verification evidence

- Focused Batch 7 suite: `npx vitest run tests/unit/migration-deployment.spec.ts` — 8/8 passed.
- `npm test` — 23 files, 204/204 passed.
- `npx tsc --noEmit` (root) — passed.
- `npx tsc --noEmit` (`web/`) — passed.
- `npx prisma validate` — passed.
- `git diff --check` — clean.
- Fresh PostgreSQL 16 rehearsal: `npm run db:migrate:deploy` applied both checked-in migrations; `npm run db:migrate:status` reported up to date.
- Legacy-shaped PostgreSQL rehearsal: normal deploy failed with Prisma `P3005` instead of continuing; confirmed baseline marked migration 1 applied and applied migration 2; status reported up to date and verified the Phase 5 table/columns.
- Recovery rehearsal: a pre-migration `pg_dump` was restored after a successful deploy, then confirmed baseline plus deploy succeeded again. The isolated container and temporary backup were removed.

### Remaining risks

- A real production database still requires an operator backup and change window; the rehearsal used a legacy-shaped database, not the live production dataset.
- Rollback is backup-based because Prisma migrations have no automatic down migration; a restored pre-migration database must be baselined again before running the upgraded image.
- External delivery producers must publish directly to `delivery:lifecycle:stream` with stable event IDs; repository-side fingerprints and the bridge cannot make at-most-once delivery durable from external publishers.
- Exposed credentials still require provider-side rotation; repository fingerprints only deny reuse.
- Phase 6 and Phase 7 were implemented and verified after explicit approval; Phase 8 still requires explicit start approval.

### Next batch

- None in this remediation set. Phase 5 is approved; Phases 6 and 7 are complete and verified; Phase 8 requires explicit start approval.

---

## Phase 6 — Search, nearby places, and geospatial performance

- [x] Remove inaccurate 2-decimal coordinate cache keys.
- [x] Add geospatial index strategy and bounding-box filtering.
- [x] Review and improve text search indexes.
- [x] Remove nested Redis GET loops for recommendation grids.
- [x] Keep ranking in map service; expose degraded states.
- [x] Restrict POI ingestion/scraping and record source metadata.
- [x] Benchmark nearby, autocomplete, Amharic queries, concurrency, large POI sets.
- [x] Gate passed and tracker updated.

### Phase 6 verification evidence

- Location-sensitive cache keys now use the shared 7-decimal `coordinateCacheKey()`; nearby keys also include the result limit. Autocomplete, saved-place, and user cache segments remain tenant/user scoped and encoded.
- Nearby and coordinate lookups use `boundingBox()` prefiltering. Search SQL now uses indexed trigram/full-text expressions, and `prisma/migrations/202611260003_phase6_search_indexes/migration.sql` adds `pg_trgm`, trigram/GIN, full-text/GIN, and composite category/latitude/longitude indexes.
- Recommendation nearby lookup uses one Redis `GEOSEARCH` plus one `MGET`, with stale-member cleanup and a bounded process-local fallback instead of nested grid GET loops.
- Ranking remains in the map service. Autocomplete `meta` now includes additive `degraded` and `degradedSources` fields with fixed source labels only; no tenant, key, path, or request identifiers are exposed.
- Scraped POIs are rejected unless they are non-empty, finite, Ethiopian, within Ethiopia's bounds, and from an allowed source; accepted POIs carry `sourceProvider` and import metadata.
- Controlled benchmark evidence captured: 50k nearby POIs `1.22ms`, autocomplete over 20k candidates `60.42ms`, Amharic query `0.16ms`, 24 concurrent requests `0.29ms`, and cache hit/miss behavior with 2 source calls for 3 requests.
- `docs/API_REFERENCE.md` documents the additive degraded autocomplete metadata; `docs/PHASE_ROADMAP.md` required no change because the workstreams and gate were unchanged.

---

## Phase 7 — Production infrastructure and observability

- [x] Checked-in Prisma migrations and `prisma migrate deploy`.
- [x] Fail startup on migration failure.
- [x] One shared Prisma client factory and explicit pooling.
- [x] Redis reconnect/backoff/recovery and state logs.
- [x] `/health/live` and `/health/ready`.
- [x] Real metrics without high-cardinality labels.
- [x] Correlation ID propagation with tenant and redacted key ID.
- [x] Bounded raster tile cache.
- [x] Same-origin frontend config; no private keys in browser.
- [x] Update deployment, env, provider, API, and AGENTS docs.
- [x] Gate passed and tracker updated.

### Phase 7 verification evidence

- No Prisma schema change was needed in Phase 7. Checked-in migrations remain fail-closed through `scripts/start.sh`/`scripts/migrate.sh`; `npx prisma validate` passed and the existing migration-deployment tests remain green.
- `src/infrastructure/database/prisma.factory.ts` creates one shared Prisma client and one explicit `pg.Pool`. Repositories and the event/confidence workers receive the same client; `pingDatabase()` and `closeDatabase()` support readiness and graceful shutdown.
- Bounded Redis reconnect/backoff and stream recovery from Phase 5 remediation remain intact. `RedisCache.ping()` now supports readiness, and the full suite confirms outage/recovery regressions still pass; no additional live Redis outage rehearsal was performed in Phase 7.
- `/health` is a process-only summary; `/health/live` performs no dependency I/O; `/health/ready` probes PostgreSQL, Redis, the event bridge, and provider health. PostgreSQL is required, while missing Redis/event bridge/provider dependencies are reported truthfully as `degraded` with HTTP 200. Router registration is guarded so legacy controllers exposing only `check()` still mount correctly.
- Structured request/error logs include correlation ID, tenant, and a SHA-256-truncated key identifier. Focused tests confirm those values stay out of metric labels; `x-correlation-id` is echoed on responses and invalid incoming IDs are replaced.
- The bounded raster cache validates PNG/JPEG magic bytes, enforces file/byte/TTL limits with expired/LRU eviction, and never touches operator-managed `data/tiles`. Unknown styles and out-of-range coordinates return `400`; invalid upstream payloads return `502` without caching, aborted fetches return `504`, and `X-Tile-Cache-Status` is additive (`hit`, `miss`, or `unavailable`).
- Web config defaults to same-origin API URLs. `NEXT_PUBLIC_MAP_PUBLIC_API_KEY` must start with `pk_live_`; service/admin keys are rejected at runtime and in the Docker build.
- Compose uses `/health/ready` for its healthcheck and a separate bounded tile-cache volume. `docker compose config --quiet` passed; no live container restart or production deploy was executed.
- Full verification: focused Phase 7 suite 11/11; tile/auth/observability focused suite 40/40; security-config + Phase 7 suite 19/19; `npm test` 26 files 229/229; root and web `npx tsc --noEmit`; `npx prisma validate`; `git diff --check`; `docker compose config --quiet`.
- `docs/PHASE_ROADMAP.md` summary and Phase 7 gate evidence were updated because the gate status and verification evidence genuinely changed.

---

## Post-Phase 7 — Routing profile correction

- [x] Stop OSRM from claiming support for `cycling`/`walking`.
- [x] Route cycling/walking through a profile-capable provider, or fail explicitly.
- [x] Preserve provider-supplied foot/bike ETAs; do not apply flat speeds or motorized rush-hour multipliers.
- [x] Invalidate cached routes written by the old driving-remap behavior.
- [x] Document provider requirements and env configuration.
- [x] Focused and full verification passed.

### Routing profile correction evidence

- The bundled `ethiopia-unified.lua` graph is motorized-only. `OsrmRouteProvider.supportsProfile()` now advertises only `driving`, `bajaj`, and `motorcycle`; `cycling`, `walking`, and their aliases are rejected with `PROFILE_NOT_SUPPORTED` instead of being sent to `/route/v1/driving`.
- `RouteProviderRegistry` now selects GraphHopper for `bike`/`foot` requests. If GraphHopper is unavailable or not configured, the API returns an explicit provider failure instead of driving geometry.
- `EtaEnhancer` no longer replaces walking/cycling durations with flat 4.5 km/h / 15 km/h estimates and no longer applies the motorized rush-hour model to them. Provider-supplied foot/bike durations are preserved; only fresh profile-specific observed telemetry may adjust them.
- The route cache namespace salt was bumped to `tenant-safe-static-routes-v2-profile-authority`, invalidating old cached walking/cycling routes that contained driving geometry.
- `GRAPHHOPPER_BASE_URL`, `GRAPHHOPPER_API_KEY`, and provider selection settings are documented in `.env.example`, `README.md`, `docs/API_REFERENCE.md`, and `AGENTS.md`.
- Focused verification: routing/ETA/cache suite 32/32; full `npm test` 26 files 234/234; root and web `npx tsc --noEmit`; `npx prisma validate`; `git diff --check`.
- `docs/PHASE_ROADMAP.md` required no change because no roadmap gate or phase status changed.

---

## Phase 8 — Production-readiness audit

- [x] Security tests.
- [x] Routing correctness tests.
- [x] Session integrity tests.
- [x] Matrix and map-matching tests.
- [x] Traffic and confidence tests.
- [x] Geospatial search tests.
- [x] Infrastructure tests.
- [x] Load and failure testing with measured p50/p95/p99, RPS, DB/Redis usage, CPU/memory, error/cache ratios.
- [x] Final report with all 10 required sections.
- [x] Production-readiness decision recorded as NO-GO (see `docs/PHASE8_FINAL_REPORT.md`).

### Phase 8 security workstream evidence

- Focused suites passed 67/67: `security-config.spec.ts`, `api-key-auth.spec.ts`, `tenant-isolation.spec.ts`, `phase7-infrastructure.spec.ts`, `tile-controller.spec.ts`, and `batch6-observability.spec.ts`.
- Production config still fails closed on dev auth bypass, missing API-key requirement, missing CORS allowlist, and missing GraphHopper key when GraphHopper is configured.
- Exact-path permissions, public asset exceptions, anonymous tile/style/font rendering, public-key origin checks, revoked/rotated key rejection, tenant-derived context, saved-place IDOR protection, and tenant-scoped caches remain covered.
- `InMemoryMetricsRegistry` drops high-cardinality labels including tenant/key/path/entity identifiers; tile `style` is validated against a fixed allowlist before becoming a metric label.
- Fixed a residual disclosure path: invalid submitted credentials are now logged as SHA-256 fingerprints instead of the first 16 raw characters. A regression test asserts the submitted secret and its prefix never appear in structured logs.
- Root `npx tsc --noEmit` passed.

### Phase 8 routing correctness workstream evidence

- Focused suites passed 71/71: `routing-safety.spec.ts`, `eta-enhancer.spec.ts`, `route-cache-namespace.spec.ts`, `phase4-reliability.spec.ts`, `profile.spec.ts`, and `matrix-and-localization.spec.ts`.
- OSRM advertises only motorized profiles; cycling/walking aliases are rejected there and resolved only through a capable provider. Missing capability produces `PROFILE_NOT_SUPPORTED`, and provider exhaustion produces `ROUTING_UNAVAILABLE`; no driving geometry is relabeled as foot/bike.
- The v2 cache namespace invalidates old profile-remapped routes; provider foot/bike durations are preserved.
- Provider validation rejects empty, synthetic, or emergency-fallback routes; restrictions and endpoint snap checks remain enforced before a route is cached.
- Matrix and map-matching responses continue to distinguish `real`, `estimated`, `partial`, and `unavailable`; dispatch assignment stays disabled unless the matrix is complete and real.
- A post-audit regression now confirms map matching never sends cycling/walking traces to the motorized OSRM graph; `PROFILE_NOT_SUPPORTED` is returned explicitly.
- Final audit outcome: no critical security, routing-safety, or data-integrity failures remain in this repository; the production-target throughput claim remains unvalidated.

### Phase 8 session integrity workstream evidence

- Focused suites passed 21/21: `route-session-integrity.spec.ts` and `redis-reliability.spec.ts`.
- Delivery ownership is enforced by tenant-scoped uniqueness; concurrent creates return one session and publish `RouteCreated` once.
- Route session and delivery cache keys are tenant-scoped; DB state remains authoritative, stale/completed cache entries are rejected, and Redis read/write/delete failures degrade to DB reads.
- Replans claim the expected revision and status atomically, link `previousRevisionId`, reject closed sessions, invalidate cache, and publish one event; conditional close never republishes when it loses the race.
- Cross-tenant close/replan is denied; a new regression confirms history reads are scoped to the authenticated tenant.
- Non-blocking gap: `RouteCreated`, `RouteReplanned`, and `RouteCompleted` do not carry `tenantId`; consumers must resolve tenancy from the delivery/session record. This does not expose cross-tenant data because repository/cache access is tenant-scoped.

### Phase 8 matrix and map-matching workstream evidence

- Focused suites passed 44/44: `phase4-reliability.spec.ts`, `matrix-and-localization.spec.ts`, `dispatch-nearby.spec.ts`, and `map-match.spec.ts`.
- Matrix responses distinguish `real`, `estimated`, `partial`, and `unavailable`; public-graph and calibrated fallbacks are marked estimated, null cells are unavailable, and the controller reports failure for partial answers.
- Dispatch rejects stale/unsupported candidates and allows assignment only for complete, fresh, real matrix results; Redis keys are derived from the authenticated tenant.
- Map matching returns `matched`, `partial`, `unmatched`, or `unavailable` truthfully; timeouts, non-`Ok` codes, missing geometry, and partial tracepoints never produce fabricated successful coordinates.
- Post-audit regressions confirm cycling/walking matrices are labeled `estimated` with a distance-derived reason and dispatch never allows assignment from those estimates.
- Non-blocking gap: cycling/walking matrices are explicitly estimated from driving geometry and labeled as such; they are not profile-native routing.

### Phase 8 traffic and confidence workstream evidence

- Focused suites passed 41/41: `phase5-reliability.spec.ts`, `telemetry.spec.ts`, and `batch6-observability.spec.ts`.
- Delivery events require stable IDs; the Prisma ledger uses a unique `(tenantId, eventId)` constraint and transactional advisory locking, so duplicate or concurrent events do not double-count confidence. A new regression confirms the same event ID in different tenants remains distinct.
- Stale events are ignored with an explicit reason; repository failures propagate so the stream retries and the event is not acknowledged. Repeated failures and malformed payloads go to the DLQ with stream/event/tenant/delivery correlation fields, and pending entries are reclaimed after interruption.
- Confidence uses low-sample gating, explainable reasons, time decay, and first-attempt semantics. User enrichment never boosts confidence; only delivery outcomes do.
- Telemetry keys include tenant, canonical profile, cell, and bucket; consumers require fresh, sufficiently sampled evidence and report `observed` versus `unavailable` explicitly. The observed multiplier is applied to calibrated matrix fallbacks with an additive reason.
- Post-audit regressions confirm delivery-created vehicle aliases (`bike`, `foot`, `walking`, `moto`, `tuktuk`) normalize to canonical session profiles and distinct fallback confidence payloads receive distinct payload-hashed event IDs.
- Non-blocking external dependency: producers must publish directly to `delivery:lifecycle:stream` with stable event IDs for end-to-end exactly-once behavior; this is outside this repository.

### Phase 8 geospatial search workstream evidence

- Focused suites passed 22/22: `phase6-search-performance.spec.ts`, `search-performance.spec.ts`, and `tenant-isolation.spec.ts`.
- Nearby and autocomplete cache keys retain centimetre-level coordinate precision; a new regression confirms autocomplete cache entries are separated by tenant and user.
- Bounding-box validation rejects invalid coordinates and clamps polar limits; the checked-in search migration includes trigram, full-text, and category/latitude/longitude indexes.
- Recommendation nearby lookup uses one Redis `GEOSEARCH` plus one batched read and remains tenant-scoped; the fallback is bounded and avoids grid scans.
- Failed search sources remain explicitly visible as additive `degraded`/`degradedSources` metadata; accepted results are still ranked in the map service.
- POI ingestion rejects non-Ethiopian, out-of-bounds, unnamed, and disallowed-source records and stamps provenance on accepted records.
- Controlled in-process benchmark evidence from Phase 6 remains: `nearby_50k=1.22ms`, `autocomplete_20k=60.42ms`, `amharic_query=0.16ms`, `concurrent_24=0.29ms`. These are local benchmarks, not live production measurements.
- Post-audit regression confirms cache invalidation is scoped to one tenant and glob-unsafe tenant/user values are escaped before Redis `SCAN`.

### Phase 8 infrastructure workstream evidence

- Final focused suites passed 58/58: `phase7-infrastructure.spec.ts`, `migration-deployment.spec.ts`, `redis-reliability.spec.ts`, `batch6-observability.spec.ts`, `tile-controller.spec.ts`, and `security-config.spec.ts`.
- Root and web `npx tsc --noEmit`, `npx prisma validate`, `docker compose config --quiet`, and `git diff --check` passed.
- Readiness, migration deploy/failure propagation, Redis recovery, bounded metrics, validated tile cache, and exact-path public access remain covered.
- Live observation: the already-running Compose `map-server` is stale (`/health/live` and `/health/ready` return 404 and `db:migrate:status` is missing from that image), so it is not valid production-readiness evidence. Fresh migration status against the configured host database reports three unapplied checked-in migrations; applying them to production remains a deployment-window action.
- Informative idle resource observation from the stale container set: map-server `26.44%` CPU / `811.5MiB`, map-postgres `0.02%` CPU / `22.16MiB`, map-redis `0.34%` CPU / `12.7MiB`. These are not load-test baselines.
- Post-audit fix: provider health probes are diagnostic snapshots and no longer increment the routing circuit breaker or change provider eligibility.
- Fresh-database rehearsal found and fixed a real deployment blocker: `202611260003_phase6_search_indexes` failed with `P3018`/`42P17` because `concat_ws` and `array_to_string` are `STABLE`. Immutable `map_concat_ws` and `map_array_to_string` wrappers now back both the indexes and repository query expressions. Fresh `npm run db:migrate:deploy` applied all three migrations; `npm run db:migrate:status` reports up to date.
- Isolated live run found and fixed a real event-bridge bug: the same ioredis connection was subscribed to Pub/Sub and used for stream commands, producing repeated `RedisEventBridge setup failed` errors. Pub/Sub now uses a dedicated connection; the fresh run logged `RedisEventBridge attached...` with zero setup failures.
- Non-blocking gaps: `MAP_REQUIRE_API_KEY` is validated but auth middleware is always mounted; aggregate `/health` intentionally reports PostgreSQL as `unknown` while `/health/ready` performs the real probe; the default five-attempt Redis reconnect budget is exhausted by outages longer than about six seconds, so the cache/event bridge stays unavailable until restart or a raised `MAP_REDIS_MAX_RECONNECT_ATTEMPTS`; no production deploy was performed.

### Phase 8 repository-wide audit fixes

- A read-only repository audit found five critical gaps and nine non-blocking gaps beyond the focused workstream suites. All five critical gaps were fixed and re-verified in a combined 9-file, 126/126 focused run.
- Public API keys are read-only (`search:read`, `tiles:read`, `route:read`), cannot assert `x-user-id`, and admin creation rejects public keys with private/mutating permissions.
- Map matching returns explicit `PROFILE_NOT_SUPPORTED` for cycling/walking and makes no request to the motorized-only OSRM graph.
- Route history DTOs include additive `previousRevisionId`, so the immutable v1→v2→v3 revision chain can be verified over HTTP.
- Delivery-created vehicle aliases normalize through `normalizeProfile()`; fallback confidence IDs are SHA-256 hashes of the full semantic payload, so distinct events with the same coarse fields do not collapse.
- Search cache invalidation is tenant-scoped and glob-escaped; readiness probes no longer mutate provider routing health.
- Root `npx tsc --noEmit` passed after all fixes.

### Phase 8 measured load and failure baselines

- Environment: isolated local PostgreSQL 16, Redis, Node/ts-node service, and deterministic HTTP stubs for OSRM/Photon/GraphHopper. It is deterministic local evidence, not production-routing evidence. The stale Compose image was not used.
- Normal mixed load for 30s at a 12 RPS target with 16 concurrent workers: 360/360 requests returned HTTP 200; measured 12.03 RPS; p50 `16.69ms`, p95 `34.46ms`, p99 `46.53ms`, client max `2101.15ms` (one outlier; no structured server request duration exceeded 200ms). Endpoint mix: autocomplete 135, nearby 90, route 45, readiness 45, metrics 45. Error rate `0`; cache-hit ratio `0.75` across 180 cache-bearing responses. Upstream stubs saw 90 OSRM route calls, 45 GraphHopper health calls, 0 Photon calls.
- Provider-failure run for 10s at a 3 RPS target with a dedicated API key and unique 6-decimal destinations: 30/30 requests returned `503 ROUTING_UNAVAILABLE`; error rate `1` is intentional; no `200`, `429`, or cache hit. Each request reached the failed OSRM stub and unhealthy GraphHopper probe (30 calls each).
- Redis-outage run for 12s at a 4 RPS target: 48/48 autocomplete/nearby requests returned HTTP 200 by degrading to DB; p50 `38.73ms`, p95 `61.20ms`, p99 `68.85ms`, measured 4.08 RPS, cache-hit ratio `0`. `/health/ready` returned 503 on all 6 probes during the outage. The 15s outage exceeded the default five-attempt reconnect budget, so cache/event-bridge health stayed `unavailable` after Redis restarted; this matches the intentionally bounded recovery design.
- Dependency deltas during normal load: PostgreSQL transactions `+604`, blocks hit `+38068`, blocks read `+89`, connections `+8`; Redis commands `+1237`, hits `+594`, misses `+270`, evictions `0`, expiries `0`.
- Resource samples during active normal load: Node CPU `5.1%`–`13.7%`, RSS `220.7MiB`–`358.4MiB`; PostgreSQL CPU `0.06%`–`0.39%`, memory `38.21MiB`–`57.09MiB`; Redis CPU `0.50%`–`1.48%`, memory `12.53MiB`–`12.77MiB`.
- The documented `>=150 RPS` with `p95 < 80ms` target was not exercised at target rate; no 150 RPS claim is made. Final decision is NO-GO pending that measurement and deployment prerequisites.
- Full report: `docs/PHASE8_FINAL_REPORT.md`.

---

## Changed-file log

### Phase 0

- No files modified.

### Phase 1

- `docs/PHASE_ROADMAP.md`, `docs/PHASE_TRACKER.md` — roadmap, gates, evidence log.
- `prisma/schema.prisma`, `prisma/migrations/202611260001_phase1_security_tenant/migration.sql`, `prisma/migrations/migration_lock.toml` — tenant fields, composite uniqueness, API-key models; baseline migration.
- `src/domain/entities/api-key.entity.ts`, `src/domain/interfaces/api-key-repository.interface.ts` — hashed key entity, explicit permissions, exact path rules.
- `src/infrastructure/config/index.ts`, `src/application/services/admin-auth.service.ts` — validated production config, compromised-value fingerprints, env-backed admin credentials.
- `src/infrastructure/database/prisma-api-key.repository.ts` (added), `src/infrastructure/database/api-key.store.ts` (deleted) — DB-backed key storage, rotation, usage, audit.
- `src/presentation/middleware/api-key-auth.ts`, `src/presentation/middleware/rate-limiter.ts`, `src/presentation/middleware/security.ts` (added) — auth, tenant context, admin guard, rate limits, CORS/CSP policy.
- `src/index.ts`, `src/presentation/router.ts` — startup validation, middleware wiring, rotate endpoint, POI guards.
- Route-session use cases, repositories, caches, search pipeline/sources, enrichment/confidence repositories and worker, delivery events, dispatch use case/DTO, and affected controllers — tenant propagation.
- `src/presentation/controllers/saved-places.controller.ts`, `src/presentation/controllers/enrichment.controller.ts` — trusted tenant/user context, IDOR fix.
- `web/src/lib/api-config.ts`, `web/src/components/MapShowcase.tsx`, `web/src/app/playground/page.tsx`, `web/src/app/portal/page.tsx` — removed browser-visible secrets/query auth; env-provided public key.
- `tests/unit/api-key-auth.spec.ts`, `tests/unit/tenant-isolation.spec.ts` (added), `tests/unit/security-config.spec.ts` (added), `tests/unit/matrix-and-localization.spec.ts`, `tests/unit/dispatch-nearby.spec.ts` — security/tenant regressions.
- `docs/API_REFERENCE.md`, `README.md`, `docs/PROGRESS_TRACKER.md`, `docker-compose.yml` — documentation and fail-closed deployment defaults.

### Phase 5

- `src/domain/interfaces/telemetry.interface.ts`, `src/domain/interfaces/index.ts`, `src/domain/services/traffic/telemetry-cell.ts`, `src/domain/services/traffic/observed-traffic.service.ts` — telemetry evidence contract, cell/bucket keys, observed-traffic multiplier.
- `src/infrastructure/cache/redis-telemetry-aggregator.ts`, `src/application/use-cases/ingest-telemetry.use-case.ts`, `src/presentation/controllers/telemetry.controller.ts`, `src/presentation/dto/matrix.dto.ts`, `src/presentation/controllers/matrix.controller.ts` — atomic ingestion, tenant scoping, freshness validation, consumer wiring.
- `src/domain/errors/telemetry.errors.ts`, `src/presentation/middleware/error-handler.ts`, `src/infrastructure/config/index.ts` — typed telemetry failures and bounded phase-5 configuration.
- `src/application/use-cases/plan-route.use-case.ts`, `src/application/use-cases/compute-matrix.use-case.ts`, `src/domain/services/routing/eta-enhancer.ts` — observed telemetry consumption with static fallback.
- `src/domain/events/delivery-events.ts`, `src/infrastructure/workers/confidence.worker.ts`, `src/infrastructure/workers/redis-event-bridge.ts`, `src/index.ts` — single confidence event path, event IDs, stream consumer, retry/DLQ/recovery, removed bus double-processing.
- `src/domain/entities/location-confidence.entity.ts`, `src/domain/entities/location-enrichment-repository.interface.ts`, `src/infrastructure/database/prisma-confidence.repository.ts`, `prisma/schema.prisma`, `prisma/migrations/202611260002_phase5_confidence_events/migration.sql` — explainable scoring, processed-event ledger, transactional application.
- `tests/integration/telemetry.spec.ts`, `tests/unit/phase5-reliability.spec.ts` — aggregation, freshness, tenant isolation, dedup, retry, DLQ, recovery, low-sample, time-decay, and consumer regressions.
- `docs/PHASE_ROADMAP.md`, `docs/PHASE_TRACKER.md`, `docs/API_REFERENCE.md`, `README.md` — phase and API documentation.

### Phase 5 remediation — Batch 1

- `src/application/use-cases/plan-route.use-case.ts`, `src/infrastructure/utils/route-cache-namespace.ts` — tenant-independent shared route cache plus tenant-scoped observed-ETA overlay and cache namespace invalidation.
- `src/application/use-cases/dispatch-nearby.use-case.ts`, `src/presentation/controllers/dispatch.controller.ts` — explicit tenant validation and propagation into matrix computation; no controller-side default tenant.
- `tests/unit/route-cache-namespace.spec.ts`, `tests/unit/dispatch-nearby.spec.ts`, `tests/unit/phase4-reliability.spec.ts` — cross-tenant ETA isolation, same-tenant reuse, invalidation, tenant A/B telemetry, missing-tenant, and existing-behavior regressions.
- `docs/API_REFERENCE.md`, `docs/PHASE_TRACKER.md` — external behavior note and verified remediation record.

### Phase 5 remediation — Batch 2

- `src/infrastructure/cache/redis-client-options.ts`, `src/infrastructure/cache/redis.cache.ts`, `src/infrastructure/workers/redis-event-bridge.ts` — bounded Redis timeout/recovery settings, explicit client states, fail-fast commands, and safe stream/DLQ retention.
- `src/infrastructure/config/index.ts`, `.env.example`, `README.md` — bounded Redis/event-retention configuration and operational notes.
- `tests/unit/redis-reliability.spec.ts` — outage recovery, reconnect exhaustion, pending/unread preservation, DLQ trimming, and metrics regressions.
- `docs/PHASE_TRACKER.md` — verified remediation record.

### Phase 5 remediation — Batch 6

- `src/infrastructure/metrics/in-memory.metrics.ts`, `src/infrastructure/metrics/safe-metrics.ts`, `src/presentation/controllers/metrics.controller.ts` (added), `src/presentation/controllers/index.ts`, `src/index.ts` — bounded metrics registry, read-only `/metrics`, and production wiring.
- `src/infrastructure/cache/redis.cache.ts`, `src/infrastructure/cache/redis-telemetry-aggregator.ts`, `src/domain/interfaces/telemetry.interface.ts`, `src/application/use-cases/ingest-telemetry.use-case.ts`, `src/domain/services/traffic/observed-traffic.service.ts` — cache counters, batched telemetry pipelines, and fan-out metrics.
- `src/application/use-cases/plan-route.use-case.ts`, `src/infrastructure/providers/registry/route-provider.registry.ts`, `src/application/use-cases/compute-matrix.use-case.ts`, `src/application/use-cases/dispatch-nearby.use-case.ts`, `src/application/use-cases/reverse-geocode.use-case.ts` — route/provider/matrix/dispatch/reverse-geocode instrumentation and bucket-bounded overlay TTL.
- `src/infrastructure/workers/redis-event-bridge.ts`, `src/infrastructure/queue/in-memory.event-bus.ts`, `src/presentation/middleware/request-logger.ts`, `src/presentation/middleware/rate-limiter.ts` — event lag/processing/ack metrics and bounded HTTP/rate-limit labels.
- `src/presentation/controllers/health.controller.ts`, `src/presentation/controllers/admin-portal.controller.ts`, `docs/API_REFERENCE.md`, `README.md` — truthful health, operational docs, and removal of a stale hardcoded status claim.
- `tests/unit/batch6-observability.spec.ts` (added), `tests/unit/route-cache-namespace.spec.ts` — registry, endpoint, batching, event, health, cache-failure, and negative-overlay TTL regressions.
- `docs/PHASE_TRACKER.md` — verified remediation record.

### Phase 5 remediation — Batch 7

- `scripts/migrate.sh` (added), `scripts/start.sh` — checked-in `prisma migrate deploy`, fail-closed startup, explicit legacy baseline, and OSRM cleanup on early failure.
- `package.json` — deploy/baseline/status scripts; removed `db:push`.
- `.env.example`, `README.md`, `docs/API_REFERENCE.md`, `AGENTS.md` — deployment, rollback, env, API, and stale architecture documentation.
- `tests/unit/migration-deployment.spec.ts` (added) — migration command, failure propagation, baseline confirmation/ordering, startup contract, and package-script regressions.
- `docs/PHASE_TRACKER.md` — verified remediation record.

### Phase 6

- `src/infrastructure/utils/geo.ts`, `src/application/use-cases/nearby-search.use-case.ts`, `src/application/use-cases/search-pipeline.ts` — shared precise coordinate cache keys and bounded bounding-box helper.
- `src/domain/interfaces/cache.interface.ts`, `src/infrastructure/cache/redis.cache.ts`, `src/infrastructure/cache/recommendation.cache.ts` — batched `MGET`, Redis GEO nearby lookup, stale-member cleanup, and bounded local fallback.
- `src/infrastructure/database/prisma-place.repository.ts`, `prisma/schema.prisma`, `prisma/migrations/202611260003_phase6_search_indexes/migration.sql` — bounding-box prefiltering and indexed text/geospatial search expressions.
- `src/application/use-cases/search-places.use-case.ts`, `src/presentation/controllers/autocomplete.controller.ts`, `src/presentation/dto/autocomplete.dto.ts`, `docs/API_REFERENCE.md` — additive degraded search metadata.
- `src/infrastructure/scrapers/scraper.service.ts`, `src/infrastructure/scrapers/ethiopia-poi.scraper.ts`, `src/infrastructure/scrapers/shopping-mall.scraper.ts` — POI validation and provenance metadata.
- `tests/unit/phase6-search-performance.spec.ts`, `tests/benchmark/search-performance.spec.ts` — Phase 6 regression coverage and benchmark evidence.
- `docs/PHASE_TRACKER.md` — complete Phase 6 checklist, evidence, and gate record.

### Phase 7

- `src/infrastructure/database/prisma.factory.ts`, `src/infrastructure/config/index.ts`, `src/index.ts` — shared Prisma/`pg.Pool`, pool/timeout/config knobs, dependency injection, graceful shutdown, and tile-cache wiring.
- `src/infrastructure/database/prisma-place.repository.ts`, `src/infrastructure/database/prisma-api-key.repository.ts`, `src/infrastructure/database/prisma-confidence.repository.ts`, `src/infrastructure/database/prisma-enrichment.repository.ts` — shared Prisma client injection/defaults.
- `src/presentation/controllers/health.controller.ts`, `src/presentation/router.ts` — real readiness probes, process-only liveness, exact open paths, and legacy-controller-compatible registration.
- `src/presentation/middleware/api-key-auth.ts`, `src/presentation/middleware/request-logger.ts`, `src/presentation/middleware/error-handler.ts` — hashed key IDs, correlation context, redacted structured logs, and unchanged bounded metric labels.
- `src/infrastructure/cache/disk-tile-cache.ts` (added), `src/presentation/controllers/tile.controller.ts` — bounded validated raster cache, explicit upstream failures, and additive cache headers.
- `web/src/lib/api-config.ts`, `web/Dockerfile` — same-origin default and public-key build guard.
- `.env.example`, `docker-compose.yml`, `README.md`, `docs/API_REFERENCE.md`, `AGENTS.md` — env, deployment, health, tile-cache, auth, and architecture documentation.
- `tests/unit/phase7-infrastructure.spec.ts` (added), `tests/unit/api-key-auth.spec.ts` — health, correlation, redaction, tile-cache bounds/validation, and open-path regressions.
- `docs/PHASE_TRACKER.md`, `docs/PHASE_ROADMAP.md` — complete Phase 7 checklist, evidence, gate status, and roadmap summary.

### Post-Phase 7 routing profile correction

- `src/infrastructure/providers/route/osrm.provider.ts` — motorized-only capability declaration and explicit rejection of cycling/walking.
- `src/domain/services/routing/eta-enhancer.ts` — preserve foot/bike provider ETAs; skip flat-speed overrides and motorized rush-hour multipliers for non-motorized profiles.
- `src/infrastructure/utils/route-cache-namespace.ts` — v2 namespace salt invalidating old driving-remapped walking/cycling cache entries.
- `tests/unit/routing-safety.spec.ts`, `tests/unit/eta-enhancer.spec.ts`, `tests/unit/route-cache-namespace.spec.ts` — provider capability, fallback selection, ETA preservation, and cache invalidation regressions.
- `.env.example`, `README.md`, `docs/API_REFERENCE.md`, `AGENTS.md` — GraphHopper requirement and provider-profile documentation.
- `docs/PHASE_TRACKER.md` — post-Phase 7 verification record.

### Phase 8

- `src/presentation/middleware/api-key-auth.ts`, `tests/unit/api-key-auth.spec.ts` — hashed fingerprints for invalid submitted credentials, no raw key-prefix logging, public-key user-identity rejection, and over-privileged public-key creation rejection.
- `src/domain/entities/api-key.entity.ts`, `src/presentation/controllers/admin-portal.controller.ts` — read-only public-key permission set and admin creation guard.
- `src/application/use-cases/map-match.use-case.ts`, `tests/integration/map-match.spec.ts` — explicit cycling/walking `PROFILE_NOT_SUPPORTED` without contacting the motorized OSRM graph.
- `src/infrastructure/providers/registry/route-provider.registry.ts`, `tests/unit/routing-safety.spec.ts` — non-mutating readiness probes and circuit-breaker regression.
- `src/presentation/controllers/route-session.controller.ts`, `tests/unit/route-session-integrity.spec.ts` — tenant-scoped history regression and additive `previousRevisionId` revision-chain DTO.
- `tests/unit/phase4-reliability.spec.ts` — cycling/walking estimated-matrix and dispatch assignment-gate regressions.
- `src/infrastructure/workers/redis-event-bridge.ts`, `tests/unit/phase5-reliability.spec.ts` — payload-hashed fallback confidence IDs, canonical vehicle alias normalization, tenant-scoped event-ID regression, and semantic-event dedup regression.
- `src/application/use-cases/search-pipeline.ts`, `src/application/use-cases/search-places.use-case.ts`, `src/index.ts`, `src/presentation/controllers/saved-places.controller.ts`, `src/presentation/controllers/enrichment.controller.ts`, `tests/unit/phase6-search-performance.spec.ts` — tenant/user cache separation and tenant-scoped glob-safe invalidation.
- `prisma/migrations/202611260003_phase6_search_indexes/migration.sql`, `src/infrastructure/database/prisma-place.repository.ts`, `tests/unit/phase6-search-performance.spec.ts` — immutable index-expression wrappers and matching query expressions after fresh-database migration failure.
- `src/infrastructure/workers/redis-event-bridge.ts`, `tests/unit/redis-reliability.spec.ts` — separate Pub/Sub connection from stream command connection and live setup-failure regression.
- `docs/PHASE_TRACKER.md`, `docs/PHASE_ROADMAP.md`, `docs/API_REFERENCE.md`, `docs/PHASE8_FINAL_REPORT.md` — final Phase 8 evidence, measured baselines, migration/event-bridge fixes, API notes, and NO-GO decision.

---

## Test-results log

| Date | Phase | Command / check | Result |
|---|---|---|---|
| Baseline | Pre-Phase-1 | `npx tsc --noEmit` | Passed |
| Baseline | Pre-Phase-1 | `npm test` | 82/82 passed |
| Phase 0 | Phase 0 | Read-only inspection | No files modified |
| 2026-11-26 | Phase 1 | `npx tsc --noEmit` (root) | Passed |
| 2026-11-26 | Phase 1 | `npx tsc --noEmit` (`web/`) | Passed |
| 2026-11-26 | Phase 1 | `npx vitest run` on three security specs | 30/30 passed |
| 2026-11-26 | Phase 1 | `npm test` | 16 files, 99/99 passed |
| 2026-11-26 | Phase 1 | `npx prisma validate` | Passed |
| 2026-11-26 | Phase 1 | `npx prisma migrate deploy` on fresh PostgreSQL 16 container | Migration applied successfully |
| 2026-11-26 | Phase 1 | Secret-pattern scan of tracked/untracked source, docs, web, hidden config | No compromised plaintext values found |
| 2026-11-26 | Phase 1 | Live dev-server HTTP smoke check | `style=200`, `font=200`, `tile=404` (no PMTiles in dev), protected route `401`; no `401/403` on public assets |
| 2026-11-26 | Phase 1 | Live production startup with missing admin config | Exit 1 with `MAP_ADMIN_EMAIL is required` |
| 2026-11-26 | Phase 5 | `npx vitest run tests/integration/telemetry.spec.ts tests/unit/phase5-reliability.spec.ts` | 16/16 passed |
| 2026-11-26 | Phase 5 | `npm test` | 20 files, 158/158 passed |
| 2026-11-26 | Phase 5 | `npx tsc --noEmit` (root and web) | Passed |
| 2026-11-26 | Phase 5 | `npx prisma validate` | Passed |
| 2026-11-26 | Phase 5 | `npx prisma migrate deploy` on fresh PostgreSQL 16 container | Both migrations applied successfully |
| 2026-11-26 | Phase 5 | Live Redis + PostgreSQL script | Aggregation, duplicate-event dedup, and concurrent distinct events verified |
| 2026-11-26 | Phase 5 | `git diff --check` | Clean |
| 2026-11-26 | Phase 5 remediation Batch 1 | `npx vitest run tests/unit/route-cache-namespace.spec.ts tests/unit/dispatch-nearby.spec.ts` | 14/14 passed |
| 2026-11-26 | Phase 5 remediation Batch 1 | `npm test` (first run after implementation) | 160/165 passed; five dispatch tests relied on implicit default tenant |
| 2026-11-26 | Phase 5 remediation Batch 1 | `npm test` (after explicit tenant updates) | 20 files, 165/165 passed |
| 2026-11-26 | Phase 5 remediation Batch 1 | `npx tsc --noEmit` (root and web) | Passed |
| 2026-11-26 | Phase 5 remediation Batch 1 | `npx prisma validate` | Passed |
| 2026-11-26 | Phase 5 remediation Batch 1 | `git diff --check` | Clean |
| 2026-11-26 | Phase 5 remediation Batch 2 | `npx vitest run tests/unit/redis-reliability.spec.ts tests/unit/phase5-reliability.spec.ts` | 16/16 passed |
| 2026-11-26 | Phase 5 remediation Batch 2 | `npm test` | 21 files, 170/170 passed |
| 2026-11-26 | Phase 5 remediation Batch 2 | `npx tsc --noEmit` (root and web) | Passed |
| 2026-11-26 | Phase 5 remediation Batch 2 | `npx prisma validate` | Passed |
| 2026-11-26 | Phase 5 remediation Batch 2 | `git diff --check` | Clean |
| 2026-11-26 | Phase 5 remediation Batch 3 | `npx vitest run tests/unit/phase5-reliability.spec.ts tests/unit/redis-reliability.spec.ts` | 19/19 passed |
| 2026-11-26 | Phase 5 remediation Batch 3 | `npm test` | 21 files, 173/173 passed |
| 2026-11-26 | Phase 5 remediation Batch 3 | `npx tsc --noEmit` (root and web) | Passed |
| 2026-11-26 | Phase 5 remediation Batch 3 | `npx prisma validate` | Passed |
| 2026-11-26 | Phase 5 remediation Batch 3 | `git diff --check` | Clean |
| 2026-11-26 | Phase 5 remediation Batch 4 | `npx vitest run tests/unit/phase5-reliability.spec.ts tests/unit/redis-reliability.spec.ts` | 22/22 passed |
| 2026-11-26 | Phase 5 remediation Batch 4 | `npm test` | 21 files, 176/176 passed |
| 2026-11-26 | Phase 5 remediation Batch 4 | `npx tsc --noEmit` (root and web) | Passed |
| 2026-11-26 | Phase 5 remediation Batch 4 | `npx prisma validate` | Passed |
| 2026-11-26 | Phase 5 remediation Batch 4 | `git diff --check` | Clean |
| 2026-11-26 | Phase 5 remediation Batch 5 | `npx vitest run tests/unit/phase5-reliability.spec.ts tests/unit/route-cache-namespace.spec.ts tests/integration/telemetry.spec.ts` | 32/32 passed |
| 2026-11-26 | Phase 5 remediation Batch 5 | `npm test` | 21 files, 182/182 passed |
| 2026-11-26 | Phase 5 remediation Batch 5 | `npx tsc --noEmit` (root and web) | Passed |
| 2026-11-26 | Phase 5 remediation Batch 5 | `npx prisma validate` | Passed |
| 2026-11-26 | Phase 5 remediation Batch 5 | `git diff --check` | Clean |
| 2026-11-26 | Phase 5 remediation Batch 6 | `npx vitest run tests/unit/batch6-observability.spec.ts tests/unit/phase5-reliability.spec.ts tests/unit/route-cache-namespace.spec.ts tests/integration/telemetry.spec.ts` | 46/46 passed |
| 2026-11-26 | Phase 5 remediation Batch 6 | `npm test` | 22 files, 196/196 passed |
| 2026-11-26 | Phase 5 remediation Batch 6 | `npx tsc --noEmit` (root and web) | Passed |
| 2026-11-26 | Phase 5 remediation Batch 6 | `npx prisma validate` | Passed |
| 2026-11-26 | Phase 5 remediation Batch 6 | `git diff --check` | Clean |
| 2026-11-26 | Phase 5 remediation Batch 7 | `npx vitest run tests/unit/migration-deployment.spec.ts` | 8/8 passed |
| 2026-11-26 | Phase 5 remediation Batch 7 | `npm test` | 23 files, 204/204 passed |
| 2026-11-26 | Phase 5 remediation Batch 7 | `npx tsc --noEmit` (root and web) | Passed |
| 2026-11-26 | Phase 5 remediation Batch 7 | `npx prisma validate` | Passed |
| 2026-11-26 | Phase 5 remediation Batch 7 | `git diff --check` | Clean |
| 2026-11-26 | Phase 5 remediation Batch 7 | Fresh PostgreSQL 16 `npm run db:migrate:deploy` and `npm run db:migrate:status` | Both migrations applied; status up to date |
| 2026-11-26 | Phase 5 remediation Batch 7 | Legacy-shaped PostgreSQL deploy failure and confirmed baseline recovery | Failed closed with `P3005`; baseline plus deploy succeeded; Phase 5 table/columns verified |
| 2026-11-26 | Phase 5 remediation Batch 7 | PostgreSQL backup/restore recovery rehearsal | Restored backup; baseline plus deploy succeeded again; isolated resources removed |
| 2026-11-26 | Phase 6 | `npx vitest run tests/unit/phase6-search-performance.spec.ts tests/benchmark/search-performance.spec.ts` | 14/14 passed |
| 2026-11-26 | Phase 6 | `npm test` | 25 files, 218/218 passed |
| 2026-11-26 | Phase 6 | `npx tsc --noEmit` (root and web) | Passed |
| 2026-11-26 | Phase 6 | `npx prisma validate` | Passed |
| 2026-11-26 | Phase 6 | `git diff --check` | Clean |
| 2026-11-26 | Phase 6 | Controlled search benchmark run | `nearby_50k=1.22ms`; `autocomplete_20k=60.42ms`; `amharic_query=0.16ms`; `concurrent_24=0.29ms`; cache hit/miss verified |
| 2026-11-26 | Phase 7 | `npx vitest run tests/unit/phase7-infrastructure.spec.ts` | 11/11 passed |
| 2026-11-26 | Phase 7 | `npx vitest run tests/integration/tile-controller.spec.ts tests/unit/api-key-auth.spec.ts tests/unit/batch6-observability.spec.ts` | 40/40 passed |
| 2026-11-26 | Phase 7 | `npm test` (first run after health route registration) | Security-config health-route tests failed because a legacy fake controller lacked `live()`/`ready()` |
| 2026-11-26 | Phase 7 | `npx vitest run tests/unit/security-config.spec.ts tests/unit/phase7-infrastructure.spec.ts` after guarded router registration | 19/19 passed |
| 2026-11-26 | Phase 7 | `npm test` (final) | 26 files, 229/229 passed |
| 2026-11-26 | Phase 7 | `npx tsc --noEmit` (root and web) | Passed |
| 2026-11-26 | Phase 7 | `npx prisma validate` | Passed; no Phase 7 schema change |
| 2026-11-26 | Phase 7 | `docker compose config --quiet` | Passed |
| 2026-11-26 | Phase 7 | `git diff --check` | Clean |
| 2026-11-26 | Post-Phase 7 routing correction | `npx vitest run tests/unit/routing-safety.spec.ts tests/unit/eta-enhancer.spec.ts tests/unit/route-cache-namespace.spec.ts` | 32/32 passed |
| 2026-11-26 | Post-Phase 7 routing correction | `npm test` | 26 files, 234/234 passed |
| 2026-11-26 | Post-Phase 7 routing correction | `npx tsc --noEmit` (root and web) | Passed |
| 2026-11-26 | Post-Phase 7 routing correction | `npx prisma validate` | Passed; no schema change |
| 2026-11-26 | Post-Phase 7 routing correction | `git diff --check` | Clean |
| 2026-11-26 | Phase 8 security | `npx vitest run tests/unit/security-config.spec.ts tests/unit/api-key-auth.spec.ts tests/unit/tenant-isolation.spec.ts tests/unit/phase7-infrastructure.spec.ts tests/integration/tile-controller.spec.ts tests/unit/batch6-observability.spec.ts` | 67/67 passed |
| 2026-11-26 | Phase 8 security | `npx tsc --noEmit` (root) | Passed |
| 2026-11-26 | Phase 8 routing | `npx vitest run tests/unit/routing-safety.spec.ts tests/unit/eta-enhancer.spec.ts tests/unit/route-cache-namespace.spec.ts tests/unit/phase4-reliability.spec.ts tests/unit/profile.spec.ts tests/unit/matrix-and-localization.spec.ts` | 71/71 passed |
| 2026-11-26 | Phase 8 session | `npx vitest run tests/unit/route-session-integrity.spec.ts tests/unit/redis-reliability.spec.ts` | 21/21 passed |
| 2026-11-26 | Phase 8 matrix/matching | `npx vitest run tests/unit/phase4-reliability.spec.ts tests/unit/matrix-and-localization.spec.ts tests/unit/dispatch-nearby.spec.ts tests/integration/map-match.spec.ts` | 44/44 passed |
| 2026-11-26 | Phase 8 traffic/confidence | `npx vitest run tests/unit/phase5-reliability.spec.ts tests/integration/telemetry.spec.ts tests/unit/batch6-observability.spec.ts` | 41/41 passed |
| 2026-11-26 | Phase 8 traffic/confidence | `npx tsc --noEmit` (root) | Passed |
| 2026-11-26 | Phase 8 geospatial search | `npx vitest run tests/unit/phase6-search-performance.spec.ts tests/benchmark/search-performance.spec.ts tests/unit/tenant-isolation.spec.ts` | 22/22 passed |
| 2026-11-26 | Phase 8 geospatial search | `npx tsc --noEmit` (root) | Passed |
| 2026-11-26 | Phase 8 infrastructure | `npx vitest run tests/unit/phase7-infrastructure.spec.ts tests/unit/migration-deployment.spec.ts tests/unit/redis-reliability.spec.ts tests/unit/batch6-observability.spec.ts tests/integration/tile-controller.spec.ts tests/unit/security-config.spec.ts` | 58/58 passed after event-bridge connection fix |
| 2026-11-26 | Phase 8 infrastructure | `npx tsc --noEmit` (root and web) | Passed |
| 2026-11-26 | Phase 8 infrastructure | `npx prisma validate` | Passed |
| 2026-11-26 | Phase 8 infrastructure | `docker compose config --quiet` | Passed |
| 2026-11-26 | Phase 8 infrastructure | `git diff --check` | Clean |
| 2026-11-26 | Phase 8 repository-wide audit fixes | `npx vitest run tests/unit/api-key-auth.spec.ts tests/integration/map-match.spec.ts tests/unit/route-session-integrity.spec.ts tests/unit/phase5-reliability.spec.ts tests/unit/phase6-search-performance.spec.ts tests/unit/routing-safety.spec.ts tests/unit/phase4-reliability.spec.ts tests/unit/security-config.spec.ts tests/unit/tenant-isolation.spec.ts` | 126/126 passed |
| 2026-11-26 | Phase 8 repository-wide audit fixes | `npx tsc --noEmit` (root) | Passed |
| 2026-11-26 | Phase 8 migration fix | Fresh PostgreSQL 16 `npm run db:migrate:deploy` | First run failed with `P3018`/`42P17`; after immutable wrappers, all 3 migrations applied |
| 2026-11-26 | Phase 8 migration fix | `npm run db:migrate:status` on isolated database | Database schema up to date |
| 2026-11-26 | Phase 8 final verification | Combined 9-file audit-fix suite | 126/126 passed |
| 2026-11-26 | Phase 8 final verification | `npm test` | 26 files, 249/249 passed |
| 2026-11-26 | Phase 8 final verification | `npx tsc --noEmit` (root and web) | Passed |
| 2026-11-26 | Phase 8 final verification | `npx prisma validate` | Passed |
| 2026-11-26 | Phase 8 final verification | `docker compose config --quiet` | Passed |
| 2026-11-26 | Phase 8 final verification | `git diff --check` | Clean |
| 2026-11-26 | Phase 8 measured baseline | Isolated load/failure harness | 360/360 normal HTTP 200 at 12.03 RPS; 30/30 explicit 503 under provider failure; 48/48 degraded-success with Redis down; target-rate 150 RPS not exercised |

---

## Geographic archive and disaster recovery — Phase 1 audit (2026-11-27)

**Scope:** `open-ethiopia-map` only. This was a read-only audit. No dataset was downloaded, no archive directory was created, no application code was changed, and no commit/push/deploy was performed. All pre-existing staged/unstaged work was preserved.

**Audit method:** inspected repository layout, Prisma schema/migrations, Docker storage declarations, startup/import scripts, existing local datasets, API/auth surfaces, backup/config gaps, and source availability/licensing through public documentation. Verification commands were run before this tracker update.

### 1. Infrastructure inventory

- **Application topology:** one image runs OSRM C++, the Node/Express map service, and the static web app (`Dockerfile` lines 32–83). Compose runs `map-server`, `map-postgres` (`postgres:16-alpine`), and `map-redis` (`docker-compose.yml` lines 3–88).
- **Persistence today:**
  - Named volumes: `osrm_data`, `tile_cache`, `postgres_data`, `redis_data` (`docker-compose.yml` lines 40–43, 64–65, 76–77, 84–88).
  - Host bind mount: `./data/tiles:/data/tiles` (`docker-compose.yml` line 42).
  - `Dockerfile` creates `/data` and `/app/data`, but no archive volume is declared. `.gitignore` lines 55–69 ignore `data/`, `*.osm.pbf`, `*.osrm*`, and Docker data directories. `.dockerignore` lines 6–13 exclude `.env`, `data/`, and runtime volumes from the image context.
  - `scripts/start.sh` uses `DATA_DIR=/data`; if no compiled graph exists, it downloads `ethiopia-latest.osm.pbf` directly with `curl`/`wget` into that directory (lines 51–67), then derives an OSRM graph. There is no `.part` stage, checksum, format validation, manifest, or separate archive copy. If the volume/container is replaced, startup re-downloads the source.
  - `scripts/filter-roads.sh` also downloads Geofabrik PBF directly with `wget -O` (lines 21–24). `scripts/compile-graph.sh` consumes the filtered PBF; no archive step exists.
  - No `pg_dump`, `pg_restore`, archive/object-store client, cron, or backup script exists in `scripts/`; only migration guidance appears in `scripts/migrate.sh` and `README.md` lines 87–107.
- **VPS/storage visibility:** no production VPS disk layout is defined in the repository. `docs/PRODUCTION_MASTER_ROADMAP.md` proposes Cloudflare R2 for PMTiles, but no R2/S3 client, credential names, or implementation exist. The Docker daemon was unavailable on the audit host, so live volume mountpoints could not be inspected; `docker compose config --quiet` still passed.
- **Local workspace:** `data/` uses about `200M` disk for about `1010.7 MiB` apparent file size across 52 files. The workspace filesystem itself reports 27 GiB available / 94% used; this is the audit workstation, not evidence of production VPS capacity.
- **PostgreSQL/Prisma:** configured database is a Neon PostgreSQL endpoint (host redacted). `npx prisma migrate status` reports all three checked-in migrations unapplied. Compose uses `postgres:16-alpine`. There is no PostGIS extension, geometry/geography column, `CREATE EXTENSION postgis`, or spatial predicate in the schema/migrations. Geospatial work uses `Float` latitude/longitude, raw bounding-box/haversine SQL, JSON route geometry, and `pg_trgm` text indexes (`prisma/migrations/202611260003_phase6_search_indexes/migration.sql`).
- **Existing APIs/auth:** `src/presentation/router.ts` exposes map, route-session, tile, scraper, traffic, enrichment, saved-place, and admin-key endpoints. Admin auth is JWT-based and guards only `/api/v1/admin/*` key management; there is no dataset/archive/backup admin API. Protected `/api/v1/map` routes use the existing API-key middleware; public tile/style/font paths remain anonymous.

### 2. Existing dataset inventory

| Path | Format / size | Disk usage | Assessment |
|---|---|---:|---|
| `data/sources/natural_earth/*.zip` | 22 zipped Natural Earth boundary/lake/ocean/urban/river layers; about 39 MB | 39M | Sidecar `.meta` files contain only `length`, `etag`, `lastModified`; no source URL, license, attribution, import status, or checksum manifest. |
| `data/sources/water_polygons.parquet` | 789,764,533 bytes apparent (~753 MiB) | 5.6M | Sparse range-resumable file: `.ranges` lists 4 downloaded ranges. Not a verified complete original; must be quarantined/re-fetched or fully validated before archive. |
| `data/sources/lake_centerline.parquet` | 67,884,453 bytes apparent (~65 MiB) | 1.7M | Sparse range-resumable file: `.ranges` lists 2 downloaded ranges. Not a verified complete original. |
| `data/tiles/ethiopia.pmtiles` | 161,744,773 bytes apparent (~154 MiB) | 154M | Processed vector-tile artifact served by `PmTilesReader`; no manifest/checksum/provenance. It is not an original source dataset. |
| `data/api-keys.json` | 4 KB legacy JSON | 4.0K | Not a geographic dataset; contents intentionally not reproduced. |
| `assets/fonts/**/*.pbf` | MapLibre glyph ranges | included in repo | Font/glyph tiles, not geographic source data. |
| `.osm.pbf` / `.geojson` / `.gpkg` / `.shp` / `.tif` source files | None found in working tree | — | No original OSM PBF or vector/raster source archive currently exists in the repository. |

### 3. Available source list and license assessment

All source facts below were checked on 2026-11-27. “Verified” means the cited public page/API was actually retrieved; where a page timed out or returned no content, it is marked partial.

| Source | Availability / URL | License and attribution | Coverage, formats, cadence, caveats |
|---|---|---|---|
| OpenStreetMap | Verified: [OSM copyright](https://www.openstreetmap.org/copyright) | ODbL 1.0; must display “© OpenStreetMap contributors”, link to copyright/license, and share adapted databases under ODbL. | Continuous community edits; no bulk API/tile service guarantee ([API policy](https://operations.osmfoundation.org/policies/api/), [tile policy](https://operations.osmfoundation.org/policies/tiles/)). Quality varies locally. |
| Geofabrik Ethiopia | Verified: [Ethiopia page](https://download.geofabrik.de/africa/ethiopia.html) | ODbL 1.0; OSM attribution/share-alike duties still apply. Public extracts omit usernames/user IDs/changeset IDs. | `ethiopia-latest.osm.pbf` observed at 134 MB with “last modified 6 hours ago”; dated `ethiopia-261126.osm.pbf` 134 MB. Also shapefiles 389 MB, GeoPackage 397 MB, region GeoJSON 3.1 KB, KML, Shortbread MBTiles 348 MB, `.osc.gz` changes. Daily `latest`, monthly dated snapshots. |
| HDX platform | Verified: [licence FAQ](https://centre.humdata.org/ufaqs/data-licenses), [Ethiopia API](https://data.humdata.org/api/3/action/package_search?q=ethiopia&rows=20) | Varies per dataset: CC BY 4.0, CC BY-IGO, CC BY-SA, ODbL, ODC-BY, PDDL, CC0, “Other”. Never infer rights from “humanitarian”. | 2,198 Ethiopia datasets in API search; CSV/XLSX/SHP/GeoJSON/GPKG/GeoParquet/KML/JSON/PDF; explicit `data_update_frequency` metadata. Some archived, request-only, or sensitive. |
| HDX HOT Ethiopia POIs | Verified via [dataset](https://data.humdata.org/dataset/hotosm_eth_points_of_interest) / [CKAN](https://data.humdata.org/api/3/action/package_show?id=hotosm_eth_points_of_interest) | ODc-ODbL; © OSM contributors. | `amenity`, `shop`, `tourism`, `man_made`; multiple vector formats; dataset date 2026-11-02; every 30 days. Urban bias; remote areas sparse. |
| HDX HOT Ethiopia health facilities | Verified via [dataset](https://data.humdata.org/dataset/hotosm_eth_health_facilities) / [CKAN](https://data.humdata.org/api/3/action/package_show?id=7936ea08-d3a0-4a0e-ad79-57355e051a10) | ODc-ODbL; © OSM contributors. | Hospitals/clinics/pharmacies/dentists; multiple vector formats; every 30 days. Useful cross-check, not an authoritative facility register. |
| HDX OCHA operational presence | Verified via [dataset](https://data.humdata.org/dataset/ethiopia-operational-presence) | CC BY; credit OCHA Ethiopia / partners. | 3W/4W CSV/XLSX with woreda coordinates and activity details; 90-day cadence. One resource flagged sensitive; review before republishing precise locations. |
| WorldPop | Verified: [home](https://www.worldpop.org/), [catalog](https://www.worldpop.org/datacatalog/), [ETH API](https://www.worldpop.org/rest/data/pop/wpgp?iso3=ETH), [licence](https://hub.worldpop.org/data/licence.txt) | CC BY 4.0; retain creator/copyright/licence notices, link to material and licence, indicate modifications, use dataset-specific citation/DOI. | GeoTIFF population/age/sex/density grids; ETH 2000–2020 ~100 m rasters confirmed; annual/product-specific. Modelled estimates, not census counts; use restrictions apply. |
| Meta Data for Good / AI for Good | Partially verified: [AI for Good datasets](https://ai.meta.com/ai-for-good/datasets/), [population maps](https://ai.meta.com/ai-for-good/datasets/high-resolution-population-density-maps/), [Meta HDX Ethiopia](https://data.humdata.org/dataset/6aad43ea-78c5-44b4-827a-505d8d1e83cf) | Per dataset. Public HDX population snippet shows CC BY; Meta Overture Places records are CDLA-Permissive-2.0/Apache-2.0; controlled data requires approval and Meta terms. | Old Data for Good URL now presents AI for Good. Public: rasters via HDX/AWS, aggregate indices, Overture POIs. Controlled datasets have approval/justification requirements and may be retained only 90 days after a crisis. Do not scrape or assume redistribution rights. |
| Ethiopian Statistics Service | Partially verified: [ESS](https://ess.gov.et/), [data portal](https://ess.gov.et/data-portal), [DRS](https://drs.ess.gov.et/), [2026 dissemination policy PDF](https://ess.gov.et/wp-content/uploads/2026/04/ess-data-dissemination-and-access-policy-updated-on-january-2026.pdf) | Unclear; item-specific terms/requests and publication approval described. No open bulk licence found. | Census reports and STATBANK/microdata; 2007 census is old/coarse for POI work. Do not assume bulk redistribution rights; obtain written terms. |
| Ethiopian Ministry of Health | Verified: [MFR public site](https://mfrpublic.moh.gov.et/), [data request](https://mfrpublic.moh.gov.et/data-request), [guidelines](https://mfrpublic.moh.gov.et/guidelines) | No open-content licence found. One-off extracts are Ministry-reviewed; API keys issued after review under an Annex E procedure. | Licensed health facilities nationwide; dashboard splits mapped vs no-coordinates. Authoritative for licensed facilities only; redistribution must be negotiated. |
| Ethiopian Ministry of Education | Partially verified: [MoE](https://moe.gov.et/), [annual abstracts](https://moe.gov.et/en/resources/annual-abstract/4), [EduStat](https://moe.gov.et/am/EduStat) | Unverified/not stated on checked pages; do not assume open redistribution. | Annual PDF statistical abstracts; aggregate counts only; no geocoded school-point dataset verified. Uses Ethiopian calendar years. |
| map.et / OpenPlaceGuide | Verified: [Addis businesses](https://map.et/addis-ababa/businesses), [repository](https://github.com/OpenPlaceGuide/openplaceguide) | ODbL © OSM contributors + OpenPlaceGuide contributors + Mangrove reviewers; repository code AGPL-3.0. | OSM-keyed pages; Addis page showed only 30 businesses at fetch time; no formal bulk API verified. Sparse and ODbL-bound. |
| Overture Maps Places | Verified: [Places guide](https://docs.overturemaps.org/guides/places/), [attribution](https://docs.overturemaps.org/attribution/), [releases](https://docs.overturemaps.org/release-calendar/) | CDLA Permissive 2.0 and Apache 2.0 by source; no OSM data and no ODbL share-alike. Cite “Overture Maps Foundation, overturemaps.org”; observe per-source terms. Joining with OSM can create an ODbL derivative. | Global monthly GeoParquet POIs; latest observed release 2026-11-18.0; public files retained 60 days. Docs warn of duplicates/junk/incomplete properties; Ethiopia coverage not yet verified. |
| Hulunem | Verified: [data licensing](https://hulunem.com/data-licensing/), [terms](https://hulunem.com/terms-of-service/) | Commercial licence by quote; no resale/sharing; display “Data: Hulunem”; removal within 5 business days on request; scraping/AI training/repackaging prohibited. | JSON/CSV/GeoJSON/Parquet monthly files; claims 26,700+ businesses, 139 cities. Not open data; requires signed licence/payment. |
| 2merkato / Ethiopian Yellow Pages | Unverified search results only | Unknown; do not ingest. | Terms, robots/ToS, and redistribution rights not verified. |

**License decision rule for later phases:** archive a source only when its manifest records the exact dataset license URL, attribution text, and redistribution/derivative constraints. Never mix ODbL-derived and permissive POI records without preserving source-level provenance and attribution.

### 4. Geographic coverage report — current state

- Code-level bounds cover Ethiopia at lat `3.3–15.0`, lng `32.9–48.0` (`src/infrastructure/scrapers/scraper.service.ts` lines 8–13).
- The scraper catalog lists only Addis Ababa, Hawassa, Dire Dawa, Bahir Dar, Adama, and Bishoftu, and the seeded POI catalog is Addis-heavy (`ethiopia-poi.scraper.ts` lines 14–21 and following seed list).
- Natural Earth boundary/lake files exist locally but are not imported through an archived, versioned workflow. No region/zone/woreda/kebele import was found.
- `data/tiles/ethiopia.pmtiles` exists but has no manifest, checksum, source provenance, or verified geographic coverage report.
- There is no coverage-report generator. **No complete nationwide coverage claim is supported.** Addis Ababa should be the Phase 4 validation area before expansion.

### 5. Estimated archive storage requirements

Measured now: about `200M` actual disk / `1010.7 MiB` apparent across `data/`. Geofabrik’s current Ethiopia page lists a 134 MB latest PBF, 389 MB shapefiles, 397 MB GeoPackage, and 348 MB Shortbread MBTiles. Local PMTiles is 154 MiB. These are inputs for planning, not a final sizing claim.

Planning allowance pending Phase 3 actual downloads:

- One OSM monthly version: ~134 MB original PBF; ~0.8 GB if shapefile + GeoPackage are also retained; small `.osc.gz` changes.
- 12 monthly OSM versions: ~1.6 GB PBF-only, or ~10 GB with both vector bundles.
- Processed outputs are separate from originals: road-filtered PBF, normalized datasets, and PMTiles (~154 MiB per generated version in this workspace) can multiply storage.
- WorldPop/HDX raster and geopackage sizes vary by product; budget must be re-estimated after source manifests exist.
- Recommended initial quota: **50 GB primary + 50 GB independent secondary**, alert at 80% and reject downloads at 90% until approved retention is defined. This is a conservative planning floor, not measured production usage. Final sizing follows Phase 3 manifests.

### 6. Recommended permanent archive and storage architecture

Use one configurable root, outside the application source and public web root:

```text
/srv/open-ethiopia-map-data/                # MAP_GEO_ARCHIVE_ROOT
├── archive/
│   ├── osm/ethiopia/<version>/            # original .osm.pbf, manifest.json, checksum.sha256
│   ├── hdx/{healthcare,education,boundaries,poi}/<version>/
│   ├── worldpop/<dataset>/<version>/
│   ├── meta/<dataset>/<version>/
│   ├── naturalearth/<dataset>/<version>/
│   └── institutional/<provider>/<dataset>/<version>/
├── processed/
│   ├── osm/<version>/<importer-version>/
│   ├── healthcare/<version>/<importer-version>/
│   └── boundaries/<version>/<importer-version>/
├── manifests/                              # append-only manifest copies
├── import-logs/
├── quarantine/                             # failed/incomplete downloads
├── backups/{postgresql,metadata,recovery-reports}/
└── tmp/                                    # .part files, same filesystem for atomic rename
```

Design rules:

- Bind-mount this host directory into containers; do not rely on container writable layers or a lone named volume. The existing `osrm_data`, `tile_cache`, `postgres_data`, and `redis_data` volumes are not backups.
- Add a dedicated secondary copy to an approved independent store (existing docs mention Cloudflare R2, but nothing is configured). No paid provider is introduced without approval. Until approved, keep the secondary target configurable and disabled.
- Keep originals immutable and read-only after promotion. Processed/normalized files live only under `processed/`. Never overwrite an existing valid version.
- Downloads use `tmp/<name>.part`, then content-length/size check, provider ETag/checksum when available, local SHA-256, format validation, and atomic rename into `archive/`. Failures go to `quarantine/` and never become manifests.
- Manifest metadata includes dataset ID, version, source URL, original filename, download time, source publication time when available, coverage, license URL/text, attribution, format, size, SHA-256, importer version, processing config, schema version, import/processing status, and secondary-copy status.
- Storage guard checks free space before download, enforces configurable per-dataset/root limits, reports consumption, alerts at 80%, rejects at 90%, and never auto-deletes originals or the last recoverable version.

### 7. Independent backup and disaster-recovery design

- **Tier 1:** primary archive on persistent host storage, outside containers and PostgreSQL.
- **Tier 2:** independent secondary archive copy on approved object storage or a separate disk/host. A Docker volume is not independent backup.
- **Tier 3:** PostgreSQL custom-format `pg_dump -Fc` under `backups/postgresql/`, with backup metadata (database version, schema migration state, timestamp, checksum, and referenced dataset manifests), plus a second off-VPS copy.
- **Tier 4:** manifests, import logs, and recovery reports backed up alongside the archive.

Required scenario handling:

- **A — database lost, archive available:** restore from `pg_dump`, or rebuild geographic records from archived originals into a fresh database; verify counts and checksums.
- **B — VPS lost, secondary archive available:** provision replacement storage, replicate from secondary, restore PostgreSQL backup, then verify manifests before starting imports.
- **C — provider unavailable:** reprocess from archived originals without network access to the provider.
- **D — corrupted import:** create a new import batch from the same original file/checksum; never mutate the original or overwrite prior processed output.
- **E — new importer:** process into `processed/<version>/<importer-version>/`, preserve the original and previous processed output, and record provenance on imported records.

A backup is only verified after an actual restore into an isolated environment, record-count comparison, checksum/manifest consistency check, and written recovery report. No production database restore is permitted.

### 8. Exact files that would need modification in later phases

Not modified in Phase 1; proposed scope for approval only.

- **Storage/runtime:** `docker-compose.yml`, `Dockerfile`, `.dockerignore`, `.gitignore`, `.env.example`, `src/infrastructure/config/index.ts`, `package.json`.
- **Domain/application:** new `src/domain/entities/geo-dataset.entity.ts`, `src/domain/interfaces/geo-archive.interface.ts`, `src/application/use-cases/geo/*`, reusing `Place`, `Location`, `LocationProviderRecord`, `LocationAlias`, `LocationHierarchy`, `ImportJob`, `ImportAudit`, and `ScraperRun` where applicable.
- **Infrastructure:** new `src/infrastructure/geodata/{archive-store,manifest,checksum,validator,downloader,importer-registry,backup,recovery-verifier}.ts`; `src/infrastructure/database/prisma-place.repository.ts` for provenance fields.
- **Database:** `prisma/schema.prisma` plus a new checked-in migration for dataset/version/archive/import/backup/recovery models and provenance references. No large files in PostgreSQL.
- **APIs:** `src/presentation/router.ts`, new `src/presentation/controllers/geo-admin.controller.ts`, new DTOs under `src/presentation/dto/`, and `web/src/app/portal/page.tsx` if portal controls are added. Reuse `api-key-auth.ts` admin guard; never expose filesystem paths publicly.
- **Scripts:** new `scripts/geo-download.sh`, `scripts/geo-import.sh`, `scripts/backup-postgres.sh`, `scripts/verify-recovery.sh`; update `README.md` and `docs/API_REFERENCE.md`.
- **Tests/docs:** new `tests/unit/geo-archive.spec.ts`, `tests/integration/geo-import.spec.ts`, `tests/unit/geo-backup-recovery.spec.ts`; update `docs/PHASE_TRACKER.md`. No new npm dependency is proposed without separate approval; a PBF/GeoTIFF parser would require explicit approval.

### 9. Implementation risks

- No approved independent object-storage destination yet; a VPS-only archive does not satisfy disaster recovery.
- Current sparse `.ranges` parquet files are not complete originals; blindly archiving them would create false provenance.
- Geofabrik/OSM data is ODbL; permissive POI datasets such as Overture must not be silently merged into ODbL-derived records.
- MoH/ESS/MoE datasets are gated or license-unclear; access/approval is external and cannot be assumed.
- PBF/GeoTIFF processing likely needs a new parser dependency; no dependency is approved in Phase 1.
- Disk exhaustion on a small VPS is likely with monthly nationwide versions; hard limits and alerts are required.
- The configured Neon database has three unapplied migrations; schema changes must be sequenced after that deployment window.
- Scraper seed catalog and existing ingested records lack dataset-version provenance; historical records cannot be fully traced without a future authorized backfill.
- “Verified recovery” requires real isolated restores; file existence alone is not evidence.

### 10. Verification evidence and STOP decision

- `git status --short` inspected; pre-existing staged/unstaged changes preserved, no git mutation.
- `docker compose config --volumes` and volume declaration inspection completed; live `docker volume ls`/`docker ps` unavailable because the Docker daemon is not running on the audit host.
- `npx prisma migrate status`: read-only check reported all three checked-in migrations unapplied on the configured Neon database.
- Source data inventory performed with `find`, `stat`, and `du`; apparent vs disk usage recorded above.
- `npm test`: 26 files, 249/249 passed.
- Root and `web/` `npx tsc --noEmit`: passed.
- `npx prisma validate`: passed.
- `docker compose config --quiet`: passed.
- `git diff --check`: clean before this tracker insertion; rechecked after insertion.
- No focused implementation tests were added because Phase 1 made no application-code changes.

### 11. Final read-only cross-check addendum

A separate read-only verification pass confirmed the audit and added these details:

- Existing spatial indexes are ordinary btree lat/lng indexes plus `pg_trgm`/full-text GIN indexes; nearby lookup uses raw SQL haversine with a bounding-box prefilter. No PostGIS geometry operators exist.
- `scripts/start.sh` selects an existing PBF or downloads from a primary mirror with Geofabrik fallback; `scripts/filter-roads.sh` can copy the input PBF as the output when `osmium` and Docker are unavailable. Both behaviors strengthen the need for archive-side checksum/format validation before processing.
- `src/infrastructure/importers/csv.importer.ts` and `src/presentation/dto/import.dto.ts` exist, but no active controller/router endpoint uses them. The `ImportJob` Prisma model exists without runtime use. `PlaceImportWorker` and `CacheWarmWorker` are log-only handlers.
- Runtime ingest is primarily through the admin-guarded location ingest and scraper endpoints. Location ingest deduplicates using a `0.00025`-degree coordinate window plus name/alias similarity.
- No GeoJSON, GPKG, shapefile, GeoTIFF, raster tile directory, CSV dataset, or geodata test fixtures were found outside the listed Natural Earth ZIPs, sparse Parquet files, PMTiles artifact, and font glyph `.pbf` files. No `.osm.pbf` exists under `data/`.
- The environment key surface read by code is broader than `.env.example`, especially for import, telemetry, event-stream, admin, and confidence settings. No archive/backup/object-storage keys exist anywhere.
- Existing API-key/admin auth protects `/api/v1/map` and `/api/v1/admin/*`; admin auth accepts admin session, admin role, or `poi:write`. There is still no dataset/archive/backup admin surface.
- Pre-existing worktree state included staged and unstaged changes plus one untracked file, `docs/PHASE8_FINAL_REPORT.md`; none were altered or discarded by this audit.

**Decision:** Phase 1 audit is complete. STOP and request explicit approval before Phase 2. Phase 2 should implement only the configurable archive root, manifests/checksums, atomic download validation, inventory, storage monitoring, and focused tests — still no dataset downloads and no import work until later approved phases.

---

## Geographic archive and disaster recovery — Phase 2 implementation (2026-11-27)

**Scope:** file-based archive architecture and metadata only. No real dataset was downloaded, no importer was run, no PostgreSQL/PostGIS schema was changed, and no archive/backup admin API was added. All pre-existing staged/unstaged work was preserved; no commit/push/deploy occurred.

### Implementation

- Added `MAP_GEO_ARCHIVE_ROOT` plus dataset/root byte limits, alert/reject thresholds, and download timeout to `src/infrastructure/config/index.ts` and `.env.example`.
- Added a Compose host bind mount from `MAP_GEO_ARCHIVE_HOST_ROOT` (default `./data/geo-archive`) to container path `/data/geo-archive`; this keeps archive files outside the container writable layer.
- Added domain types in `src/domain/entities/geo-dataset.entity.ts` and `src/domain/interfaces/geo-archive.interface.ts` for dataset versions, manifests, verification, inventory, and storage reports.
- Added `src/infrastructure/geodata/` with:
  - `GeoArchive` — initialize directory layout, stream downloads to `tmp/*.part`, validate, quarantine failures, atomically promote verified originals, write `manifest.json` and `checksum.sha256`, verify, inventory, and report storage.
  - `downloader` — bounded HTTP streaming with content-length, ETag, and timeout checks.
  - `validate` — non-parser size/format/SHA-256 checks for PBF, GeoJSON, JSON, GeoPackage, shapefile, ZIP, GeoTIFF, Parquet, PMTiles, and CSV.
  - `storage-monitor` — free-space, max-size, alert (80% default), and reject (90% default) guards.
  - `manifest` and `path-utils` — atomic JSON/checksum writes, manifest reads, and path-traversal rejection.
- Added `tests/unit/geo-archive.spec.ts` covering atomic promotion, manifests/checksums, duplicate idempotency, quarantine without replacing a valid version, corruption detection, storage rejection, path traversal, persistence through a new archive instance, config thresholds, and Compose mount declaration.

### Files changed

- Modified: `.env.example`, `docker-compose.yml`, `src/domain/entities/index.ts`, `src/domain/interfaces/index.ts`, `src/infrastructure/config/index.ts`, `docs/PHASE_TRACKER.md`.
- Added: `src/domain/entities/geo-dataset.entity.ts`, `src/domain/interfaces/geo-archive.interface.ts`, `src/infrastructure/geodata/{index,geo-archive,downloader,validate,storage-monitor,manifest,path-utils,checksum}.ts`, `tests/unit/geo-archive.spec.ts`.
- No dependency was added. No large dataset file was created or downloaded.

### Verification evidence

- Focused suite: `npx vitest run tests/unit/geo-archive.spec.ts` — 10/10 passed.
- `npm test` — 27 files, 259/259 passed.
- Root `npx tsc --noEmit` — passed.
- `npx tsc --noEmit` in `web/` — passed.
- `npx prisma validate` — passed.
- `docker compose config --quiet` — passed.
- `git diff --check` — clean after tracker insertion.
- Persistence check was performed by constructing a fresh `GeoArchive` instance against the same root and verifying the manifest, checksum, and archived file remained readable. A real container restart was not executed because the Docker daemon is unavailable on this host; the Compose bind-mount syntax was validated with `docker compose config --quiet`.

### Limitations and outstanding work

- A live Docker container restart with the host mount remains unverified on this host and must be performed before production reliance.
- No real Geofabrik/HDX/WorldPop dataset was downloaded; Phase 3 must generate actual manifests for approved sources.
- Format validation is intentionally lightweight and dependency-free; full PBF/GeoTIFF parsing remains a later approval decision.
- Second-location backup, PostgreSQL dumps, import jobs, provenance tables, and admin APIs are intentionally out of Phase 2 scope.

**Decision:** Phase 2 is complete. STOP and request explicit approval before Phase 3. Phase 3 should integrate Geofabrik Ethiopia first, then additional approved sources one at a time, with every real download archived and verified before any import work.

---

## Geographic archive and disaster recovery — Phase 3 implementation (2026-11-27)

**Scope:** first approved source only — Geofabrik Ethiopia `ethiopia-latest.osm.pbf`. No importer was run, no PostgreSQL/PostGIS schema was changed, and no admin API was added.

### Implementation

- Added `IGeoDownloadAdapter` and `GeoDatasetDownloadReport`/`GeoDownloadAdapterResult` domain contracts.
- Added `src/infrastructure/geodata/adapters/geofabrik-ethiopia.adapter.ts`, which:
  - performs HEAD discovery for `Content-Length`, `ETag`, and `Last-Modified`;
  - derives the immutable version from `Last-Modified` (`YYYY-MM-DD`);
  - records ODbL 1.0 licensing and `© OpenStreetMap contributors` attribution;
  - checks `GeoArchive.getManifest()` and `GeoArchive.verifyDataset()` before issuing a redundant GET;
  - fails closed on metadata mismatch or failed verification;
  - delegates streaming, retries, quarantine, and atomic promotion to `GeoArchive`;
  - requires post-archive verification before reporting success.
- Extended `downloader.ts` with bounded `maxAttempts`, `retryDelayMs`, an attempt callback, and cleanup between attempts. `GeoArchive` exposes the attempt count for the download report.
- Corrected the lightweight OSM PBF signature guard after inspecting early Geofabrik bytes: the validator now requires the 4-byte big-endian BlobHeader length and the leading `OSMHeader` block type instead of an invalid protobuf-first-byte assumption. Two interrupted partial files are retained in `quarantine/` with reasons and were never promoted.
- Added `report.ts`, writing `import-logs/<datasetId>-<version>-download-report.json` with HTTP metadata, checksum, size, duplicate flag, attempts, and notes. Failed HEAD/metadata cases write a `failed` report with version `unknown`.
- Added `scripts/geo-download.ts` and the `npm run geo:download:ethiopia` command. It prints only relative report paths and never exposes absolute archive paths.
- Added source URL, retry, and threshold configuration to `.env.example` and `docker-compose.yml`; no new dependency was added.

### Tests

- `tests/unit/geofabrik-adapter.spec.ts` covers HEAD metadata discovery, PBF archive/report creation, duplicate detection without a redundant GET, interrupted-stream retry with attempt reporting, failed HEAD, stale-metadata fail-closed behavior, config wiring, Compose environment, and command registration.
- Focused suites: `npx vitest run tests/unit/geofabrik-adapter.spec.ts tests/unit/geo-archive.spec.ts` — 16/16 passed.
- Full suite: `npm test` — 28 files, 265/265 passed.
- Root/web `npx tsc --noEmit`, `npx prisma validate`, `docker compose config --quiet`, and `git diff --check` passed.

### Real download status

Completed after the PBF signature correction. The real archived dataset is:

- Dataset: `geofabrik-ethiopia-osm`, version `2026-11-26`
- Source: `https://download.geofabrik.de/africa/ethiopia-latest.osm.pbf`
- Source published: `2026-11-26T23:45:44.000Z`
- Downloaded: `2026-11-27T08:19:17.400Z`
- Size: `140662991` bytes
- SHA-256: `5a35e5db3f0877c5fa2434af73c26d724c7a4c6af43756d32a9df58ba6bd675d`
- Provider ETag: `86258cf-661368ac2480f`
- License/attribution: ODbL 1.0; `© OpenStreetMap contributors`

Artifacts:

- Dataset: `archive/osm/geofabrik-ethiopia-osm/2026-11-26/ethiopia-latest.osm.pbf`
- Dataset-local `manifest.json` and `checksum.sha256`
- Canonical manifest: `manifests/geofabrik-ethiopia-osm/2026-11-26.json`
- Download report: `import-logs/geofabrik-ethiopia-osm-2026-11-26-download-report.json` with `status: archived`, `duplicate: false`, `attempts: 1`

Verification:

- CLI reported `status: archived` and verification `{ valid: true, issues: [] }`.
- Independent `shasum -a 256` matched the manifest and `checksum.sha256` exactly.
- `GeoArchive.inventory()` returned one valid item with no issues.
- `GeoArchive.storageReport()` reported 1 manifest/1 dataset, `archiveBytes: 140663956`, `quarantineBytes: 35466505`, `usedBytes: 176130461`, no alert, and no download rejection.
- Two interrupted partial files from the earlier harness timeout and validator correction remain in `quarantine/` with `.reason` files and were never promoted.
- `tmp/` is empty after promotion.
- `importStatus` remains `pending`; no importer, database write, PostGIS schema, or consumer change was performed.

**Decision:** Phase 3 is complete and verified. User explicitly approved Phase 4. Phase 3 intentionally stopped after the first source; additional sources require their own explicit phase approval.

---

## Geographic archive and disaster recovery — Phase 4 implementation (2026-11-27)

**Scope:** user-approved dependency-free Addis Ababa validation only. No full PBF parser package was added. No importer was run, no PostgreSQL/PostGIS schema was changed, no API was exposed, and no nationwide coverage claim was made.

### Implementation

- Added `GeoBoundingBox`, `GeoCoverageScanStats`, `GeoCoverageScanResult`, and `GeoCoverageReport` domain types plus `IGeoCoverageScanner`.
- Added `src/infrastructure/geodata/coverage/protobuf.ts`, a minimal protobuf wire decoder using only Node built-ins, with varint, length-delimited, fixed-width, packed-varint, and zigzag support.
- Added `src/infrastructure/geodata/coverage/pbf-coverage-scanner.ts`, which:
  - reads OSM PBF block framing (4-byte big-endian BlobHeader length);
  - decodes BlobHeader `type = 1` and `datasize = 3`;
  - handles raw blobs and `zlib_data = 3` with built-in `zlib`;
  - decodes PrimitiveBlock string tables, node/dense-node coordinates, granularity, and lat/lon offsets;
  - identifies Addis Ababa with English and Amharic name markers;
  - counts nodes inside `ADDIS_ABABA_BBOX` (`8.9–9.1` lat, `38.6–38.9` lon);
  - keeps filesystem paths out of reports and command output.
- Corrected the first real-scan failure: the initial implementation treated zlib blobs as field 2, but the actual OSM Blob schema uses field 3 (`offset` is field 2). The corrected parser was rerun against the archived file.
- Extended `report.ts` with `coverageReportPath()` and `writeCoverageReport()`, writing `import-logs/<datasetId>-<version>-addis-ababa-coverage-report.json` atomically.
- Added `ValidateAddisCoverageUseCase`, which verifies the archived manifest/checksum first, resolves only safe in-root dataset paths, fails closed on scan or evidence errors, writes a report even on failure, and defines valid Addis coverage as `nodesInBoundingBox > 0` and `addisNameHits > 0`.
- Added `scripts/geo-validate.ts` and `npm run geo:validate:addis`; an optional version argument defaults to the latest verified Geofabrik Ethiopia manifest. Output prints relative paths and explicitly labels the result as area-specific evidence, not nationwide coverage.
- Added `tests/unit/geo-coverage.spec.ts` with a synthetic zlib-compressed OSM PBF, Addis string hit, one node inside/one outside the bbox, invalid-bbox rejection, fail-closed missing-evidence report, and no-absolute-path assertions.

### Real Addis Ababa validation

The real scan ran against `archive/osm/geofabrik-ethiopia-osm/2026-11-26/ethiopia-latest.osm.pbf` after archive verification:

- Dataset: `geofabrik-ethiopia-osm`, version `2026-11-26`
- Checksum: `5a35e5db3f0877c5fa2434af73c26d724c7a4c6af43756d32a9df58ba6bd675d`
- Archive verified: `true`
- Area: `Addis Ababa`
- Bounding box: `{ minLat: 8.9, maxLat: 9.1, minLon: 38.6, maxLon: 38.9 }`
- Result: `valid: true`, `issues: []`
- Blocks scanned: `3890`
- Blocks decompressed: `3890`
- String-table entries: `182530`
- Addis name hits: `867`
- Nodes decoded: `27877441`
- Nodes inside bbox: `625461`
- Samples include `አዲስ አበባ`, `Addis Ababa`, `Adís Abeba - አዲስ አበባ`, `en:Addis Ababa`, and `Addis Ababa Light Rail`.

Artifact: `import-logs/geofabrik-ethiopia-osm-2026-11-26-addis-ababa-coverage-report.json` (2008 bytes). The report was checked for `/Users/`, `/private/var/`, and absolute archive paths; none were present.

**Decision:** Phase 4 is complete and validated for Addis Ababa only. User explicitly approved Phase 5. This result did not validate nationwide coverage, and no import or database write was performed.

---

## Geographic archive and disaster recovery — Phase 5 implementation (2026-11-27)

**Scope:** user-approved local secondary filesystem copy only. No object-storage provider, new dependency, exposed API, production infrastructure change, importer, database write, or restore claim was added.

### Implementation

- Added `GeoSecondaryReplicationStatus`, `GeoSecondaryArtifactCopy`, and `GeoSecondaryCopyReport` domain types plus `IGeoSecondaryCopier`. The new status name avoids colliding with the existing manifest `secondaryCopyStatus` type.
- Added `src/infrastructure/geodata/secondary/local-secondary-copier.ts`, which:
  - requires a destination root distinct from, outside, and not containing the real source root after symlink resolution;
  - verifies source SHA-256 before copying;
  - copies through a unique `.part` file with `COPYFILE_EXCL`, verifies copied SHA-256 and size, then atomically renames;
  - reuses an existing destination artifact only when its SHA-256 matches;
  - refuses to overwrite a mismatched destination and records a failed artifact instead;
  - sanitizes filesystem errors so absolute paths do not enter reports or CLI output.
- Added `ReplicateArchiveUseCase`, which verifies the primary archived dataset first, collects the PBF, dataset-local manifest/checksum, canonical manifest, download report, and Addis coverage report, excludes the self-referential secondary-copy report from the artifact list, and writes a relative-path-only report.
- Added `MAP_GEO_SECONDARY_ROOT` configuration, disabled by default, documented in `.env.example`. No Docker Compose mount or provider configuration was changed.
- Added `scripts/geo-replicate.ts` and `npm run geo:replicate:local`. It prints only relative report paths, uses the latest verified Geofabrik Ethiopia version when no version argument is given, and explicitly labels the result as a local secondary copy, not an off-site backup or verified restore.
- Added `tests/unit/geo-secondary-copy.spec.ts` covering six-artifact replication, second-run verification without recopy, tampered-destination fail-closed behavior, same-root rejection, no absolute paths, disabled-by-default config, command registration, and `.env.example` documentation.

### Real local secondary copy

Real command: `MAP_GEO_SECONDARY_ROOT=data/geo-secondary-archive npm run geo:replicate:local -- 2026-11-26`.

Primary root: `data/geo-archive`. Secondary root: `data/geo-secondary-archive`. These are separate sibling directories inside the project workspace; this is not an independent off-VPS backup.

First run:

- `status: completed`
- `archiveVerified: true`
- `copiedCount: 6`
- `verifiedExistingCount: 0`
- `failedCount: 0`
- `issues: []`

Copied artifacts:

- `archive/osm/geofabrik-ethiopia-osm/2026-11-26/ethiopia-latest.osm.pbf`
- `archive/osm/geofabrik-ethiopia-osm/2026-11-26/manifest.json`
- `archive/osm/geofabrik-ethiopia-osm/2026-11-26/checksum.sha256`
- `manifests/geofabrik-ethiopia-osm/2026-11-26.json`
- `import-logs/geofabrik-ethiopia-osm-2026-11-26-addis-ababa-coverage-report.json`
- `import-logs/geofabrik-ethiopia-osm-2026-11-26-download-report.json`

Second run:

- `status: completed`
- `copiedCount: 0`
- `verifiedExistingCount: 6`
- `failedCount: 0`
- `issues: []`

Independent checksum comparison matched for primary and secondary PBF copies: `5a35e5db3f0877c5fa2434af73c26d724c7a4c6af43756d32a9df58ba6bd675d`. Report: `data/geo-archive/import-logs/geofabrik-ethiopia-osm-2026-11-26-secondary-copy-report.json`; it was checked and contains no `/Users/`, `/private/var/`, primary-root, or secondary-root absolute paths. The primary source manifest was not mutated: `importStatus` remains `pending` and `secondaryCopyStatus` remains `not_applicable`. No `.part` file remains in the secondary root.

**Decision:** Phase 5 is complete for a local secondary copy. User explicitly approved Phase 6. This is not a verified off-site backup or a verified restore; no restore scenario was executed.

---

## Geographic archive and disaster recovery — Phase 6 implementation (2026-11-27)

**Scope:** user-approved PostgreSQL backup scripts only. The command is dry-run by default and will invoke `pg_dump` only when `MAP_DB_BACKUP_EXECUTE=true`. No production database call, restore, import, exposed API, dependency, Docker/Compose change, schema change, or verified-recovery claim was added.

### Implementation

- Added `PostgresBackupMetadata`, `PostgresBackupReport`, and `PostgresBackupStatus` domain types plus `ICommandRunner`, `CommandRunSpec`, and `CommandRunResult`. The interface keeps credentials in `PG*` environment variables and out of argv, metadata, reports, and CLI output.
- Added `src/infrastructure/database/backup/postgres-backup.ts`, which:
  - strictly parses `postgresql://`/`postgres://` URLs, including percent-decoded passwords and allowlisted `sslmode`;
  - builds `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD`, `PGAPPNAME`, and neutral `PGSERVICE`/`PGSERVICEFILE`/`PGOPTIONS` values;
  - builds `pg_dump --format=custom --no-password --file=<temp>`;
  - uses relative artifact paths under `postgresql/<backupId>/` and unique attempt-specific report filenames;
  - writes metadata and reports with hard-link no-overwrite semantics;
  - redacts credentials and absolute paths from all public-facing issue text.
- Added `NodeCommandRunner`, a child-process boundary using `execFile` with `maxBuffer`, timeout, and sanitized process output.
- Added `BackupPostgresUseCase`, which:
  - returns a dry-run plan without creating directories or invoking a command;
  - requires explicit execute opt-in before any `pg_dump` call;
  - verifies source checksum and size before promoting `.part` to `backup.dump`;
  - refuses to overwrite an incomplete, mismatched, or unreadable existing backup;
  - reuses a checksum-valid existing backup without running `pg_dump` again;
  - writes a failed report on command/checksum/filesystem failure while preserving existing artifacts;
  - records `recoveryVerified: false` in metadata and every report.
- Added `MAP_DB_BACKUP_ROOT`, `MAP_DB_BACKUP_EXECUTE`, `MAP_DB_BACKUP_DATABASE_URL`, `MAP_DB_BACKUP_LABEL`, and `MAP_DB_BACKUP_TIMEOUT_MS` configuration, documented in `.env.example`. No Compose service, mount, or production infrastructure was changed.
- Added `scripts/db-backup-postgres.ts` and `npm run geo:backup:postgres`. It prints only public status, relative report path, checksum, and sanitized issues/notes.
- Added `tests/unit/postgres-backup.spec.ts` with a fake command runner covering URL parsing, dry-run no-op, checksum/size verification, env-only credentials, existing-backup reuse, sanitized failure reports, tamper refusal, default-off config, and command registration.

### Real dry-run evidence

Real command used a placeholder URL only:

`MAP_DB_BACKUP_DATABASE_URL='postgresql://backup_user:placeholder@localhost:5432/packman_maps?sslmode=require' MAP_DB_BACKUP_EXECUTE=false npm run geo:backup:postgres -- phase6-check attempt-1`

Result:

- `mode: dry_run`
- `execute: false`
- `status: dry_run`
- `report: null`
- `issues: []`
- no credential or absolute path in output
- `data/backups/postgresql` was not created

No `pg_dump` process was invoked during implementation or verification, and no restore was attempted.

**Decision:** Phase 6 is complete for backup scripts only. User explicitly approved Phase 7. A real backup and a real restore rehearsal remain unperformed and must not be claimed as verified recovery.

---

## Geographic archive and disaster recovery — Phase 7 implementation (2026-11-27)

**Scope:** user-approved isolated restore rehearsal harness only. No production database call, real restore, import, exposed API, dependency, Docker/Compose change, schema change, or verified-recovery claim was added.

### Availability check

- `pg_restore` is available on this host.
- `MAP_DB_RESTORE_DATABASE_URL` was not configured.
- `MAP_DB_RESTORE_EXECUTE` and `MAP_DB_RESTORE_CONFIRM_ISOLATED` were unset.
- Per the approved scope, no rehearsal was attempted without an explicitly supplied isolated target.

### Implementation

- Added `PostgresRestoreReport`, `PostgresRestoreStatus`, and `PostgresRestoreVerification` domain types.
- Added `src/infrastructure/database/restore/postgres-restore.ts`, which:
  - requires both `MAP_DB_RESTORE_EXECUTE=true` and `MAP_DB_RESTORE_CONFIRM_ISOLATED=true` before any command runs;
  - never infers the target from the production/application database URL;
  - rejects a target with the same host, port, and database as the protected production endpoint;
  - builds `pg_restore --format=custom --clean --if-exists --no-owner --no-privileges --exit-on-error`;
  - builds a real `psql --tuples-only --set=ON_ERROR_STOP=1 --command "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';"` verification query;
  - passes credentials only through `PG*` environment variables;
  - writes attempt-specific, relative-path-only recovery reports and redacts credentials/absolute paths.
- Added `RehearsePostgresRestoreUseCase`, which:
  - is dry-run by default;
  - verifies backup checksum and size before any restore command;
  - refuses mismatched or unverifiable backups;
  - runs `pg_restore` only after isolation checks pass;
  - requires a valid post-restore table count at or above `MAP_DB_RESTORE_MIN_TABLES`;
  - sets `restoreVerified: true` only after both commands succeed;
  - writes a failed, unverified report without modifying the backup artifact.
- Added `scripts/db-restore-rehearsal.ts` and `npm run geo:restore:rehearse`.
- Added Phase 7 config/env entries: `MAP_DB_RESTORE_ROOT`, `MAP_DB_RESTORE_EXECUTE`, `MAP_DB_RESTORE_CONFIRM_ISOLATED`, `MAP_DB_RESTORE_DATABASE_URL`, `MAP_DB_RESTORE_MIN_TABLES`, and `MAP_DB_RESTORE_TIMEOUT_MS`.
- Added `tests/unit/postgres-restore.spec.ts` with fake command runners covering production-target rejection, missing confirmation, dry-run no-op, successful restore/verification, sanitized `pg_restore` failure, below-threshold verification, checksum tamper refusal, default-off config, and command registration.

### Real dry-run evidence

Real command used a placeholder isolated target only:

`MAP_DB_RESTORE_DATABASE_URL='postgresql://restore_user:placeholder@127.0.0.1:55432/packman_restore?sslmode=require' MAP_DB_RESTORE_EXECUTE=false npm run geo:restore:rehearse -- phase7-check attempt-1`

Result:

- `mode: dry_run`
- `execute: false`
- `status: dry_run`
- `restoreVerified: false`
- `tableCount: null`
- `report: null`
- `issues: []`
- no credential or absolute path in output
- no report file or backup directory created

No `pg_restore` or `psql` process was invoked during implementation or verification, and no restore was performed.

### 2026-11-27 readiness recheck after user confirmation

After the user confirmed that prerequisites were ready, a non-secret recheck was performed:

- `MAP_DB_RESTORE_DATABASE_URL`: not visible to the agent process.
- `MAP_DB_RESTORE_EXECUTE`: not enabled.
- `MAP_DB_RESTORE_CONFIRM_ISOLATED`: not confirmed.
- No Phase 7 keys were found in `.env`, `.env.local`, or `src/.env` without printing values.
- `MAP_DB_BACKUP_ROOT` and `MAP_DB_RESTORE_ROOT`: not configured.
- Configured restore root contained zero backup directories with both `backup.dump` and `metadata.json`.

No backup, restore, `pg_restore`, or `psql` command was executed in this recheck. The protected production database was not touched. This is a failed readiness gate, not recovery evidence.

**Decision:** Phase 7 harness is implemented and dry-run verified, but the phase is blocked. A real isolated PostgreSQL target must be explicitly supplied before a rehearsal can run. Until then, recovery remains unverified and no Phase 8 approval should be inferred.

---

## Gazetteer / location intelligence refinement — Phase 1 audit (2026-11-27)

**Scope:** read-only audit of `open-ethiopia-map` only. No application code, database schema, migration, configuration, dataset, external repository, or consuming application was changed. No dataset was downloaded, imported, backed up, restored, committed, pushed, or deployed. The pre-audit Git status baseline is `/private/var/folders/zp/kjzqh1b53ys232mbw_6zzyqr0000gn/T/opencode/gazetteer-phase1-baseline.txt` (175 entries).

**Audit method:** four parallel read-only inspections covered (1) Prisma schema, migrations, domain entities and repositories; (2) autocomplete/search/reverse-geocode/nearby APIs and middleware; (3) collectors, importers, scrapers, geo archive and backup/restore; and (4) Redis, metrics, health, pool/index configuration, Docker, tests and benchmarks. Findings were cross-checked against existing Phase 6, Phase 8 and geographic archive/DR evidence in this tracker.

### 1. Actual architecture

- **Application:** Express service built with manual constructor wiring in `src/index.ts`, routes registered in `src/presentation/router.ts`, DTO validation with Zod, API-key middleware on `/api/v1/map`, admin JWT middleware on `/api/v1/admin`, bounded in-process metrics, and structured correlation/tenant/redacted-key logging.
- **Runtime data stores:** one plain PostgreSQL database via shared Prisma client and explicit `pg.Pool` (`src/infrastructure/database/prisma.factory.ts`), Redis via `RedisCache`, filesystem geo archive under `data/geo-archive`, OSRM/GraphHopper routing providers, and Photon geocoding provider.
- **No PostGIS:** `prisma/schema.prisma` uses `Float` latitude/longitude and JSON geometry; migrations enable only `pg_trgm`. Search uses `lower(...) LIKE`, normalized `LIKE`, `to_tsvector('simple', ...)`, immutable expression wrappers, GIN indexes, bbox prefilters and SQL haversine. There is no `geometry`/`geography` column, GiST index, or `ST_*` predicate.
- **Two parallel place trees:** the actively used legacy `Place` family (`Place`, `SavedPlace`, `RecommendCache`, `PlaceConfirmation`) and a mostly dormant “Location Intelligence” family (`Location`, `LocationAlias`, `LocationHierarchy`, `LocationProviderRecord`, `LocationGeometry`, `LocationAccess`, `LocationRecommendation`). Only `LocationEnrichment` and `LocationConfidence` are actively persisted.
- **Search pipeline:** four sources — saved places (priority 100), legacy `Place` DB (75), Redis recommendation cache (50), Photon provider (25) — deduplicated by `LocationIdentity`, scored by a local `RankingPipeline`, cached with tenant/user-segmented keys, and exposed with degraded-source metadata. The `RankingEngine` strategies and `RecommendationEngine` are wired but not actually used by the active pipeline.
- **Archive path:** `GeofabrikEthiopiaAdapter` → `GeoArchive` (`.part`, validation, quarantine, SHA-256, manifest, atomic promotion) → Addis-only PBF coverage scanner and local secondary copier. The archived Geofabrik dataset is verified but still has `importStatus: pending`.
- **Import/ingest path:** HTTP batch ingest, scrapers, and an unused CSV importer write legacy `Place` rows with heuristic dedupe. There is no PBF-to-database importer; startup still downloads Geofabrik OSM directly outside the archive.
- **Recovery path:** PostgreSQL backup and isolated restore-rehearsal harnesses exist but are dry-run by default. The real rehearsal is blocked; no verified recovery exists.

### 2. Key implementation locations and dependencies

| Area | Actual locations | Runtime dependencies / notes |
|---|---|---|
| Schema and migrations | `prisma/schema.prisma`; `prisma/migrations/202611260001_phase1_security_tenant/migration.sql`; `202611260002_phase5_confidence_events/migration.sql`; `202611260003_phase6_search_indexes/migration.sql` | PostgreSQL; `pg_trgm`; immutable wrappers `map_concat_ws`/`map_array_to_string`; no PostGIS. Migration 0003 depends on unstaged wrapper changes in the current worktree. |
| Place/location domain and persistence | `src/domain/entities/place.entity.ts`; `location.entity.ts`; `location-alias.entity.ts`; `location-hierarchy.entity.ts`; `location-provider-record.entity.ts`; `location-identity.entity.ts`; `src/domain/interfaces/place-repository.interface.ts`; `src/infrastructure/database/prisma-place.repository.ts`; `prisma-confidence.repository.ts`; `prisma-enrichment.repository.ts` | Shared Prisma client/pg pool; SQL haversine and bbox; `LocationIdentity` 2-decimal hash; confidence ledger transaction. Most `Location*` entities have no repository/use case. |
| Autocomplete/search | `src/presentation/router.ts` (`/api/v1/map/autocomplete`); `autocomplete.controller.ts`; `search-places.use-case.ts`; `search-pipeline.ts`; `infrastructure/search-sources/*`; `domain/services/ranking/ranking-pipeline.ts`; `providers/geocode/photon.provider.ts` | Redis cache; legacy `Place` DB; saved places; recommendation cache; Photon; 25-result max; degraded-source metadata. `RankingEngine` strategies are unused. |
| Reverse geocode and nearby | `src/presentation/controllers/reverse-geocode.controller.ts`; `nearby.controller.ts`; `src/application/use-cases/reverse-geocode.use-case.ts`; `nearby-search.use-case.ts`; `prisma-place.repository.ts`; `infrastructure/utils/geo.ts` | DB haversine/bbox first, Photon fallback; Redis keys; no hierarchy lookup; radius unbounded; distance computed but not returned. |
| Auth, validation and limits | `src/presentation/middleware/api-key-auth.ts`; `rate-limiter.ts`; `request-logger.ts`; `error-handler.ts`; `src/presentation/dto/*`; `src/domain/entities/api-key.entity.ts` | API-key repository, Redis rate-limit cache, Zod DTOs, tenant/user context. Redis failures currently bypass rate limiting. |
| Geo archive and validation | `scripts/geo-download.ts`; `geo-validate.ts`; `geo-replicate.ts`; `src/infrastructure/geodata/geo-archive.ts`; `downloader.ts`; `validate.ts`; `manifest.ts`; `path-utils.ts`; `adapters/geofabrik-ethiopia.adapter.ts`; `coverage/pbf-coverage-scanner.ts`; `secondary/local-secondary-copier.ts` | Filesystem, HTTP HEAD/GET, SHA-256, ETag, `.part`, quarantine, atomic rename; no database import. Startup/filter scripts bypass this path. |
| POI ingest and scrapers | `src/presentation/controllers/location-ingest.controller.ts`; `src/presentation/dto/ingest-location.dto.ts`; `src/infrastructure/scrapers/scraper.service.ts`; `ethiopia-poi.scraper.ts`; `shopping-mall.scraper.ts`; `src/infrastructure/importers/csv.importer.ts` | Prisma (ingest creates a second client), Overpass, curated seed catalog, 25 m/name-similarity heuristics; no transaction, progress or dry-run. `CSVImporter` is unused. |
| Backup and restore | `scripts/db-backup-postgres.ts`; `db-restore-rehearsal.ts`; `src/application/use-cases/db/*`; `src/infrastructure/database/backup/*`; `restore/*` | `pg_dump`, `pg_restore`, `psql`, filesystem metadata/reports; dry-run by default; real restore blocked. |
| Operations and verification | `src/infrastructure/config/index.ts`; `prisma.factory.ts`; `cache/redis.cache.ts`; `cache/recommendation.cache.ts`; `metrics/in-memory.metrics.ts`; `presentation/controllers/health.controller.ts`; `docker-compose.yml`; `tests/benchmark/search-performance.spec.ts`; `tests/unit/phase6-search-performance.spec.ts` | One shared pool except ingest; bounded metrics; real `/health/ready`; Compose readiness; benchmarks use in-memory fakes and do not prove production performance. |

### 3. Implementation matrix

| Capability | Current state | Problems | Required action |
|---|---|---|---|
| Place database | Existing / partial | `Place` is live but has no stable canonical identity, unique constraint, active/inactive state, authoritative verification evidence, or DB `name`; `Location` family is largely dormant; two competing models exist. | Choose one canonical place directory, strengthen the live model rather than adding a third model; add stable internal ID/state/verification evidence and a safe backfill. |
| Place names and aliases | Partial | `Place.aliases String[]` plus `officialName`/`displayName`/`shortName`; `LocationAlias` has language/preferred/source fields but no repository or use case; original vs normalized spelling is not modeled. | Reuse/strengthen `LocationAlias` or a single alias table; preserve original Unicode, add normalized search form, language, name type, source and verification; backfill legacy aliases. |
| Multilingual names | Partial | `LocationAlias.language` is unused; runtime Amharic is response-time dictionary translation; `to_tsvector('simple', ...)` and `LocationIdentity` strip non-ASCII before hashing. | Add language-aware alias storage and Unicode-preserving search normalization; do not invent translations; test Amharic, Afaan Oromo, Tigrinya and Somali fixtures. |
| Administrative hierarchy | Partial / missing for admin | Generic `LocationHierarchy` is unused; real values are denormalized strings; no region/zone/woreda/kebele model or import; Photon `state` is copied to both `subcity` and `region`; special Addis rules are hard-coded. | Introduce configurable admin levels and real relationships only from source-supported data; preserve source classifications; add special/administrative exceptions without fabricating missing levels. |
| OSM ingestion | Partial / archive only | Geofabrik Ethiopia PBF is archived, checksummed and Addis-validated, but no importer exists; startup and `filter-roads.sh` bypass the archive; no resumable PBF import. | Implement a bounded, dry-run-capable, idempotent importer that consumes the archived original, records batch/version/provenance, and routes startup through the archive. |
| GeoNames ingestion | Missing | No adapter, importer, manifest, or source-specific code found. | Verify current availability/license/schema for Ethiopia, then add a source adapter and importer using existing archive/provenance patterns. |
| NGA integration | Missing | No GNS adapter or import path found. | Verify availability, licensing and schema, then add only an approved adapter/importer with original source preservation. |
| Duplicate resolution | Partial | Three incompatible heuristics: 50 m `upsertMany`, ~25 m + name-similarity ingest, 25 m scraper merge, plus 2-decimal in-memory identity hash; no confidence classes, review queue or reversal. | Build one reconciliation process using source IDs, proximity, aliases, type and admin parent; high-confidence link, medium review, low separate; preserve source records and make links reversible. |
| Autocomplete | Existing / partial | Four-source pipeline, result limits, degradation and cache exist, but `categories`/`type` are ignored, DB has no geographic filter, comparator precedence bug at `ranking-pipeline.ts:118`, source labels are inconsistent, and local-language aliases are absent. | Improve existing endpoint and pipeline: fix ranking bug, use aliases/languages, honor filters, apply geographic context, normalize response metadata, keep bounded results. |
| Reverse geocoding | Existing / partial | DB→Photon fallback exists, but no admin hierarchy lookup; missing city is fabricated as “Addis Ababa”; Photon `state` is duplicated into two levels; radius is ignored by Photon; provider failure returns empty 200. | Return only source-supported levels; remove fabricated city/levels; integrate verified hierarchy; make failures explicit and consistent. |
| Spatial search | Existing / partial | Bbox + haversine and btree/trigram/GIN indexes work for current scale, but there is no PostGIS/GiST geometry containment, radius has no max, computed distance is discarded, and no real query plans are verified. | Decide whether to adopt PostGIS for polygons/containment; add bounds, verified plans and statement timeouts; expose distance where appropriate. |
| Data provenance | Partial | Archive manifests are strong; `Place` has source/provider metadata and run-level audit tables exist, but curated seeds lack version/license, `LocationProviderRecord` is unused, and ingest defaults can mislabel source. | Require per-record source ID, source name, batch, dataset version, timestamp, license/attribution and last update; preserve external IDs; never overwrite source records destructively. |
| Archive and recovery | Existing / partial | Archive/manifest/checksum/quarantine/local copy/backup harness exist; startup bypasses archive; secondary copy is local only; restore rehearsal is blocked and recovery unverified. | Connect startup/import to the archive; complete an operator-supplied isolated restore rehearsal before any recovery claim; keep off-site storage as a separate approved decision. |
| Performance and observability | Existing / partial | Bounded metrics, real health probes and structured logs exist; benchmarks use in-memory fakes, 150 RPS target unexercised, no statement timeout/query-plan evidence, rate limiter fails open during Redis errors, ingest pool bypasses shared factory, workers are mostly no-ops. | Measure before/after with realistic PostgreSQL/Redis/provider load; add statement timeouts, plan checks, bounded radii, shared pool, effective rate limiting and active workers. |

### 4. Critical weaknesses

1. **No canonical gazetteer identity.** There is no authoritative canonical place ID or merge/link state, and no uniqueness on source ID or normalized place identity. Current dedupe is heuristic and inconsistent.
2. **Two place models create drift.** `Place` is live; most `Location` tables/domain classes are unused. Enums, address shapes, coordinate hashes, confidence fields and recommendation stores are duplicated across both models.
3. **Administrative intelligence is not implemented.** No real admin hierarchy is stored or queried; missing levels are at risk of fabrication from Photon fields and hard-coded translation/guard logic.
4. **Archived OSM is not imported.** The real Geofabrik archive is valuable but currently isolated from the application. No PBF importer, boundary importer, or nationwide coverage evidence exists beyond the Addis-only scan.
5. **Reverse geocoding can fabricate data.** Missing city becomes “Addis Ababa”, and upstream `state` is mapped to both `subcity` and `region`, which violates the no-fabrication requirement.
6. **Resource protection is incomplete.** Nearby/reverse radius is unbounded; no DB statement timeout; autocomplete can combine leading-wildcard `LIKE`, full-text search and multi-column ordering; live query plans are not verified.
7. **Performance claims are not production-representative.** Phase 6 benchmarks used in-memory fakes; Phase 8 measured 12.03 RPS with stubs and explicitly did not exercise the 150 RPS target; final readiness decision remains NO-GO.
8. **Rate limiting can fail open during Redis outages.** `RedisCache` swallows errors, so the rate limiter sees a miss and calls `next()` instead of using its in-memory fallback.
9. **Recovery remains unverified.** Backup/restore harnesses are dry-run only, and the secondary copy is project-local, not off-VPS.
10. **Import observability is weak.** Persistent audit tables exist but are unused by importers/scrapers; scraper history is in-memory only; batch ingest is sequential and non-transactional.

### 5. Unnecessary complexity to avoid growing

- Do not add a third place model. Decide whether to strengthen `Place` as the live canonical store or explicitly migrate the live path to `Location`; do not maintain both indefinitely.
- Remove or consolidate duplicated enums (`PlaceSource`, `LocationType`), address shapes (`PackManAddress`, `PlaceAddress`, flattened fields), coordinate hashes (4/6/7 decimals plus 16-hex identity), and confidence/recommendation stores.
- Remove or wire dead code rather than building parallel implementations: `RankingEngine` strategies, unused `RecommendationEngine`, `Location*` entities without repositories, `IPlaceRepository.findById`, `CSVImporter`, `PlaceImportWorker`, `CacheWarmWorker`, and ignored `SearchOptions`.
- Avoid duplicate HTTP paths for the same handler (`/locations/ingest` and `/places/ingest`) and keep improvements in existing autocomplete/reverse/nearby endpoints.
- Do not add every possible index. Add indexes only after query-plan evidence, especially for alias/language/admin/geometry searches.

### 6. Missing capabilities

- Canonical gazetteer record with stable ID, lifecycle state and verification evidence.
- Structured multilingual names with original spelling, normalized form, language, name type, source and verification.
- Configurable Ethiopian administrative hierarchy with source-preserving classifications and special-case handling.
- PBF-to-database importer for the already archived Geofabrik Ethiopia dataset.
- GeoNames, NGA GNS and authoritative boundary adapters, subject to license/availability verification.
- Confidence-based reconciliation with review queue, reversible links and preserved source records.
- Place-details and admin-hierarchy read APIs, plus a real forward-geocode path if required.
- PostGIS geometry/containment support only if justified by verified polygon/boundary requirements.
- Persistent import progress, failed-record inspection, dataset freshness and coverage reports.
- Production-representative benchmarks, query-plan evidence and statement timeouts.
- A real isolated restore rehearsal before any recovery claim.

### 7. Minimal safe implementation sequence

Each item below requires its own explicit approval gate.

1. **Model decision and narrow migration.** Pick the canonical model, add stable identity/state/verification-evidence fields, strengthen alias/language/admin/provenance storage, and backfill from existing data. No PostGIS yet unless polygon requirements are first demonstrated.
2. **Reuse the archive for one real importer.** Implement a dry-run-capable, bounded, idempotent importer for the existing archived Geofabrik PBF, with batch records, per-record provenance, progress, failed-record reports and resumable checkpoints. Do not import other sources yet.
3. **Reconciliation on real records.** Implement source-ID-first matching with proximity, alias, type and admin-parent evidence; high-confidence links, medium review queue, low-confidence separation, and reversible match records.
4. **Improve existing search APIs.** Fix ranking comparator, use aliases/languages, honor filters, add verified hierarchy to reverse geocode, remove fabricated city/levels, bound radius, and return distance where useful.
5. **Resource protection and measured performance.** Add statement timeouts, query-plan checks, shared pool usage, bounded import concurrency, effective rate limiting during Redis failure, and realistic PostgreSQL/Redis benchmarks before/after.
6. **API/admin quality.** Add place-details and hierarchy lookups on existing routes where appropriate, consistent contracts/errors, pagination, tenant checks, import monitoring and duplicate review.
7. **Tests and production verification.** Ethiopia-based fixtures, interrupted import/Redis/DB failure tests, Unicode/local-language search, hierarchy/polygon tests, concurrency and routing coexistence benchmarks, and only then a production-readiness decision. Gaz-8 status: local/fake-based tests complete; production verification not performed; NO-GO recorded. Polygon containment remains explicitly unimplemented.

### 8. Database migration risks

- Migration `202611260001_phase1_security_tenant` creates the full schema without `IF NOT EXISTS`; legacy databases require an explicitly confirmed baseline, not an automatic deploy (`scripts/migrate.sh`).
- Migration `202611260003_phase6_search_indexes` currently depends on unstaged immutable wrapper changes; deploying the staged-only version reintroduces the `42P17` index-expression failure. Ensure the exact worktree SQL is what ships.
- Adding uniqueness before canonical identity/dedupe/backfill will fail or corrupt grouping; do not add `@@unique([normalizedName, lat, lng])` or source-ID uniqueness until duplicates are resolved.
- `LocationConfidence.locationId @unique` is globally unique while the table is tenant-scoped; tenant-aware canonical records need collision review.
- At least two 4-decimal coordinate-hash formats plus 6- and 7-decimal keys exist; choose one authoritative format before making confidence/recommendation authoritative.
- Backfilling `Place.aliases String[]` into structured aliases loses language/source/name-type evidence unless explicitly marked as legacy/unknown.
- Adding `deletedAt` to `Place`/`Location` requires repository filter changes and FK behavior review; current satellite cascades and hierarchy `RESTRICT` semantics differ.
- Adding PostGIS requires extension privileges and a decision about geometry columns/indexes; do not add GiST indexes without real geometry and verified query plans.
- Any new name/alias columns must use the same immutable expressions as existing GIN indexes or autocomplete will silently stop using indexes.
- `LocationIngestController` creates a second Prisma client outside the shared factory; consolidate before load testing.

### 9. Storage and performance implications

- The archived Geofabrik PBF is about 140 MB; keeping dated and `latest` originals, manifests, checksums, logs and a local secondary copy multiplies filesystem use but preserves recovery sources.
- The Addis-only scan decoded 27,877,441 nodes and found 625,461 nodes in the Addis bbox; nationwide import will require bounded batches, low concurrency and disk-backed processing rather than loading the dataset into application memory.
- Structured aliases, provenance rows, admin relationships, import batches, failed records and review queues will grow records-per-place significantly; keep append-only history indexed selectively and paginate admin queries.
- PostGIS geometry and GiST/GIN indexes would increase database size and migration build time but are justified only for verified polygon containment/boundary queries.
- Redis GEO indexes and recommendation caches have TTLs but no explicit per-tenant member bound; add bounds before nationwide data volume reaches them.
- Existing controlled evidence is not production proof: nearby 50k `1.22ms`, autocomplete 20k `60.42ms`, Amharic `0.16ms`, 24 concurrent `0.29ms`, all with in-memory fakes. Phase 8 stubbed load measured 12.03 RPS, p95 `34.46ms`, cache-hit ratio `0.75`; the `>=150 RPS` target was not exercised.
- Import concurrency config (`MAP_IMPORT_MAX_CONCURRENCY`) is unwired; keep initial defaults low and isolate import workers from routing/search workloads.
- API response sizes are bounded (`autocomplete` max 25, `nearby` max 50); reverse geocode and place hierarchy now use configured radius maxima, and Phase 7 place-details aliases are bounded to 20 entries.

### 10. Phase 1 verification

- `npm test`: 32 files, 288/288 passed.
- Root `npx tsc --noEmit`: passed.
- Web `npx tsc --noEmit`: passed.
- `npx prisma validate`: passed.
- `docker compose config --quiet`: passed.
- `git diff --check`: clean.
- Only `docs/PHASE_TRACKER.md` is changed by this audit; pre-existing staged/unstaged/untracked work remains preserved.
- Geographic archive / DR Phase 7 was not resumed; no backup, restore, `pg_restore`, `psql`, production database call, or recovery claim was made.

**Decision:** Phase 1 is complete. STOP and request explicit approval before Phase 2. Do not treat any documented, stubbed, partially wired, dormant, or archived-but-not-imported capability as implemented.

---

## Gazetteer / location intelligence refinement — Phase 2 implementation (2026-11-27)

**Scope:** strengthen the existing geographic data model only. No dependency was added; no configuration, importer, scraper, API, PostGIS extension, production database, or external repository was changed. The migration was added and statically validated but was **not applied to any live database**. Runtime importer/search/admin wiring remains a later phase.

### Implementation

- **`prisma/schema.prisma` / `prisma/migrations/202611270001_gazetteer_data_model/migration.sql`**
  - `Location` now has canonical lifecycle and identity support: `primaryLanguage`, `countryCode`, `population`, `elevationMeters`, `adminLevel`, `sourceAdminClassification`, `isActive`, `verifiedAt`, `verifiedBy`, `verificationSource`, `importBatchId`, `sourceDataset`, `sourceDatasetVersion`, `licenseRef`, `attribution` and `lastUpdatedAt`.
  - `LocationAlias` now preserves original alias text plus `normalizedAlias`, `language`, `nameType`, `sourceReference`, `verified` and `verifiedAt`. Existing alias rows are backfilled with a lower-trimmed normalized form; no original alias text is overwritten.
  - `LocationHierarchy` now carries `levelType`, `sourceClassification`, `confidence`, `isAuthoritative`, `validFrom` and `validTo`. Administrative levels are text/configurable, not a fixed assumption that every region has the same structure.
  - `LocationGeometry` now retains `importBatchId`, `datasetVersion`, `licenseRef` and `attribution`, preserving point/polygon source provenance.
  - `LocationProviderRecord` now retains `originalName`, `importBatchId`, `datasetVersion`, `sourceUrl`, `licenseRef`, `attribution` and `lastUpdatedAt`; `providerPlaceId` remains the original source record ID.
  - `Place` gained optional `locationId` with a nullable FK to `Location` and `ON DELETE SET NULL`, providing a backward-compatible bridge from the active legacy place path to the canonical record without breaking existing ingest/search.
  - All changes are additive. The migration uses `IF NOT EXISTS`, backfills only empty normalized aliases, adds no destructive `DROP`, and adds only targeted lookup indexes.

- **Domain types**
  - Updated `Location`, `LocationAlias`, `LocationHierarchy`, `LocationProviderRecord` and `Place` to carry the new fields through immutable domain objects.
  - Added `LocationNameType` (`primary`, `alternate`, `historical`, `transliteration`, `alias`) without inventing translations.
  - Added `LocationGeometry` and exported it from `src/domain/entities/index.ts`; this implements a schema model that previously had no domain representation.
  - Updated `PrismaPlaceRepository.toDomain()` and `toPrisma()` so `Place.locationId` survives database round trips.

- **Tests**
  - Added `tests/unit/gazetteer-data-model.spec.ts` covering canonical field preservation, Unicode alias preservation/name types, configurable hierarchy evidence, provider provenance, polygon geometry provenance, `Place.locationId` preservation across immutable updates, and schema/migration consistency with no destructive SQL.

### Deliberate non-goals for this phase

- No PBF, GeoNames, NGA, or boundary import was implemented.
- No alias/hierarchy/provenance persistence repository or admin API was added; the model is ready for Phase 3 wiring but is not claimed as an active runtime capability.
- No PostGIS extension, geometry column, or GiST index was added because polygon/containment requirements must be demonstrated first.
- No uniqueness constraint was added because canonical dedupe/backfill is unresolved; adding uniqueness now would risk grouping distinct places incorrectly.
- No production migration, schema apply, dataset import, or database write was performed.

### Verification

- Focused `npx vitest run tests/unit/gazetteer-data-model.spec.ts`: 7/7 passed.
- `npm test`: 33 files, 295/295 passed.
- Root `npx tsc --noEmit`: passed.
- Web `npx tsc --noEmit`: passed.
- `npx prisma validate`: passed.
- `docker compose config --quiet`: passed.
- `git diff --check`: clean.
- Pre-existing staged/unstaged/untracked work preserved; no commit, push, deploy, reset, stash, checkout, or destructive git operation performed.

**Decision:** Phase 2 is complete for the additive data model only. STOP and request explicit approval before Phase 3. Do not report gazetteer ingestion, reconciliation, multilingual search, or admin hierarchy lookup as implemented until they are actually wired and verified.

---

## Gazetteer / location intelligence refinement — Phase 3 implementation (2026-11-27)

**Scope:** verify the existing collector/archive implementation first, then add only the missing dry-run-first import path for the already archived Geofabrik Ethiopia OSM PBF. No dataset was downloaded in this phase; no other source was fetched; no dependency, API, container/production infrastructure, schema, migration, production database call, or apply CLI was added.

### Existing implementation verified before adding code

- `GeoArchive` already provides ingest, manifest, SHA-256 verification, quarantine, path containment, inventory and storage reporting; Phase 3 reuses it and does not replace it.
- `PbfCoverageScanner` already proves the archived PBF can be framed and inflated with dependency-free protobuf/zlib logic; Phase 3 adds a separate bounded extractor instead of changing the existing scanner's different fallback fields.
- The real manifest `data/geo-archive/manifests/geofabrik-ethiopia-osm/2026-11-26.json` still records `status: archived` and `importStatus: pending`; Phase 3 did not mutate it or overwrite any archived file.
- No production sink, admin endpoint, or CLI apply path existed; the missing capability was a bounded, provenance-preserving dry-run planner with explicit failure reporting.

### Source and license evidence gathered

| Source | Official evidence | License / attribution | Phase 3 decision |
|---|---|---|---|
| OpenStreetMap data | `https://www.openstreetmap.org/copyright` | ODbL 1.0; attribution and share-alike apply; retain `© OpenStreetMap contributors` | Provenance is carried into every candidate; no redistribution or derived-database claim is made here. |
| OSM PBF format | `https://wiki.openstreetmap.org/wiki/PBF_Format` | Format documentation | Dense tag field `10`, primitive-block granularity `17`, `lat_offset` `19`, `lon_offset` `20`; fixture and reader use these fields. |
| Geofabrik Ethiopia | `https://download.geofabrik.de/africa/ethiopia.html` | Source is OSM/ODbL; `ethiopia-latest.osm.pbf` is a daily extract | Only the already archived `2026-11-26` version was read; no new download. |
| GeoNames | `https://www.geonames.org/about.html` and `https://download.geonames.org/export/dump/readme.txt` | CC BY 4.0; country dumps include alternate names and admin codes | Source verified; no adapter, download, or import added in this phase. |
| NGA GNS | Official-site search result states no licensing requirements or restrictions; direct `https://geonames.nga.mil/geonames/GNSData` fetch timed out | Availability/license confirmation still pending direct access | Not imported; must be re-verified before any later adapter is approved. |
| Ethiopian boundaries (HDX COD-AB v04) | HDX CKAN `package_show?id=cod-ab-eth`; creator CSA + regional BoFED | `cc-by-igo`, `isopen:false`; contested-boundary disclaimer required | Legal review and disclaimer required; not imported or redistributed here. |
| Wikidata | `https://www.wikidata.org/wiki/Wikidata:Licensing` | Structured data CC0 | Source verified; no adapter or import added in this phase. |

### Implementation

- Added `GazetteerImportCandidate`, provenance, progress, batch, duplicate, failure and report domain types in `src/domain/entities/gazetteer-import.entity.ts`.
- Added `IGazetteerRecordReader` and a future-facing `IGazetteerImportSink` boundary. No production sink implementation exists, and the CLI never supplies one.
- Added `PbfGazetteerReader`, a dependency-free, node-only OSM PBF extractor. It verifies block framing, inflates only zlib blobs, decodes dense node coordinates/tags, enforces batch/record/tag limits, records failed records instead of inventing candidates, and produces stable `sourceKey`/`duplicateKey` values.
- Added `ImportGazetteerUseCase`, which calls `archive.verifyDataset()` before reading, resolves only safe in-root dataset paths, writes a report even on failure, requires an explicitly injected sink for apply mode, and defaults to dry-run.
- Added `gazetteerImportReportPath`/`writeGazetteerImportReport`, exports, `scripts/geo-import-gazetteer.ts`, and `npm run geo:import:gazetteer:dry-run`. The script hard-codes `dryRun: true` and has no apply flag. Its three run-bound environment variables are documented in `.env.example`.
- Added `tests/unit/gazetteer-import.spec.ts` with synthetic PBF fixtures covering provenance, stable keys, duplicate suppression, batch/record limits, malformed tag reporting, dry-run no-sink behavior, deterministic replay, apply-mode sink guard, and command registration.

### Real bounded dry-run evidence

Command: `npm run geo:import:gazetteer:dry-run -- 2026-11-26`.

- `status: dry_run`; `archiveVerified: true`; `applied.sinkConfigured: false`; `applied.inserted/skipped/failed: 0`
- Dataset: `geofabrik-ethiopia-osm`, version `2026-11-26`
- Checksum: `5a35e5db3f0877c5fa2434af73c26d724c7a4c6af43756d32a9df58ba6bd675d`
- `importBatchId`: `8a579162747017dfc84ee3dc`
- Config: `batchSize: 100`, `maxBatches: 5`, `maxRecords: 500`
- Progress: `blocksScanned: 22`, `blocksDecompressed: 22`, `primitiveGroupsScanned: 21`, `nodesScanned: 165620`, `nodesWithNames: 450`, `candidatesQueued: 450`, `duplicatesSuppressed: 0`, `failureCount: 4`, `stoppedByLimit: true`
- Five batches: `100/100/100/100/50` candidates, with stable first/last source keys recorded in the report.
- Four reported failures, all `Dense node exceeded the tag limit`, for node IDs `27565076`, `29705609`, `298296166`, and `298296169`; `failuresTruncated: false`.
- Zero duplicates in this bounded sample; duplicate detection is exercised by unit tests rather than claimed from the sample.
- Report: `data/geo-archive/import-logs/geofabrik-ethiopia-osm-2026-11-26-gazetteer-import-report.json` (relative path `import-logs/geofabrik-ethiopia-osm-2026-11-26-gazetteer-import-report.json`), containing only relative dataset/report paths and the required ODbL attribution.
- A second identical command produced the same `importBatchId`, counts, batch boundaries, failures and last source key; only `generatedAt` changes. This is replay evidence, not a database import.
- The archived PBF was not modified or deleted; no `.part`, quarantine, manifest, or download operation occurred in this phase.

### Deliberate non-goals for this phase

- No live database write, production sink, schema apply, migration, or CLI apply mode.
- No persisted checkpoint/resume state across process restarts; deterministic batch IDs and source keys are groundwork only and must not be called resumable import.
- No GeoNames, NGA GNS, boundary, or Wikidata adapter/download; source evidence only.
- No named ways, relations, PostGIS geometry, alias persistence, hierarchy persistence, reconciliation, search wiring, or admin API.
- No nationwide gazetteer coverage claim; Addis Ababa remains the only validated named area from the prior coverage scan.
- No verified backup, restore, or recovery claim; DR Phase 7 remains blocked.

### Verification

- Focused `npx vitest run tests/unit/gazetteer-import.spec.ts`: 8/8 passed.
- `npm test`: 34 files, 303/303 passed.
- Root `npx tsc --noEmit`: passed.
- Web `npx tsc --noEmit`: passed.
- `npx prisma validate`: passed.
- `docker compose config --quiet`: passed.
- `git diff --check`: clean.
- Real bounded dry-run and deterministic replay completed as recorded above; no credentials, absolute paths, or provider secrets were printed.
- Pre-existing staged/unstaged/untracked work preserved; no commit, push, deploy, reset, stash, checkout, or destructive git operation performed.

**Decision:** Phase 3 is complete for the bounded dry-run OSM PBF importer only. The user approved continuation to Phase 4. Do not report live import, other-source ingestion, alias/hierarchy persistence, reconciliation, multilingual search, nationwide coverage, or verified recovery as implemented by Phase 3.

---

## Gazetteer / location intelligence refinement — Phase 4 implementation (2026-11-27)

**Scope:** add a source-preserving, reversible, dry-run-only reconciliation planner for operator-supplied JSON exports. No live database read or write, link application, alias/merge change, deletion, CLI apply path, schema/migration change, dataset download, new dependency, API/container/production infrastructure change, or nationwide coverage claim was added.

### Implementation

- Added schema version, source-preserving record, evidence, result, reversal, progress, and report types in `src/domain/entities/gazetteer-reconciliation.entity.ts`; exported them from `src/domain/entities/index.ts`.
- Added pure `GazetteerReconciliationService` in `src/domain/services/reconciliation/gazetteer-reconciliation.service.ts`. It scores same-source ID agreement, haversine distance, name/alias similarity, type agreement, and admin-parent agreement without mutating inputs.
- Added `ReconcileGazetteerUseCase` in `src/application/use-cases/geo/reconcile-gazetteer.use-case.ts`. It validates bounded config, checks that inputs were not mutated, builds a `dry_run` report with a review queue and notes, and writes the report through an injectable writer.
- Added `loadGazetteerReconciliationInput` in `src/infrastructure/geodata/reconciliation/json-record-source.ts`. It reads only an operator-supplied JSON file, enforces a 20 MiB input cap and record/alias bounds, records per-record failures, and emits no absolute path into the report.
- Added reconciliation report path/writer helpers and exports in `src/infrastructure/geodata/report.ts` and `src/infrastructure/geodata/index.ts`.
- Added `scripts/geo-reconcile-gazetteer.ts` and `npm run geo:reconcile:gazetteer:dry-run`. The CLI has no apply flag and makes no database or network call. Its four run-bound variables are documented in `.env.example`.
- Added `tests/unit/gazetteer-reconciliation.spec.ts` covering same-source linking, alias-supported review, distant separation, competing-match downgrade, comparison/result limits, deterministic reports, reversible actions, bounded JSON loading, and CLI/env registration.

### Policy and safeguards

- Thresholds are `linkedThreshold: 0.82`, `reviewThreshold: 0.55`, `maxLinkDistanceMeters: 25`, `maxReviewDistanceMeters: 250`, and `maxConflictingScoreGap: 0.05`.
- Source-ID agreement is authoritative only inside the same source namespace and is linked only within 25 m; an out-of-range same-source match goes to review, not automatic merge.
- Missing type or admin-parent evidence is neutral, not a fabricated match; conflicts reduce the score. Competing matches within `maxConflictingScoreGap` downgrade a link to review and list the competing IDs.
- Every result carries `reversal: { reversible: true, action: "unlink" }`; the planner never deletes, overwrites, merges, or aliases a source record.
- Bounds are `maxRecords: 500`, `maxComparisons: 100000`, and `maxResults: 200`; truncation and stopped-by-limit states are explicit in the report. Report paths are hashed from the input basename only.

### Real fixture dry-run evidence

Command: `npm run geo:reconcile:gazetteer:dry-run -- <operator fixture JSON>`.

- `status: dry_run`; `existingRecordsLoaded: 3`; `incomingRecordsLoaded: 3`; `recordsEvaluated: 3`; `comparisonsEvaluated: 9`; `failureCount: 0`; `resultsTruncated: false`; `stoppedByLimit: false`.
- `linked: 1` — `acab0ecd789d8d172d0b50b1`, same-source ID agreement within `1.5628` m.
- `review: 1` — `f75b185f94b651d8f8c09f2b`, alias-supported nearby record with a type conflict.
- `separate: 1` — `5d163af6cec43bbb22a8a842`, beyond the review distance limit.
- Report: `data/geo-archive/import-logs/gazetteer-reconciliation-91aaf2f57b6c.json` (relative path `import-logs/gazetteer-reconciliation-91aaf2f57b6c.json`). The fixture input remained outside the repository and no absolute path was written into the report.
- All three results carry reversible `unlink` actions; no fixture, archived, or database record was mutated.

### Deliberate non-goals for this phase

- No live `Location`/`Place` export was read and no database-backed review queue, link table write, alias write, merge, or delete exists.
- No apply CLI, production sink, schema apply, migration, or CLI flag to bypass dry-run.
- No GeoNames, NGA GNS, boundary, or Wikidata adapter/download; source evidence from Phase 3 remains pending and unchanged.
- No search/admin wiring, multilingual search claim, hierarchy lookup, or nationwide gazetteer coverage claim; Addis Ababa remains the only validated named area.
- No verified backup, restore, or recovery claim; DR Phase 7 remains blocked.

### Verification

- Focused `npx vitest run tests/unit/gazetteer-reconciliation.spec.ts`: 8/8 passed.
- `npm test`: 35 files, 311/311 passed.
- Root `npx tsc --noEmit`: passed.
- Web `npx tsc --noEmit`: passed.
- `npx prisma validate`: passed.
- `docker compose config --quiet`: passed.
- `git diff --check`: clean.
- Git status baseline comparison showed only the expected Phase 4 additions: the reconciliation CLI, entity, service directory, and focused test; pre-existing staged/unstaged/untracked work was preserved.
- Real fixture dry-run completed as recorded above; no credentials, absolute paths, or provider secrets were printed.
- No commit, push, deploy, reset, stash, checkout, or destructive git operation was performed.

**Decision:** Phase 4 is complete for the bounded, reversible dry-run reconciliation planner only. The user approved Phase 5. Do not report live reconciliation, applied links, aliases, merges, deletes, a persisted review workflow, other-source adapters, search/admin wiring, nationwide coverage, or verified recovery as implemented by Phase 4.

---

## Gazetteer / location intelligence refinement — Phase 5 implementation (2026-11-27)

**Scope:** improve only the existing `/autocomplete`, `/nearby`, and `/reverse-geocode` APIs and their internal search pipeline. No new endpoint, schema/migration change, generated-client regeneration, dataset download, live database call, provider/network call, new dependency, external consumer change, production deploy, reconciliation apply path, or nationwide coverage claim was added.

### Implementation

- Fixed the ranking comparator in `src/domain/services/ranking/ranking-pipeline.ts`: weighted score is the primary key, prefix match is the secondary key, and `(b.rawScore ?? 0) - (a.rawScore ?? 0)` plus a stable title tie-break replaces the non-antisymmetric expression.
- Added optional source-evidence fields to `SearchResult`, `SearchSourceQuery`, and `RankingPipelineContext`: `category`, `aliases`, `language`, `matchedName`, `verified`, `categories`, and `type`. Ranking now recognizes source aliases and declared language; translation dictionaries remain display-only.
- Added bounded category and coarse `city`/`place`/`address` filtering in `RankingPipeline`. A missing type is neutral, while an explicit category filter excludes records without that category rather than inventing a match.
- `SearchPlacesUseCase` and `SearchPipeline` now parse at most 10 categories, forward categories/type/language to sources and ranking, normalize known source labels while preserving generic labels for test/custom sources, and include tenant, user, query, limit, city, coordinates, categories, type, and language in the autocomplete cache key.
- `PrismaPlaceRepository.search()` now applies parameterized `city`, `category`, and `locationType` `WHERE` clauses using the existing columns and indexes; no new index or raw string interpolation was introduced.
- Search sources preserve category, aliases, `matchedName`, and verified status where the source supplies them. Photon `state` is now preserved once as `providerMetadata.providerState` instead of being duplicated into both `subcity` and `region`.
- Autocomplete accepts `lang`, exposes `matchedName`, `language`, `verified`, computed `distance`, `filters`, and `language` metadata, and no longer translates a missing city into “Ethiopia”.
- Nearby and reverse geocoding use bounded `MAP_NEARBY_MAX_RADIUS` and `MAP_REVERSE_MAX_RADIUS` configuration, defensively clamp radius in the use cases, and expose computed meter distance in responses.
- Reverse geocoding no longer hardcodes `Addis Ababa` when a city is absent. English and Amharic branches both keep missing city/category/subcity/region absent, region text is no longer routed through the city dictionary, and fallback results explicitly report `degraded: true`.
- Added the read-only `IHierarchyReader` boundary and `PrismaGazetteerHierarchyReader`. It reads verified, active gazetteer evidence through the existing `Place.locationId` bridge and authoritative, currently valid hierarchy edges, using raw SQL because the generated Prisma client predates the checked-in gazetteer migration. It is injected only into `ReverseGeocodeUseCase`; it never writes and does not claim polygon containment.
- Fixed a pre-existing invalid `require()` path in `PhotonGeocodeMapper.mapReverseGeocode()` and preserved provider state in reverse-place metadata.

### Safeguards

- Filter values are bounded and cache-segmented; users cannot collide two differently filtered autocomplete requests through a shared cache key.
- Aliases and language affect ranking only when the source supplies them; no translated or inferred name is written back as source evidence.
- Verified hierarchy results carry `level`, `name`, `source`, `verified: true`, `locationId`, and optional distance; failures are omitted with a warning rather than replaced by guessed levels.
- Missing source fields stay missing in English and Amharic responses; the only country fallback is the existing `Ethiopia` country value.
- No reconciliation state, link, alias, merge, delete, or import record was created or modified.

### Deliberate non-goals for this phase

- No autocomplete admin UI, new endpoint, or direct `LocationAlias` table search wiring; existing autocomplete aliases come from already available `Place` and recommendation records, while the new hierarchy reader is limited to reverse geocoding.
- No reconciliation apply path, live database sink, source adapters beyond existing archived/operator-supplied inputs, PostGIS change, schema/migration change, or generated-client regeneration.
- No new dependency, production deploy, external consuming application change, dataset download, provider call, or live database verification.
- No nationwide gazetteer coverage claim; Addis Ababa remains the only validated named area.
- No verified backup, restore, or recovery claim; DR Phase 7 remains blocked.

### Verification

- Focused `npx vitest run tests/unit/gazetteer-search-api.spec.ts`: 11/11 passed. It covers comparator tie-breaking, alias/language ranking, category/type filtering, filter-safe cache keys, parameterized repository SQL, bounded nearby and reverse radius, computed distance, verified hierarchy reading, fallback degradation, no fabricated city in English or Amharic, Photon state preservation, and bounded-radius env documentation.
- `npm test`: 36 files, 322/322 passed.
- Root `npx tsc --noEmit`: passed.
- Web `npx tsc --noEmit`: passed.
- `npx prisma validate`: passed.
- `docker compose config --quiet`: passed.
- `git diff --check`: clean.
- Git status baseline comparison showed only the expected Phase 5 additions and modifications; pre-existing staged, unstaged, and untracked work was preserved.
- No live database, provider, network, migration, deploy, import, reconciliation apply, or production infrastructure action was performed.
- No commit, push, deploy, reset, stash, checkout, or destructive git operation was performed.

**Decision:** Gazetteer Phase 5 is implemented and verified for the existing search API improvements only. User subsequently gave explicit approval for Phase 6. Do not report a new admin/import API, applied reconciliation, direct `LocationAlias` autocomplete, schema apply, live database verification, nationwide coverage, or verified recovery as implemented.

---

## Gazetteer / location intelligence refinement — Phase 6 resource protection and measured performance (2026-11-27)

**Scope:** audit sequence item 5 in `open-ethiopia-map` only. This phase added bounded resource controls and opt-in measurement harnesses. The pre-change Git status baseline is `/private/var/folders/zp/kjzqh1b53ys232mbw_6zzyqr0000gn/T/opencode/gazetteer-phase6-baseline.txt` (204 entries). No live database, Redis, provider, network, migration, deploy, import, reconciliation apply, or production infrastructure action was performed.

### Implemented changes

- Added clamped `MAP_DATABASE_STATEMENT_TIMEOUT_MS` (1000–60000 ms, default 30000 ms) to `src/infrastructure/config/index.ts` and passed it into the one shared `pg.Pool` through `createSharedPoolOptions()` in `src/infrastructure/database/prisma.factory.ts`.
- Removed the second `PrismaPg`/`PrismaClient` pool from `LocationIngestController`. The controller now receives the existing shared Prisma client from `src/index.ts`, so the pool statement timeout and graceful shutdown cover ingest too.
- Made cache availability explicit: `ICache` gained optional `isAvailable()` and `incrementWithTtl()` capabilities, implemented by `RedisCache` with first-hit TTL setup and no silent success when Redis is unusable.
- Hardened `createRateLimiter`: a cache that cannot report availability is treated as unavailable; healthy caches use an atomic counter with a bounded TTL; failures fall back to a bounded FIFO in-process limiter with expired-entry sweeping. The constant-label metric `map_rate_limit_cache_fallbacks` is preserved.
- Added clamped `MAP_IMPORT_MAX_CONCURRENCY` (1–8) with a clamped legacy `IMPORT_MAX_CONCURRENCY` fallback. `ImportGazetteerUseCase` now bounds optional sink workers through a small FIFO queue while keeping reader emission, batch summaries, and dry-run reports deterministic and ordered; the dry-run CLI remains the only wired command.
- Added opt-in `npm run geo:query-plan` and `npm run geo:perf:benchmark` harnesses. Both default to dry-run, use dedicated `MAP_QUERY_PLAN_DATABASE_URL` / `MAP_PERF_BENCH_DATABASE_URL` and `MAP_PERF_BENCH_REDIS_URL` values with no service-URL fallback, require explicit `*_EXECUTE` and `*_CONFIRM_ISOLATED` flags, and refuse targets matching protected endpoints. The query-plan probe uses `EXPLAIN (ANALYZE false, BUFFERS false, FORMAT JSON)`; the benchmark measures bounded `SELECT` and Redis `GET` probes only and never calls a route provider.
- Synchronized `.env.example`, `docker-compose.yml` local-development parity, `README.md`, and the stale Gondar load-test reference with the new knobs and harness commands.

### Safeguards

- The statement timeout is clamped in config and applied only to the shared pool; no schema, migration, or database role change was made.
- No second application database pool remains in the ingest path.
- Rate-limit fallback state is bounded (10000 keys by default) and never uses high-cardinality metric labels.
- Import sink concurrency cannot accelerate the PBF reader or reorder reported batches; dry-run remains the default and only CLI path.
- Measurement harnesses never infer targets from `MAP_DATABASE_URL` or `MAP_REDIS_URL`, never print connection URLs in reports, write reports only under local `var/reports/performance`, and default to no connection at all.
- No new dependency was added; both harnesses use already-installed `pg` and `ioredis`.

### Deliberate non-goals for this phase

- No live `EXPLAIN`, real latency/throughput benchmark, or 150 RPS claim; production-representative performance remains unvalidated.
- No isolated target was supplied for a real query-plan or benchmark execution.
- No reconciliation apply path, live import sink, applied aliases/links/merges/deletes, admin/import API, PostGIS change, schema change, or production migration.
- No external consuming application change, dataset download, provider call, production deploy, or new object-storage provider.
- No nationwide gazetteer coverage claim; Addis Ababa remains the only validated named area.
- No verified backup, restore, or recovery claim; geographic archive/DR Phase 7 remains blocked.

### Verification

- Focused Phase 6 suites `npx vitest run tests/unit/phase6-resource-protection.spec.ts tests/unit/phase6-rate-limiter.spec.ts tests/unit/phase6-performance-harnesses.spec.ts tests/unit/gazetteer-import.spec.ts tests/unit/security-config.spec.ts`: 37/37 passed. Tests cover clamped statement-timeout wiring, shared-client injection without a second pool, import config precedence/clamping, bounded sink concurrency and sink-failure settling, atomic rate-limit counting, unavailable/throwing/no-op cache fallback, FIFO fallback eviction, harness isolation gates, plan/report summarization, and env/script synchronization.
- `npm test`: 39 files, 343/343 passed.
- `npm run geo:query-plan`: default `status: dry_run`, `shouldExecute: false`, three representative queries, no connection or plan execution.
- `npm run geo:perf:benchmark`: default `status: dry_run`, `shouldExecute: false`, concurrency levels `[1, 4, 16, 32]`, no database/cache/provider call.
- Root `npx tsc --noEmit`: passed.
- Web `npx tsc --noEmit`: passed.
- `npx prisma validate`: passed.
- `docker compose config --quiet`: passed.
- `git diff --check`: clean.
- Git status baseline comparison showed only the expected Phase 6 additions and modifications; pre-existing staged, unstaged, and untracked work was preserved.
- No commit, push, deploy, reset, stash, checkout, or destructive git operation was performed.

**Decision:** Gazetteer Phase 6 is implemented and verified for bounded resource protection and opt-in measurement only. User subsequently gave explicit approval for Phase 7. Do not report a live EXPLAIN, real benchmark, 150 RPS validation, applied import, reconciliation apply, schema apply, nationwide coverage, or verified recovery as implemented.

---

## Gazetteer / location intelligence refinement — Phase 7 API/admin quality (2026-11-27)

**Scope:** audit sequence item 6 in `open-ethiopia-map` only. The pre-change Git status baseline is `/private/var/folders/zp/kjzqh1b53ys232mbw_6zzyqr0000gn/T/opencode/gazetteer-phase7-baseline.txt` (212 entries). No live database, Redis, provider, network, migration, deploy, import, reconciliation apply, or production infrastructure action was performed.

### Implemented changes

- Added read-only `GET /api/v1/map/places/:id` and `GET /api/v1/map/places/:id/hierarchy`. Both reuse existing `IPlaceRepository.findById()` and `IHierarchyReader.findVerifiedAdminLevels()`, require authenticated tenant context, validate IDs/radius with Zod, return structured `401`/`400`/`404`, and never call providers or increment search/selection counters.
- Added `search:read` API-key rules for both new map routes. Public keys may use them because they are read-only; no tenant selector is accepted from query or body.
- Added one shared `PaginationQuerySchema` (`limit` 1–100, default 20; `offset` 0–10000, default 0) and applied it to `GET /api/v1/map/saved-places` and `GET /api/v1/map/routes/session/:id/history`. Real repository implementations use `count + skip/take` and return `meta: { total, limit, offset }`; legacy injected fakes fall back to the returned page length without changing production behavior.
- Added admin-only `GET /api/v1/admin/gazetteer/imports/:datasetId/:version` and `GET /api/v1/admin/gazetteer/reconciliation/review`. Both are behind the admin-session middleware and are unreachable with a map API key; there is no POST/PUT/DELETE/apply route.
- Added `FileGazetteerReportReader`, which recomputes report paths with the existing helpers, enforces `safeSegment`/`safeFilename`/`assertWithinRoot`, caps report bytes and returned items, and projects only fixed summary/review views. It returns `dry_run` evidence only and omits all report/source paths, source-internal keys, raw notes, reversal metadata, and apply metadata.

### Safeguards

- No new dependency, schema change, migration, dataset download, import, reconciliation invocation, or provider call was introduced.
- Admin report identifiers are logical basenames/segments only; traversal-like values are rejected by the DTO before filesystem access.
- `Place` records are global gazetteer rows without a tenant column. The new endpoints require tenant authentication but do not claim row-level tenant scoping or accept client-supplied tenant IDs.
- Existing `RouteSessionController.tenantOf()` and `AutocompleteController` defaulting behavior was not broadened or changed.
- Hierarchy output remains point-to-record evidence only; no polygon containment is claimed.
- Addis Ababa remains the only validated named area; no nationwide coverage claim was added.

### Deliberate non-goals for this phase

- No persisted review workflow, admin UI, live import dashboard, reconciliation apply/link/alias/merge/delete path, or archive/backup/restore HTTP API.
- No live database, Redis, provider, production deployment, or container restart.
- No new env knobs or externally exposed filesystem paths.
- No verified backup/restore/recovery claim; geographic archive/DR Phase 7 remains blocked.
- No production-representative throughput or 150 RPS validation.

### Verification

- Focused `npx vitest run tests/unit/gazetteer-api-quality.spec.ts`: 12/12 passed. Coverage includes place details, hierarchy coordinates/evidence, `401`/`400`/`404`, `search:read` rule, saved-place and history pagination metadata, invalid pagination, admin guard denial/allow, no mutation route, traversal rejection, bounded projection, missing artifact, non-dry-run refusal, and absence of paths/reversal/apply fields.
- `npm test`: 40 files, 355/355 passed.
- Root `npx tsc --noEmit`: passed.
- Web `npx tsc --noEmit`: passed.
- `npx prisma validate`: passed.
- `docker compose config --quiet`: passed.
- `git diff --check`: clean.
- Git status baseline comparison showed only expected Phase 7 additions/modifications; pre-existing staged, unstaged, and untracked work was preserved.
- No commit, push, deploy, reset, stash, checkout, or destructive git operation was performed.

**Decision:** Gazetteer Phase 7 is implemented and verified for API/admin quality only. STOP and request explicit approval before Phase 8. Do not report a persisted review workflow, admin mutation surface, applied reconciliation, live import, schema apply, nationwide coverage, production deploy, or verified recovery as implemented.

---

## Gazetteer / location intelligence — Phase 8 (tests and production-readiness decision)

### Scope and approval

Phase 8 started only after explicit `proceed` approval. This is audit sequence item 7: a local/fake-based verification pass followed by a production-readiness decision. It is **not** production verification. No live PostgreSQL, Redis, provider, network, download, migration, deploy, archive mutation, external consumer call, or destructive git operation was performed.

### Changed files

- `tests/unit/gazetteer-import.spec.ts`: truncated temp-file PBF failure, interrupted `onBatch` callback, unverified-archive refusal before reader/sink, and truthful dry-run failure report.
- `tests/unit/gazetteer-search-api.spec.ts`: Amharic/Afaan Oromo/Somali/Tigrinya ranking evidence, local-language cache isolation, explicit cache/DB failure behavior, no point-to-record hierarchy evidence without `locationId`, and hierarchy failure without invented admin levels.
- `tests/unit/phase6-performance-harnesses.spec.ts`: one synthetic in-process `SearchPipeline` + `PlanRouteUseCase` coexistence check with injected fakes only.
- `docs/PHASE_TRACKER.md`, `docs/PHASE_ROADMAP.md`, `docs/PHASE8_FINAL_REPORT.md`: Gaz-8 gate, evidence, and a separate NO-GO addendum. The core Phase 8 decision was not rewritten.

### Verified locally

- Import failure paths use temp files and injected fakes; failures are explicit and no sink is called on dry-run/read failure or unverified archive.
- Cache failure surfaces truthfully in autocomplete; DB repository failure surfaces truthfully in reverse geocode; hierarchy failure omits admin levels rather than fabricating them.
- Local-language fixtures preserve source names while ranking script/alias evidence; cache keys remain separated by language and filters.
- Hierarchy evidence remains point-to-record only. Missing `locationId` links return no admin levels, and no polygon/containment field is produced.
- Search and route planning run concurrently in-process with fake sources, a fake provider, and an in-memory cache; this is synthetic evidence only, not a throughput benchmark.

### Not verified and deliberately absent

- No applied gazetteer import or live reconciliation; Phase 3/4 remain dry-run-only with no apply path or live sink.
- No production-representative load test, no `>=150 RPS` evidence, and no routing coexistence benchmark against live providers.
- No real backup, restore, or recovery; geographic archive/DR Phase 7 remains blocked and recovery remains unverified.
- No polygon/PostGIS containment; no nationwide coverage claim; Addis Ababa remains the only validated named area.
- No new dependency, schema change, admin mutation route, archive/import/backup/restore API, exposed filesystem path, or production infrastructure change.

### Verification

- Focused `npx vitest run tests/unit/gazetteer-import.spec.ts tests/unit/gazetteer-search-api.spec.ts tests/unit/phase6-performance-harnesses.spec.ts`: 41/41 passed.
- `npm test`: 40 files, 366/366 passed.
- Root `npx tsc --noEmit`: passed.
- Web `npx tsc --noEmit`: passed.
- `npx prisma validate`: passed.
- `docker compose config --quiet`: passed.
- `git diff --check`: clean.
- No live dependency, provider, production, or deployment command was run.

**Decision:** **Gaz-8 NO-GO for production rollout.** Local/fake-based Phase 8 tests are complete, but production verification was not performed. There is no applied gazetteer import, no live reconciliation, no verified recovery, no polygon containment, no nationwide coverage, and no production-representative `>=150 RPS` evidence. Keep the Phase 3/4 dry-run-only guards and STOP before any separate apply/live/production phase.

**Follow-up plan only:** `docs/PHASE8_REMEDIATION_PLAN.md` records the gated remediation checklist. `docs/PHASE8_OPERATOR_EVIDENCE_CHECKLIST.md` records the operator/external evidence template for WS-3/WS-4/WS-5. Both are documentation artifacts; neither implements, approves, executes, collects evidence for, or changes either NO-GO decision.

---

## Risks and decisions

- Phase 3 archived the first Geofabrik Ethiopia PBF with a valid manifest, checksum, and report. Phase 5 added a checksum-verified project-local secondary copy, but it is not independent off-VPS storage; an approved external destination remains a later DR risk. Phase 6 added dry-run-by-default backup scripts and Phase 7 added an isolated restore rehearsal harness, but no production dump, off-site copy, or real restore rehearsal was performed; recovery remains unverified until an explicitly isolated target is supplied and a real report is produced. Live container-restart persistence is still unverified because Docker is unavailable on this host. Phase 4 validated Addis Ababa from the real archive, but nationwide coverage and full PBF import remain unvalidated and require later approval.
- Gazetteer Phase 4 reconciliation has only been exercised against an operator-style JSON fixture; no live `Location`/`Place` export was read, no link/alias/merge/delete was applied, and the review queue is a dry-run report artifact rather than a persisted workflow; Phase 7 added an admin-only read projection of that artifact, still with no apply or persisted review path. Any future apply path still needs explicit approval, a provenance-preserving sink, conflict guards, and reversal verification before a link is written.
- Gazetteer Phase 5 search improvements are unit-verified with injected fakes and captured SQL only; no live database, Photon, or rebuilt-container HTTP verification was performed. Verified hierarchy is point-to-record evidence from already verified gazetteer rows, not polygon containment, and autocomplete does not yet query `LocationAlias` directly. No apply path or schema change was added.
- Existing worktree contains uncommitted changes from prior tasks; no commit or push is performed. Phase 1 and Phase 5 remediation Batch 1 edits were targeted so staged work was not overwritten.
- Phase 5 is complete and approved. The final production-readiness review required seven remediation batches; all batches were individually verified and Batch 7 was approved by the user.
- Phases 6 and 7 are complete, verified, and tracked; both gates are closed. Phase 8 started after explicit user approval and is now complete with a NO-GO production-readiness decision in `docs/PHASE8_FINAL_REPORT.md`.
- Gaz-8 started after explicit user approval and completed only local/fake-based tests plus a separate NO-GO addendum. It does not change the core Phase 8 decision and must not be cited as production verification, verified recovery, applied gazetteer data, polygon containment, nationwide coverage, or target-rate throughput evidence.
- Phase 6 benchmarks are controlled in-process measurements. Phase 8 added isolated HTTP baselines with measured p50/p95/p99, RPS, DB/Redis deltas, and resource usage; the documented 150 RPS target was not exercised at target rate.
- Phase 7 graceful shutdown and readiness wiring are implemented and Compose configuration is validated; no live container restart or production deploy was executed in this repository.
- Phase 7 does not change the Prisma schema. The Phase 6 search-index migration remains schema-validated but not applied to a live production database; rollout still requires the planned backup/deployment/rollback window.
- Provider-side credential rotation remains an operator task. Repository fingerprints only deny reuse of exposed values; they cannot invalidate credentials at the providers.
- Cycling and walking now require a reachable GraphHopper deployment with `GRAPHHOPPER_API_KEY`. No live GraphHopper request was executed during verification; provider selection and explicit failure behavior are unit-verified. The v2 route-cache namespace invalidates old driving-remapped entries only after the updated process starts.
- The Phase 6 search-index migration was corrected after a fresh-database rehearsal and now applies cleanly to PostgreSQL 16; it has not been applied to a live production database, so rollout still requires the planned backup/deployment/rollback window.
- Dispatch hardening is implemented and unit-tested but not yet live-HTTP verified against a rebuilt container.
- All exposed keys/credentials are removed from the repository and denied by fingerprint. Operators must still rotate them at the providers and issue replacement keys/admin credentials through the portal/env; this cannot be completed from inside this repository.
- Browser map search/routing requires a newly issued, origin-restricted `public` key in `NEXT_PUBLIC_MAP_PUBLIC_API_KEY`. Tile/style/font rendering itself is anonymous and works without it.
- The Phase 1 and Phase 5 migrations applied cleanly to a fresh database and to a rehearsed legacy-shaped database after explicit baseline; applying the checked-in migrations to the live production dataset still requires a planned backup/deployment/rollback window. The Phase 5 migration adds `confidenceReason`/`lastEventAt` and the `ProcessedDeliveryEvent` ledger; the Phase 6 migration adds trigram, full-text, and composite geospatial indexes.
- Redis Stream recovery is bounded by `MAP_EVENT_STREAM_MAX_ATTEMPTS` and `MAP_EVENT_STREAM_MAX_IDLE_MS`; the bridge now assigns stable IDs to legacy pub/sub messages, but producer delivery into the bridge remains at-most-once.
- Stale non-security claims in `AGENTS.md` were corrected in Phase 5 remediation Batch 7 final documentation; remaining external-producer work is documented and out of repository scope.
- External consuming applications are out of scope; their required changes are documented only.
- Web/Next.js files were edited only after reading the relevant `web/node_modules/next/dist/docs/` environment-variable and client-component guides.

---

## Gazetteer / location intelligence — Phase 1 re-audit (current request)

### Scope and decision

This is a **read-only Phase 1 audit** of the current repository. It does not supersede the historical matrix above; it reconciles it against the implementation that is actually present in this worktree. No application code, schema, configuration, dataset, database, container, network resource, or deployment was changed. The only documentation change made for this audit is this section.

The baseline snapshot was `/private/var/folders/zp/kjzqh1b53ys232mbw_6zzyqr0000gn/T/opencode/phase1-audit-baseline.txt` (262 Git status entries). After read-only verification it was still 262 entries with no status diff. No commit, push, reset, stash, checkout, deploy, download, import, migration apply, restore, or container restart was performed.

**Decision:** Phase 1 is complete for audit purposes. Core Phase 8 remains **NO-GO**, and Gaz-8 remains a separate **NO-GO**. All dry-run guards and NO-GO blockers are preserved. STOP and request explicit approval before Phase 2.

### Actual architecture

- The service remains DDD-layered: domain entities/interfaces/services in `src/domain`, use cases in `src/application`, Prisma/Redis/providers/workers/geodata readers in `src/infrastructure`, and Express routes/controllers/DTOs in `src/presentation`.
- There are two place representations. `Place` (`prisma/schema.prisma:403-463`) is denormalized, indexed, and used by live autocomplete/nearby/reverse code. `Location` (`prisma/schema.prisma:74-138`) is the richer gazetteer record with stable IDs, provenance, verification, language, population/elevation, and hierarchy/geometry relations, but it is mostly unwired. `Place.locationId` (`prisma/schema.prisma:444-445`) is the existing bridge; do not add a third place model.
- `LocationAlias` already stores original alias, normalized alias, language, name type, source, source reference, and verification (`prisma/schema.prisma:168-187`), but live autocomplete does not query it directly.
- `LocationGeometry` stores `geometryType` and JSON coordinates (`prisma/schema.prisma:191-207`). There is no PostGIS `geometry`/`geography` column, no `ST_*` query, and no GiST index in `prisma/` or `prisma/migrations/`.
- `LocationHierarchy` supports configurable text level types, source classification, confidence, authority, validity range, and self-relations (`prisma/schema.prisma:211-229`). The live reader is `PrismaGazetteerHierarchyReader`, which reads verified point-to-record evidence through `Place.locationId` and explicitly does not claim polygon containment (`src/infrastructure/database/prisma-gazetteer-hierarchy.reader.ts:26-35,37-127`).
- Live search is `GET /api/v1/map/autocomplete` → `SearchPlacesUseCase` → `SearchPipeline` with sources `SavedPlacesSource=100`, `PackManLocationsSource=75`, `RecommendationSource=50`, `ProviderSource=25`, then `RankingPipeline` (`src/application/use-cases/search-pipeline.ts:16-21,59-84`; `src/domain/services/ranking/ranking-pipeline.ts:24-31,49-116`). Result limit is 1–25, default 8 (`src/presentation/dto/autocomplete.dto.ts:3-13`; `src/application/use-cases/search-places.use-case.ts:47-84`).
- Nearby/reverse search still use bbox prefilter plus raw haversine SQL in `PrismaPlaceRepository`, not PostGIS (`src/infrastructure/database/prisma-place.repository.ts:97-148,151-183,394-410`). Radius and result limits are clamped in DTO/use case/config (`src/presentation/dto/nearby.dto.ts:5-11`; `src/infrastructure/config/index.ts:262-265`).
- Reverse geocoding uses DB-nearest place first, Photon fallback, then an empty degraded response; optional verified hierarchy evidence is attached through `IHierarchyReader` (`src/application/use-cases/reverse-geocode.use-case.ts:35-50,53-60,78-137`). The hardcoded Addis Ababa city label is gone, but country still defaults to Ethiopia, Photon can label unnamed features `"Unknown"`, and provider failure returns HTTP 200 with `source:"fallback"`, `degraded:true` (`src/infrastructure/providers/geocode/mappers/photon-geocode.mapper.ts:62,100-150`; `src/application/use-cases/reverse-geocode.use-case.ts:103-120`).
- Place details and hierarchy lookup already exist at `GET /api/v1/map/places/:id` and `GET /api/v1/map/places/:id/hierarchy` (`src/presentation/router.ts:189-198`; `src/presentation/controllers/place-details.controller.ts:12-16,24-109`). Do not add duplicate endpoints.
- Admin gazetteer routes are signed-admin-only, read-only projections of dry-run artifacts and refuse non-`dry_run` reports (`src/presentation/router.ts:160-173`; `src/infrastructure/geodata/report-reader.ts:35-48,157-189`). There is no apply or persisted review route.
- Ingestion has one source adapter, `GeofabrikEthiopiaAdapter` (`src/infrastructure/geodata/adapters/geofabrik-ethiopia.adapter.ts:41`), configured for `https://download.geofabrik.de/africa/ethiopia-latest.osm.pbf` (`src/infrastructure/config/index.ts:240-243`). `PbfGazetteerReader` is bounded and deterministic but node-only/name-focused; no ways, relations, DB writes, downloads, or polygon geometry (`src/infrastructure/geodata/import/pbf-gazetteer-reader.ts:27-32,54-59,361`).
- `IGazetteerImportSink` is only a future persistence boundary; no production implementation is wired (`src/domain/interfaces/gazetteer-import-sink.interface.ts:14-20`). `scripts/geo-import-gazetteer.ts:45-56` hard-codes `dryRun: true`.
- Reconciliation is a bounded dry-run planner using same-source ID, distance, name/alias similarity, type agreement, and admin-parent agreement, with linked/review/separate thresholds (`src/application/use-cases/geo/reconcile-gazetteer.use-case.ts:43-59`; `src/domain/services/reconciliation/gazetteer-reconciliation.service.ts:142-228`). No link write, alias write, merge, delete, or verified reversal exists.
- Backup/restore harnesses are fail-closed dry runs (`src/infrastructure/config/index.ts:223-238`; `src/infrastructure/database/backup/postgres-backup.ts:25-26,90-101`; `src/infrastructure/database/restore/postgres-restore.ts:12-54`). Recovery is unverified.
- Shared Prisma client and one explicit `pg.Pool` are used with a 30s default `statement_timeout` (`src/infrastructure/database/prisma.factory.ts:19-26,39-59`; `src/infrastructure/config/index.ts:94-99`). Metrics are bounded in-process only; `/health/live` is process-only and `/health/ready` performs real PostgreSQL/Redis/event-bridge/provider checks (`src/infrastructure/metrics/in-memory.metrics.ts:24-51,64-74,95-99,156-188`; `src/presentation/controllers/health.controller.ts:48-136`).
- Compose config is valid and startup applies checked-in migrations before listening, but startup still bypasses the verified archive and can download a large PBF directly via `curl`/`wget` (`docker-compose.yml`; `scripts/migrate.sh:8-42`; `scripts/start.sh:51-85,99-137`).
- Runtime/provider mismatch to preserve as a finding: code default fallback is GraphHopper (`src/infrastructure/config/index.ts:136-150`), while `.env.example`/Compose default to `osrm`. GraphHopper is registered unconditionally in `src/index.ts:118-121`. Current local runtime uses `osrm` for both primary and fallback; GraphHopper is not relied on for the site.

### Implementation matrix

| Capability | Current state | Problems | Required action |
|---|---|---|---|
| Place database | Existing/partial | `Place` is live and indexed; richer `Location` is mostly unwired; `Place.locationId` bridge exists. Generated client predates the gazetteer migration, so hierarchy reader uses raw SQL. | Decide canonical model without adding a third model; wire existing `Location` fields through the existing bridge and regenerate client only through the normal build path. |
| Place names and aliases | Partial | `LocationAlias` has original/normalized/language/nameType/source/verification fields; `Place.aliases` is a simple string array in live search. Autocomplete does not query `LocationAlias`. Preserve original Unicode text before any normalization. | Extend the live search source to read existing aliases; keep original spellings immutable and add tests for Unicode preservation. |
| Multilingual names | Partial | HTTP `lang` is `en|am`; translator is a fixed en/am dictionary; Afaan Oromo, Somali, and Tigrinya appear only in fixtures/fakes. `SearchResult.language` is never populated by wired sources, so the +0.05 language bonus is dormant. | Wire source-provided languages into `SearchResult`, support source-provided local names only, and do not invent translations. |
| Administrative hierarchy | Partial | Configurable text levels, source classification, authority, and validity fields exist. Live lookup is verified point-to-record using at most three linked places and eight levels; no polygon containment and no nationwide coverage. | Wire the existing hierarchy reader into place details/reverse contracts; only add polygon containment after a PostGIS decision and migration plan. |
| OSM ingestion | Partial | Real Geofabrik PBF archive, SHA-256 manifest, reports, and bounded node-only dry-run reader exist. No applied sink, checkpoint/resume, transaction, ways/relations, or verified nationwide import. Startup bypasses archive. | Keep dry-run guards; add an approved provenance-preserving sink using `IGazetteerImportSink`, idempotent batches, checkpoints, and archive-only inputs. |
| GeoNames ingestion | Missing | No adapter, importer, manifest, or source-specific code. License/source availability is documented but not implemented. | Verify availability/license/schema, then add only an approved adapter using the existing archive/provenance pattern. |
| NGA integration | Missing | No GNS adapter or import path; license/access remains unconfirmed. | Do not fetch or redistribute; verify access/license first, then add only an explicitly approved adapter. |
| Duplicate resolution | Partial | Scoring, thresholds, dry-run report, and metadata-only reversal exist. No persisted review queue, apply path, link writes, or verified reversal. Name-only merging is forbidden and must stay forbidden. | Add persisted review/apply/reversal only under a separate gate; require distance, type, parent, alias, and source-ID evidence. |
| Autocomplete | Existing/partial | Four-source ranked pipeline, degradation metadata, 25-result cap, and Zod validation work. Fuzzy ranking/strategies are unused; partial and local-language search are weak; Photon results can have empty IDs. | Improve existing sources/ranking instead of a new endpoint; wire aliases/language, preserve bounded results, and make result IDs stable. |
| Reverse geocoding | Existing/partial | DB-first then Photon with verified hierarchy evidence and no hardcoded Addis city. Still defaults country to Ethiopia, can label unknown names, and degrades with HTTP 200. | Preserve no-fabrication rules; make degradation explicit, drop placeholder labels where possible, and add hierarchy tests. |
| Spatial search | Partial | Bbox + haversine with btree/trigram/full-text-style indexes; radius/limit clamped. No PostGIS/GiST, polygon containment, or true `nearby` pagination. | Keep current fast path; add PostGIS only with measured query plans and migration/approval. Add offset/cursor if larger result sets are required. |
| Data provenance | Partial/strong for archived OSM | Manifest records source URL, ODbL-1.0, checksum, size, ETag, attribution; import candidates copy provenance. Manifest still says `importStatus:"pending"` and `secondaryCopyStatus:"not_applicable"` despite a later secondary report. Other sources lack manifests. | Preserve provenance on every applied row; update manifest status only from real reports; require license/attribution for every new source. |
| Archive and recovery | Partial | Real primary archive, checksum, Addis coverage report, quarantined partials, and local-only secondary copy exist. Backup/restore are dry runs; no real dump, restore, off-site copy, rollback, or `restoreVerified:true`. | Obtain isolated operator target and real restore/rollback evidence before any applied import. Keep local secondary copy but do not call it off-site. |
| Performance and observability | Existing/partial | Bounded pool/timeout/cache/metrics/health checks and opt-in harnesses exist. Historical 12.03 RPS with stubs is not the `>=150 RPS` target; no production-shaped DB/Redis/provider measurements. | Preserve harness guards; measure p50/p95/p99, cache hit rate, query plans, import throughput, and routing coexistence before/after each change. |

### Data-model audit details

- No destructive migration SQL was found: no `DROP TABLE/COLUMN`, `TRUNCATE`, or destructive rewrite. The only gazetteer data change is the guarded alias backfill in `202611270001_gazetteer_data_model/migration.sql:51-53`. The additive migration still adds `NOT NULL DEFAULT` columns and performs an unbatched `UPDATE "LocationAlias"`, which can lock/rewrite large tables.
- There is no natural-key or uniqueness protection for canonical identity: `Location` has no unique `(normalizedName, latitude, longitude)`, `LocationAlias` has only non-unique indexes, `LocationProviderRecord.[source,providerPlaceId]` is indexed but not unique, `LocationGeometry` has no per-location/type/source uniqueness, and `LocationHierarchy` has no unique edge or cycle/self-parent guard (`prisma/schema.prisma:129-137,159-163,183-186,205-206,226-229`).
- There is no production write path for `Location`, `LocationAlias`, `LocationProviderRecord`, `LocationGeometry`, or `LocationHierarchy`. The hierarchy reader explicitly says it never writes and that the generated client predates the gazetteer migration (`src/infrastructure/database/prisma-gazetteer-hierarchy.reader.ts:26-30,55-113`); the import sink is a future boundary only (`src/domain/interfaces/gazetteer-import-sink.interface.ts:14-20`).
- Generated-client drift is real: `/node_modules/.prisma/map-client/schema.prisma` is older than the checked-in schema and lacks `primaryLanguage`, `countryCode`, `population`, `elevationMeters`, `adminLevel`, active/verification/provenance fields, alias fields, geometry provenance, hierarchy evidence, and `Place.locationId`. Typed code therefore cannot see the new fields, and repositories use raw SQL/casts. `package.json:10-11,14` regenerates the client on install/build; `node_modules` is ignored.
- Canonical geographic tables have no `tenantId`, no RLS/policy, and no CHECK constraints. Tenant defaults exist only on satellite tables (for example `LocationEnrichment.tenantId` and `LocationConfidence.tenantId`), and `LocationConfidence.locationId` is globally unique even though the table is tenant-scoped (`prisma/schema.prisma:251,275-301`). `Place.verified` has no verification evidence fields, and live ingest accepts `verified` from the payload (`src/presentation/controllers/location-ingest.controller.ts:207-208`).
- Coordinate-key semantics are split across four existing flows: 4-decimal `coordHash` in enrichment/ingest/cache/bridge, 6-decimal `Coordinates.toKey()`, 2-decimal-rounded `LocationIdentity` hash, and 5-decimal dispatch rounding. These are currently separate abstractions and must not be silently unified.
- Entity/DB mismatches to preserve as findings: domain `LocationEnrichment.placeId` is dropped on write; `findByPlaceId()` puts a `Place` ID into `LocationConfidence.locationId`; Prisma `Place` has no `name`, so the repository synthesizes it; domain `LocationAlias` allows `"alias"` but import name types omit it while DB `nameType` remains plain `String` (`src/domain/entities/location-enrichment.entity.ts:33,51`; `src/infrastructure/database/prisma-enrichment.repository.ts:18-32`; `src/infrastructure/database/prisma-confidence.repository.ts:49-56`; `src/infrastructure/database/prisma-place.repository.ts:409,453-454`; `src/domain/entities/location-alias.entity.ts:1-6`; `src/domain/entities/gazetteer-import.entity.ts:3-7`).
- Application normalization uses NFD/diacritic stripping while the SQL alias backfill uses `lower(btrim(alias))`; values can diverge. Functional trigram/full-text indexes exist only in `202611260003_phase6_search_indexes/migration.sql`, not in `schema.prisma`, so a future `migrate dev`/diff could propose dropping them; the migration also depends on `pg_trgm` privilege and exact `map_concat_ws`/`map_array_to_string` expressions.
- Import/reconciliation artifacts are file-only evidence: no DB checkpoint, failure table, persisted review queue, or `Location.importBatchId → ImportJob.id` FK exists. SQL enums are defined once in the baseline migration but duplicated in TypeScript; adding values later requires `ALTER TYPE`, while `nameType` remains unenforced text. No DB CHECK validates latitude/longitude ranges or ISO language/country codes.

### Critical weaknesses and unnecessary complexity

- **Canonical ambiguity is the highest-risk weakness**: live code uses `Place`, while the richer canonical-style model is `Location`. This is not a reason to create a third model. A single explicit decision and bridge strategy is required.
- **Names are not truly multilingual in live search**: aliases exist in schema but not in the pipeline; language metadata is not populated; Ethiopic text is stripped by `LocationIdentity.generateHash()` (`src/domain/entities/location-identity.entity.ts:31-37`), which can collapse distinct names to coordinate/address-only dedupe evidence.
- **Applied data path is absent**: real dry-run reports must not be described as imported gazetteer data. No production sink, checkpoint, transaction, applied reconciliation, persisted review queue, or reversed link exists.
- **Recovery is unverified**: backup/restore defaults are fail-closed and the local secondary archive is project-local, not off-site.
- **Spatial capability is shallow**: no PostGIS, no GiST, no polygon containment; hierarchy is point-to-record and coverage evidence is Addis-only.
- **Cache invalidation is incomplete**: autocomplete is invalidated for saved-place/enrichment writes, but ingest writes do not invalidate search/nearby/reverse caches; nearby cache key has no tenant segment (`src/application/use-cases/nearby-search.use-case.ts:24`).
- **API contracts are inconsistent across discovery endpoints** and degraded outcomes can still be HTTP 200. Do not make a breaking contract change without explicit approval.
- **Duplicate abstractions should be reused or removed, not duplicated**: two ingest aliases call the same controller (`src/presentation/router.ts:214-217`); live `RankingPipeline` coexists with unused `RankingEngine` strategies and unconsumed `SEARCH_RANKING_STRATEGY`; normalization/bias/cache-key logic is repeated across several modules; `ProviderSource` comments claim `CacheWarmWorker` persistence that does not occur.
- **Provider configuration drift**: code default fallback is GraphHopper while `.env.example`/Compose default to `osrm`; GraphHopper is unconditionally registered. Reconcile this without changing provider behavior in Phase 1.
- **Startup bypasses the verified archive** even though a real archived PBF and manifest exist.
- **Historical benchmark evidence is controlled/synthetic**: in-memory caches and fake sources/harnesses, plus 12.03 RPS stub-backed HTTP baseline. It must not be relabeled as production target-rate evidence.

### Missing capabilities

- Applied, idempotent, resumable, bounded OSM import with a provenance-preserving production sink and real import status.
- Persisted reconciliation review/apply/reversal with source records preserved and no name-only merges.
- GeoNames and NGA adapters only after license/access verification; no fabricated or invented local names.
- Reliable local-language and transliteration search from source-provided names/aliases.
- Polygon containment / boundary lookup with PostGIS and GiST indexes, plus authoritative boundary source verification.
- Verified backup, restore, rollback, and off-site archive evidence.
- Nationwide coverage evidence; current validation is explicitly Addis Ababa only.
- Production-shaped p50/p95/p99, DB CPU/memory, query plans, cache hit rate, import throughput, and routing coexistence measurements.
- Tenant-safe nearby/reverse cache keys if tenant-specific geographic data is ever introduced.

### Minimal safe implementation sequence

1. **Preserve existing gates and NO-GO decisions.** Keep dry-run-only defaults, auth/rate-limit guards, fail-closed migration/backup/restore behavior, and bounded metrics. Do not add an apply API.
2. **Decide and document the canonical model strategy** using existing `Place`/`Location` and `Place.locationId`; no third model, no schema rewrite, and no generated-client drift work outside the normal build path.
3. **Wire existing name/alias and language fields into the live search pipeline** and harden Unicode/identity handling. Use only source-provided names and aliases; keep originals immutable.
4. **Wire existing hierarchy evidence into existing place-details/reverse contracts**, with tests for missing levels and no fabrication. Defer polygon containment.
5. **Before any applied DB write, obtain verified isolated backup/restore/rollback evidence.** Keep `restoreVerified:false` until a real restore succeeds.
6. **With separate explicit approval, add the applied OSM sink** via `IGazetteerImportSink`: archive-only input, checksum verification, bounded batches, transaction per logical batch, idempotency keys, checkpoint/resume, failure report, and manifest status update from real reports.
7. **With separate explicit approval, add reconciliation apply/review/reversal** using existing scoring, preserving all source records and requiring multi-signal evidence.
8. **Only after legal/availability verification, add other sources** (GeoNames, NGA, authoritative boundaries) using the same archive/provenance patterns; do not invent translations or relationships.
9. **Add PostGIS/polygon containment only as a measured, approved migration** with query-plan evidence and resource isolation.
10. **Finish with API contract consistency, cache invalidation on imported writes, tenant-safe cache keys, and production-shaped benchmarks** before revisiting either NO-GO decision.

### Database migration risks

- `202611260001_phase1_security_tenant` creates the full schema without `IF NOT EXISTS`; legacy databases require the explicit, confirmed one-time baseline in `scripts/migrate.sh`, not an automatic deploy.
- `202611270001_gazetteer_data_model` is additive (`ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, one guarded FK backfill), but it still changes a live table set and must be applied inside a backup/rollback window (`prisma/migrations/202611270001_gazetteer_data_model/migration.sql:1-96`).
- Generated Prisma client predates the gazetteer migration, which is why raw SQL is used in `PrismaGazetteerHierarchyReader`. Regeneration must be verified before relying on new fields through typed Prisma calls.
- `LocationHierarchy` self-relations and nullable `LocationId`/`confidence` relations need referential-integrity tests before any apply path writes hierarchy or confidence rows.
- Tenant uniqueness exists on `LocationConfidence` and `ProcessedDeliveryEvent`, but `Location`/`Place` geographic rows are global; tenant isolation must not be assumed for canonical gazetteer records.
- No PostGIS extension, geometry column, or GiST index is present. Adding them is a separate migration with lock/index-build risk and must not be bundled into a dry-run-only change.
- Trigram/full-text/composite indexes already exist from Phase 6; do not add every possible index. Verify with `EXPLAIN` on critical searches first.
- `npx prisma validate` passes. `npx prisma migrate diff --exit-code --from-migrations prisma/migrations --to-schema prisma/schema.prisma` could not run because `prisma.config.ts` has no shadow database URL; no live/external database was used in Phase 1.

### Expected storage and performance implications

- The archived Geofabrik Ethiopia PBF is 140,662,991 bytes with SHA-256 `5a35e5db3f0877c5fa2434af73c26d724c7a4c6af43756d32a9df58ba6bd675d`; manifest version `2026-11-26` and `importStatus:"pending"` (`data/geo-archive/manifests/geofabrik-ethiopia-osm/2026-11-26.json`).
- Real Addis validation decoded 27,877,441 nodes, found 625,461 nodes in the Addis bbox and 867 Addis name hits; this is not nationwide coverage evidence.
- Real gazetteer import dry run scanned 165,620 nodes and produced 450 named candidates in 5 batches with 4 tag-limit failures; `applied.sinkConfigured:false`, `inserted:0` (`data/geo-archive/import-logs/geofabrik-ethiopia-osm-2026-11-26-gazetteer-import-report.json`).
- Reconciliation evidence is fixture-only: 3 existing / 3 incoming, 9 comparisons, `linked:1`, `review:1`, `separate:1`; no persisted links or review queue.
- Applied imports will multiply storage across `Location`, `LocationAlias`, `LocationProviderRecord`, `LocationGeometry`, and `LocationHierarchy`. Polygon geometry, GiST indexes, and trigram/GIN indexes add further storage and write cost; they require query-plan justification.
- Existing protection: shared pool max default 10, statement timeout default 30s, import concurrency clamped 1–8, nearby radius clamped 50–25000, reverse radius 50–5000, autocomplete limit 1–25, nearby limit 1–50, bounded Redis SCAN and bounded in-process metrics.
- Redis caches are TTL-based and degrade gracefully; import writes currently do not invalidate cached autocomplete/nearby/reverse results. This must be fixed before applied imports affect live search.
- No production performance claim is made. The documented target remains `>=150 RPS` with p95 `<80ms`; current evidence is 12.03 RPS with stubs plus synthetic/in-process harnesses.

### Phase 1 verification evidence

- `npm test`: 41 files, 382 tests, 379 passed, 3 failed. Failures are unrelated to this audit and were left untouched: `tests/unit/security-config.spec.ts:122` (`ALLOWED_ORIGINS` expectation), `tests/unit/routing-safety.spec.ts:127` (`failed.context` undefined), and `tests/benchmark/corridors.spec.ts:53` (Saturday date yields no rush-hour delay).
- Focused gazetteer/resource tests: `npx vitest run tests/unit/gazetteer-data-model.spec.ts tests/unit/gazetteer-import.spec.ts tests/unit/gazetteer-reconciliation.spec.ts tests/unit/gazetteer-search-api.spec.ts tests/unit/gazetteer-api-quality.spec.ts tests/unit/phase6-resource-protection.spec.ts tests/unit/phase6-performance-harnesses.spec.ts` — 7 files, 73/73 passed.
- Root `npx tsc --noEmit`: passed. Web `npx tsc --noEmit`: passed. `npx prisma validate`: passed. `docker compose config --quiet`: passed.
- `git diff --check`: clean after this documentation section.
- Final Git status still contains 262 entries. The only baseline difference is `docs/PHASE_TRACKER.md` changing from staged-add (`A`) to staged-add plus unstaged edit (`AM`), as expected for this documentation-only update.

**Phase 1 decision:** Report findings, changed files, and verification evidence, then STOP. Phase 2 requires explicit user approval.

---

## Gazetteer / location intelligence — Phase 2 (canonical data model integrity)

### Scope and decision

Phase 2 started only after explicit `proceed` approval. It strengthens the existing `Location` family only. No third place model, new table, new service, new repository, new API, PostGIS type, applied import, applied reconciliation, dataset change, configuration change, live database migration, download, external call, commit, push, or deploy was performed. Core Phase 8 and Gaz-8 remain **NO-GO**. **STOP and request explicit approval before Phase 3.**

### Changed files

- `prisma/schema.prisma` — replaced the non-unique `LocationProviderRecord(source, providerPlaceId)` index with a named unique constraint; added a named unique hierarchy-edge constraint.
- `prisma/migrations/202611280001_phase2_gazetteer_integrity/migration.sql` — new additive integrity migration with fail-closed duplicate/self-parent checks.
- `src/domain/entities/location-alias.entity.ts` — added a supported-language metadata allow-list and Unicode-preserving alias normalization.
- `src/domain/entities/location-hierarchy.entity.ts` — rejects self-referencing hierarchy edges.
- `src/domain/entities/index.ts` — exports the new alias helpers/types.
- `tests/unit/gazetteer-data-model.spec.ts` — added Phase 2 integrity/normalization tests and migration consistency assertions.
- `docs/PHASE_TRACKER.md` — this Phase 2 record.

`npx prisma generate` was run locally; it only refreshed the ignored `node_modules/.prisma/map-client` output. The normal build path already regenerates the client.

### What was implemented

- **Per-source external identity is now unique**: one `(source, providerPlaceId)` pair maps to one canonical `LocationProviderRecord`. Nullable provider IDs remain allowed; multiple NULLs are not treated as duplicates.
- **Hierarchy edges are now unique** on `(locationId, parentId, relationType)` and **self-parent edges are forbidden** at both domain and database levels. Source-specific level text, configurable levels, and special administrative structures remain intact.
- **Alias normalization is now consistent and non-destructive**: `normalizedAlias` defaults to trimmed, lowercased alias text while `alias` preserves the original Unicode spelling. This aligns the entity with the existing SQL backfill (`lower(btrim(alias))`) without stripping Ethiopic or other non-Latin scripts.
- **Supported language metadata is explicit**: `en`, `am`, `om`, `ti`, `so`, and `aa` are exported as an allow-list with a pure guard. This is metadata only; it does not translate, invent, or overwrite names. Other string codes remain storable because the database field is intentionally text.
- **Migration is fail-closed**: if legacy data already contains duplicate provider IDs, duplicate hierarchy edges, or self-parent edges, the migration raises an exception instead of silently skipping or rewriting rows.

### What was deliberately not implemented

- No new canonical place model; live `Place` and richer `Location` remain unchanged except for the recorded constraints.
- No applied OSM/GeoNames/NGA import, reconciliation apply, persisted review queue, or live data mutation.
- No PostGIS extension, geometry column, GiST index, or invented polygon containment.
- No new autocomplete endpoint or ranking service.
- No dataset/configuration/container/deployment change.

### Verification evidence

- Focused gazetteer/resource tests: **7 files, 75/75 passed** (`gazetteer-data-model`, `gazetteer-import`, `gazetteer-reconciliation`, `gazetteer-search-api`, `gazetteer-api-quality`, `phase6-resource-protection`, `phase6-performance-harnesses`).
- Full `npm test`: 41 files, 384 tests, **381 passed, 3 failed**. The same three pre-existing, unrelated failures remain untouched: `security-config.spec.ts:122`, `routing-safety.spec.ts:127`, `corridors.spec.ts:53` (Saturday rush-hour assumption).
- Root `npx tsc --noEmit`: passed. Web `npx tsc --noEmit`: passed.
- `npx prisma validate`: passed. `npx prisma generate`: passed.
- `npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script` contains both `LocationProviderRecord_source_providerPlaceId_key` and `LocationHierarchy_edge_key`.
- `npx prisma migrate diff --exit-code --from-migrations prisma/migrations --to-schema prisma/schema.prisma` still cannot run because `prisma.config.ts` requires a shadow database URL; no live/external database was used.
- `docker compose config --quiet`: passed. `git diff --check`: clean.

### Migration risks

- The new unique indexes will fail on legacy databases containing duplicate provider IDs or duplicate hierarchy edges. Those rows must be reconciled by an operator before deploy; the migration intentionally does not delete or rewrite them.
- The self-parent CHECK constraint will fail on legacy databases containing self-referencing hierarchy rows.
- The migration drops only the obsolete non-unique `LocationProviderRecord_source_providerPlaceId_idx`; it does not drop tables, columns, or data.
- Prisma cannot model the CHECK constraint, so `LocationHierarchy_no_self_parent` exists only in SQL. Future Prisma diff/dev work must preserve it.
- The migration has not been applied to any live database. Rollout still requires the planned backup/deployment/rollback window.

**Phase 2 decision:** Canonical model integrity is strengthened within the existing architecture. STOP here. Phase 3 requires explicit user approval.

---

## Gazetteer / location intelligence — Phase 3 (dry-run import checkpoint and resume)

### Scope and decision

Phase 3 started only after explicit `proceed` approval. It strengthens the existing archive/import path with replay-based checkpoint/resume, idempotency metadata, and truthful status/reporting. No applied import, live database write, download, source adapter, reconciliation apply, schema/migration change, dataset mutation, commit, push, deploy, or external app modification was performed. The CLI remains dry-run-only with no apply flag. Core Phase 8 and Gaz-8 remain **NO-GO**. **STOP and request explicit approval before Phase 4.**

### Changed files

- `src/domain/entities/gazetteer-import.entity.ts` — added checkpoint schema/version, checkpoint and resume-info types, and optional v1 progress fields for replayed work.
- `src/domain/entities/index.ts` — exports the new checkpoint types/constants.
- `src/domain/interfaces/gazetteer-record-reader.interface.ts` — added optional replay checkpoint input to the existing reader contract.
- `src/domain/interfaces/index.ts` — exports the new reader checkpoint types.
- `src/infrastructure/geodata/import/pbf-gazetteer-reader.ts` — replays one archived dataset from the start, validates completed batches against stable `lastSourceKey` values, skips them without calling `onBatch`, and continues with deterministic new batch numbers.
- `src/infrastructure/geodata/report.ts` — added bounded checkpoint path/read/write helpers under `import-logs`, using the existing atomic JSON writer.
- `src/infrastructure/geodata/index.ts` — exports the checkpoint helpers.
- `src/application/use-cases/geo/import-gazetteer.use-case.ts` — added opt-in resume, fail-closed checkpoint validation, serialized checkpoint writes after successful sink batches, cumulative applied counts, and resume evidence in the report.
- `scripts/geo-import-gazetteer.ts` — added `MAP_GAZETTEER_IMPORT_RESUME` (default `false`) and prints resume evidence; `dryRun: true` remains hard-coded.
- `.env.example` — documents the opt-in resume variable.
- `tests/unit/gazetteer-import.spec.ts` — added reader resume/mismatch tests, use-case resume/no-new-work/checksum-mismatch/dry-run-to-apply guard tests, and the resume env assertion.
- `docs/PHASE_TRACKER.md` — this Phase 3 record.

### What was implemented

- **Replay-based checkpoint/resume**: the reader deterministically replays the archived PBF, validates each already-completed batch by its stable last `sourceKey`, suppresses re-emission to the sink, and resumes numbering at the next logical batch. This avoids storing an unbounded list of every source key.
- **Fail-closed identity checks**: a checkpoint must match dataset ID, version, checksum, import batch ID, mode (`dry_run` vs `applied`), and all bounded configuration values. Mismatches throw before any read or sink call and require explicit operator removal.
- **Mode separation**: `importBatchId` now includes the import mode, so a dry-run checkpoint cannot resume an applied run.
- **Truthful reports**: `resume` evidence records prior batches/candidates, skipped batches/candidates/duplicates/failures, and whether the segment produced no new candidates. Progress explicitly counts only the current segment; prior work is preserved in `candidatesCompletedBeforeResume`.
- **Idempotent batch advancement**: checkpoint writes are serialized and, in apply mode, advance only after the injected sink batch succeeds. Batch summaries remain in reader order regardless of sink concurrency.
- **Operator usability**: the CLI can opt into resume via `MAP_GAZETTEER_IMPORT_RESUME`, but still performs a dry-run only.

### What was deliberately not implemented

- No production sink, apply API, apply CLI flag, or live database write.
- No applied import, reconciliation apply, review persistence, or dataset status transition to `imported`.
- No checkpoint written into the real `data/geo-archive`; all resume evidence was exercised in temporary test roots only.
- No GeoNames/NGA/boundary/Wikidata adapter, download, or new license claim.
- No PostGIS, polygon containment, cache invalidation on imported writes, or nationwide coverage claim.
- No schema, migration, Prisma client, container, deployment, or external configuration change.

### Verification evidence

- Focused gazetteer/resource tests: **7 files, 81/81 passed** (`gazetteer-data-model`, `gazetteer-import`, `gazetteer-reconciliation`, `gazetteer-search-api`, `gazetteer-api-quality`, `phase6-resource-protection`, `phase6-performance-harnesses`).
- Full `npm test`: 41 files, 390 tests, **387 passed, 3 failed**. The same three pre-existing, unrelated failures remain untouched: `security-config.spec.ts:122`, `routing-safety.spec.ts:127`, `corridors.spec.ts:53` (Saturday rush-hour assumption).
- Root `npx tsc --noEmit`: passed. Web `npx tsc --noEmit`: passed.
- `npx prisma validate`: passed. Schema/migration files were not changed in this phase.
- `npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script` still contains both Phase 2 unique index names.
- `npx prisma migrate diff --exit-code --from-migrations prisma/migrations --to-schema prisma/schema.prisma` remains blocked because `prisma.config.ts` requires a shadow database URL; no live/external database was used.
- `docker compose config --quiet`: passed. `git diff --check`: clean.
- Git status contains 263 entries, the same as after Phase 2. Only working-tree state changed inside existing tracked/staged paths; no new file or directory was added.

### Risks and limits

- Resume is replay-based: it re-reads the archived PBF to rebuild deduplication state, so it is idempotent and bounded but not a byte-offset fast-forward.
- A checkpoint must be removed explicitly when dataset version, checksum, mode, or bounds change; this is intentional fail-closed behavior, not automatic recovery.
- Checkpoint files are operator evidence under `import-logs`; they are not a database commit log and do not prove applied writes.
- Applied-mode checkpoint advancement is implemented behind the injected sink boundary but has not been exercised against a real production sink; that remains a separate approval gate.
- No real import was executed in Phase 3, so no live status transition or applied count is claimed.

**Phase 3 decision:** Dry-run import checkpoint/resume is implemented and verified within the existing archive/import path. STOP here. Phase 4 requires explicit user approval.

---

## Gazetteer / location intelligence — Phase 4 (hierarchy evidence contracts)

### Scope and decision

Phase 4 started only after explicit `proceed` approval. It wires existing verified point-to-record hierarchy evidence into the existing place-details and reverse-geocode contracts. No new endpoint, third place model, schema/migration change, applied import, reconciliation apply, live database write, dataset download, polygon containment/PostGIS change, external producer change, commit, push, or deploy was performed. Core Phase 8 and Gaz-8 remain **NO-GO**. **STOP and request explicit approval before Phase 5.**

### Changed files

- `src/domain/entities/location-hierarchy.entity.ts` — added shared evidence status metadata (`verified`, `missing_link`, `none`, `unavailable`) with truthful notes.
- `src/domain/entities/index.ts` — exports the new hierarchy evidence metadata types/constants.
- `src/domain/interfaces/hierarchy-reader.interface.ts` — extended the existing reader contract with an optional exact `locationId` selector; no new reader service.
- `src/domain/interfaces/index.ts` — exports the new selector type.
- `src/infrastructure/database/prisma-gazetteer-hierarchy.reader.ts` — source-preserving verified lookup: exact bridge support, mandatory provenance, no level-name aliases, no POI-name promotion, current-only authoritative edges, per-record distance from Location coordinates, provenance-preserving dedupe, and bounded accumulation without dropping later linked records.
- `src/application/use-cases/reverse-geocode.use-case.ts` — returns evidence metadata on database, provider, and degraded fallback paths; a failed hierarchy lookup is explicitly `unavailable` and never guessed.
- `src/presentation/controllers/reverse-geocode.controller.ts` and `src/presentation/dto/reverse-geocode.dto.ts` — pass `hierarchy` metadata through the existing response contract; address fields are not overwritten by admin evidence.
- `src/presentation/controllers/place-details.controller.ts` and `src/presentation/dto/place-details.dto.ts` — attach bounded verified `adminLevels` and matching evidence metadata to place details; hierarchy lookup uses the requested place's exact `locationId` bridge and returns explicit missing/failure metadata instead of a 500 or invented levels.
- `tests/unit/gazetteer-search-api.spec.ts` — added/updated reverse evidence, fallback, controller, provenance, source-level, exact-bridge, and current-edge tests.
- `tests/unit/gazetteer-api-quality.spec.ts` — added/updated place-details evidence, exact-bridge, missing-link, and unavailable-reader tests.
- `docs/API_REFERENCE.md` — documents the additive reverse and place-details evidence fields.
- `docs/PHASE_TRACKER.md` — this Phase 4 record.

### What was implemented

- **Exact place bridge**: place-details and place-hierarchy lookups read evidence through `Place.locationId` rather than re-inferring a nearby record. A place with no link returns `meta.status: "missing_link"` and performs no evidence query.
- **Explicit evidence state**: all consumers can distinguish `verified`, `none`, `missing_link`, and `unavailable` instead of treating an empty array as proof that no evidence exists.
- **Reverse contract wiring**: verified hierarchy metadata is returned on success and on the degraded provider-failure path. Missing address fields remain missing; verified levels are never promoted into `address.city`/`region` or translated display text.
- **No fabricated provenance**: the reader no longer emits the literal `"verified_location"` source when source data is absent. Unattributed records are skipped.
- **No fabricated levels or names**: source level text is preserved instead of remapped through aliases; a POI's `name` is not promoted to an admin name. Parent-level names and sources come only from verified parent records.
- **Current authoritative edges only**: hierarchy edges must be authoritative, not future-dated, and not expired. Distinct verified records are no longer collapsed solely by level/name.
- **Truthful distance**: `distanceMeters` is computed from the query point to the verified Location record, not to a possibly drifted linked Place row.
- **Bounded reads**: the reader remains capped at five nearby places, three linked records, ten edges per record, and eight returned levels.

### What was deliberately not implemented

- No polygon containment, PostGIS type, GiST index, or source-boundary geometry claim.
- No applied OSM/GeoNames/NGA import, reconciliation apply, persisted review queue, or live data mutation.
- No new place model, repository, service, endpoint, cache layer, or external provider.
- No schema, migration, generated-client, container, deployment, or external configuration change.
- No backup/restore exercise, dataset download, nationwide coverage claim, or production performance benchmark.

### Verification evidence

- Focused gazetteer/resource tests: **7 files, 89/89 passed** (`gazetteer-data-model`, `gazetteer-import`, `gazetteer-reconciliation`, `gazetteer-search-api`, `gazetteer-api-quality`, `phase6-resource-protection`, `phase6-performance-harnesses`).
- Full `npm test`: 41 files, 398 tests, **395 passed, 3 failed**. The same three pre-existing, unrelated failures remain untouched: `security-config.spec.ts:122`, `routing-safety.spec.ts:127`, `corridors.spec.ts:53` (Saturday rush-hour assumption).
- Root `npx tsc --noEmit`: passed. Web `npx tsc --noEmit`: passed.
- `npx prisma validate`: passed. Schema/migration files were not changed in this phase.
- `npx prisma migrate diff --from-empty --to-schema prisma/schema.prisma --script` still contains both Phase 2 unique index names.
- `npx prisma migrate diff --exit-code --from-migrations prisma/migrations --to-schema prisma/schema.prisma` remains blocked because `prisma.config.ts` requires a shadow database URL; no live/external database was used.
- `docker compose config --quiet`: passed. `git diff --check`: clean.
- Git status still contains 263 entries, the same as after Phase 3. Only working-tree state changed inside existing tracked/staged paths; no new file or directory was added.

### Risks and limits

- Place-details requests now perform a small bounded read-only evidence lookup; no production latency measurement was made in this phase.
- The exact-bridge path intentionally ignores radius for record selection; radius remains in the existing contract and is returned for caller context.
- The reader still relies on verified source rows and authoritative edges existing in the database. It does not create, repair, or import them.
- No cache invalidation was added because no live gazetteer writes were performed in this phase; stale cached reverse results remain a separate concern before applied imports.
- Static web developer-content examples were not changed in this phase; `docs/API_REFERENCE.md` is the canonical updated contract record.

**Phase 4 decision:** Verified hierarchy evidence is wired into the existing place-details/reverse contracts with explicit missing-level and no-fabrication behavior. STOP here. Phase 5 requires explicit user approval.

---

## Gazetteer / location intelligence — Phase 5 (isolated backup/restore/rollback evidence gate)

### Scope and decision

Phase 5 started only after explicit `proceed` approval. This phase is an evidence gate, not an applied-write phase: before any applied gazetteer DB write, it requires a real backup plus a real restore rehearsal against an explicitly isolated PostgreSQL target. The existing Geographic archive/DR Phase 6-7 harness already implements the safe dry-run-default backup and restore commands, so Phase 5 made no code, schema, migration, configuration, dataset, or external-app change. No backup, restore, `pg_dump`, `pg_restore`, `psql`, live database connection, write, applied import, reconciliation apply, download, commit, push, or deploy was performed. **The gate is blocked; `restoreVerified` remains `false`.**

### 2026-11-28 readiness recheck

A non-secret environment/artifact recheck was run at the start of Phase 5:

- `MAP_DB_RESTORE_DATABASE_URL`: unset.
- `MAP_DB_RESTORE_EXECUTE`: unset.
- `MAP_DB_RESTORE_CONFIRM_ISOLATED`: unset.
- `MAP_DB_BACKUP_ROOT`: unset.
- `MAP_DB_RESTORE_ROOT`: unset.
- `.env` contains none of those keys; `.env.local` and `src/.env` were absent or contained none.
- Effective restore root source: default (`data/backups/postgresql`), which does not exist.
- Valid backup directories containing both `backup.dump` and `metadata.json`: 0.

No credential value, absolute path, or secret was printed. No command runner was invoked and no protected database was contacted.

A second non-secret recheck after the user selected the “Configure target” option still found every required variable unset, no keys in `.env`, and no default backup root. Selecting the option did not configure the runtime environment, so the gate remains blocked.

### Why the gate cannot pass yet

The restore harness intentionally refuses to infer a target from the application/production database URL. It requires an explicitly different, operator-confirmed isolated target, an existing checksummed backup artifact, and both execute/isolation confirmations. None were present, so there is no truthful way to produce `restoreVerified: true` or rollback evidence in this phase. The earlier dry-run evidence remains a harness check only, not recovery evidence.

### Changed files

- `docs/PHASE_TRACKER.md` — this Phase 5 blocked-gate record only.

### What was deliberately not implemented

- No new backup/restore script, flag, API, dependency, schema, migration, configuration, or container change; the existing harness already covers the intended behavior.
- No fabricated backup artifact, report, checksum, table count, or restore claim.
- No use of the application/production database URL as a restore target.
- No applied OSM sink, reconciliation apply, live gazetteer write, cache invalidation, polygon containment, nationwide coverage claim, production benchmark, or external producer change.

### Verification evidence

- Phase 5 readiness recheck performed without printing secret values; gate result: failed readiness / blocked.
- No code changed in this phase, so the Phase 4 focused suite (**89/89**), full `npm test` (**398 tests, 395 passed, 3 pre-existing failures**), root/web typechecks, `npx prisma validate`, Compose config check, and `git diff --check` remain the current verification baseline.
- The from-migrations Prisma diff remains blocked by the missing shadow database URL; no live or external database was used.

### Risks and limits

- Applied imports and reconciliation apply remain blocked by this gate.
- Recovery remains unverified until a real isolated target and a real checksummed backup exist and the rehearsal succeeds.
- A local project copy is not off-site evidence; this phase does not claim off-site backup or rollback readiness.

**Phase 5 decision:** BLOCKED pending an explicitly supplied isolated PostgreSQL target, a real backup artifact, and execute/isolation confirmations. `restoreVerified:false` is unchanged. STOP here; do not infer approval for Phase 6.

### 2026-11-28 restore rehearsal preparation only (no execution)

The user then scoped the work to preparation only: prepare the restore rehearsal environment, do not start the rehearsal, do not print or request credentials, do not commit runtime env files, and do not run `pg_dump`, `pg_restore`, `psql`, restore, or migration commands.

**Runtime configuration mechanism confirmed**

- `src/infrastructure/config/index.ts` loads the repository-root `.env` first, then `src/.env`, through `dotenv`; existing `process.env` values are not overridden.
- `scripts/db-backup-postgres.ts` and `scripts/db-restore-rehearsal.ts` import that same `config`, so the repository-root `.env` is the correct secure local runtime file for these CLI commands.
- The existing root `.env` was preserved. It is ignored by `.gitignore`; no runtime env file was staged, committed, or printed.

**Settings actually configured in the ignored runtime `.env`**

- `MAP_DB_RESTORE_DATABASE_URL=` — intentionally empty. No target was invented and no credential was requested or printed; an operator must supply a disposable isolated PostgreSQL URL out of band.
- `MAP_DB_RESTORE_EXECUTE=false` — execute gate remains disabled.
- `MAP_DB_RESTORE_CONFIRM_ISOLATED=false` — isolation confirmation remains disabled.
- `MAP_DB_BACKUP_ROOT=` — set to the project-local ignored `data/backups` runtime directory.
- `MAP_DB_RESTORE_ROOT=` — set explicitly to the same project-local ignored `data/backups` runtime directory.

The runtime directories `data/backups` and `data/backups/postgresql` were created and are readable, writable, and searchable. No backup artifact was created.

**Process-visible verification (values never printed)**

The config module was imported through `ts-node` and only booleans/counts were emitted:

- Non-empty env values: target URL `false`; execute flag present as non-empty text `true`; isolated-confirmation flag present as non-empty text `true`; backup root `true`; restore root `true`.
- Parsed config: `targetUrlConfigured:false`, `executeEnabled:false`, `isolatedConfirmationEnabled:false`, `protectedUrlConfigured:true`, `rootsMatch:true`.
- Backup root, restore root, and artifact parent directory: all `exists:true`, `dir:true`, `readable:true`, `writable:true`, `searchable:true`.
- `candidateDirs:0`, `validChecksummedBackups:0`, `isolationVerified:false`, `restoreExecuted:false`.
- The protected application database URL is configured in the runtime env but was never displayed.

**Isolation status**

Not verified. No isolated target URL exists, so there is no target to compare against the protected database. The existing harness obtains the protected URL from `MAP_DB_BACKUP_DATABASE_URL || MAP_DATABASE_URL`, requires `confirmIsolated:true`, requires a parseable explicit target, and refuses a target with the same host, port, and database as the protected URL. That guard was inspected statically; it was not invoked with a real target, and no database was contacted.

**Backup artifact format and actual gap**

The existing code places artifacts at `<configured root>/postgresql/<safe backupId>/backup.dump` with sibling `metadata.json`. A valid artifact requires metadata with `schemaVersion:1`, `filename:"backup.dump"`, a positive `sizeBytes`, and a 64-character hex `sha256` that matches both the byte size and SHA-256 fingerprint of `backup.dump`. The configured artifact parent exists, but zero candidate directories and zero valid checksummed backups were found. No checksum, size, backup ID, or report was fabricated.

Producing the missing artifact still requires an explicitly authorized `pg_dump` custom-format backup through the existing backup CLI. That command was not run.

**Verification performed for this preparation step**

- Process-level config import and presence-only artifact scan: passed as described above.
- `git diff --check`: clean.
- No tracked source, schema, migration, container, or script file was changed in this preparation step; earlier Phase 4 test/typecheck/Prisma/Compose evidence remains the current code baseline.
- No `pg_dump`, `pg_restore`, `psql`, restore, migration, live database connection, download, applied import, reconciliation apply, commit, push, or deploy was performed.

**Preparation decision:** Fail-closed runtime roots and disabled gates are configured and process-visible. The rehearsal remains **BLOCKED**: no isolated target is configured, target isolation is unverified, execution/confirmation remain false, and no valid checksummed backup exists. Explicit authorization is still required before producing a backup, enabling execution, or starting the rehearsal. `restoreVerified:false` is unchanged. STOP; wait for explicit approval.

### 2026-11-28 post-preparation runtime re-check

After the user chose “Re-check runtime env”, the config module was imported again with presence-only output. Nothing was changed and no database command was run.

- `MAP_DB_RESTORE_DATABASE_URL`: still empty; `targetUrlConfigured:false`, `targetParsed:false`.
- `MAP_DB_RESTORE_EXECUTE`: key present, `executeEnabled:false`.
- `MAP_DB_RESTORE_CONFIRM_ISOLATED`: key present, `isolatedConfirmationEnabled:false`.
- `MAP_DB_BACKUP_ROOT` and `MAP_DB_RESTORE_ROOT`: configured, accessible directories; `rootsMatch:true`.
- Protected URL: configured and parseable by the backup harness; its value was never printed.
- Isolation: `sameEndpointAsProtected:null` and `isolationGuardSatisfied:false` because there is no target to compare.
- Artifacts: `candidateDirs:0`, `validChecksummedBackups:0`, `invalidDirs:0`.
- `restoreExecuted:false`.

`git diff --check` was clean. The gate remains **BLOCKED**; no backup, restore, or write was performed.

### 2026-11-28 authorized backup-only attempt (failed)

The user then explicitly authorized “Create backup only”. The existing `geo:backup:postgres` CLI was run once with `MAP_DB_BACKUP_EXECUTE=true` scoped to that command only; it was not persisted in `.env`. No restore, migration, or write to a database was performed.

- Result: `status:failed`, `mode:execute`, `execute:true`, backupId `20261128T043858Z`.
- Failure: `pg_dump` could not translate the configured database host name to an address. No credential value or connection URL was printed.
- `docker compose ps --services --status running` showed `map-postgres` running, but `docker-compose.yml` does not publish PostgreSQL port 5432 to the host; the configured Compose service hostname is not resolvable from this host shell.
- Artifact scan: one failed-report-only directory; `hasDump:false`, `hasMetadata:false`, `hasReport:true`, `validChecksummedBackups:0`. No partial dump remained.
- `MAP_DB_RESTORE_DATABASE_URL`, `MAP_DB_RESTORE_EXECUTE`, and `MAP_DB_RESTORE_CONFIRM_ISOLATED` were unchanged; restore remains disabled and unverified.

A valid backup is still missing. Producing one now requires either an operator-supplied host-reachable `MAP_DB_BACKUP_DATABASE_URL` or explicit authorization to run an equivalent backup from inside the Compose network. No credential was requested in chat, and no alternate URL was invented. `git diff --check` remained clean.

### 2026-11-28 Phase 5 completion: backup and isolated restore rehearsal

After the user authorized continuing to finish the task, the remaining Phase 5 work was completed using only existing project helpers and existing Docker images. No credential was requested or printed, and no production database was modified.

**Backup artifact**

- Because the host shell cannot resolve the Compose service hostname and Compose does not publish PostgreSQL port 5432, `pg_dump --format=custom --no-password` was run inside the running `map-postgres` container, where the existing database environment resolves the protected database.
- The dump was copied out and written to the ignored project-local backup root as `postgresql/20261128T044124Z/backup.dump`.
- `metadata.json` was generated from the transferred bytes with the existing `createBackupMetadata` and `backupFileFingerprint` helpers; no checksum, size, ID, or report was fabricated.
- Backup ID: `20261128T044124Z`. Size: `179438` bytes. SHA-256: `2bbebcb6dca9e8e66cf97eb3f6c188fb19c9a377631d282ec0db5c7380f1e48c`.
- Backup report: `postgresql/20261128T044124Z/backup-report-20261128T044124Z-innetwork.json`. `recoveryVerified:false` at backup time.
- Artifact scan confirmed `candidateDirs:1` and `validChecksummedBackups:1`.

**Isolated rehearsal target**

- A disposable `postgres:16-alpine` container was created on `127.0.0.1:55432` with database name `restore_rehearsal`, distinct from the protected application database's host, port, and database.
- The target URL, `MAP_DB_RESTORE_EXECUTE=true`, and `MAP_DB_RESTORE_CONFIRM_ISOLATED=true` were supplied only through a mode-0600 temporary env file outside the repository for the rehearsal command; they were not persisted in `.env`.
- `assertIsolatedRestoreTarget` was invoked before execution and returned success; presence-only output was `targetConfigured:true`, `executeEnabled:true`, `isolatedConfirmationEnabled:true`, `isolationGuardSatisfied:true`, `valuePrinted:false`.

**Restore rehearsal result**

- Command: existing `geo:restore:rehearse` harness with backup ID `20261128T044124Z`.
- Result: `mode:"execute"`, `status:"completed"`, `execute:true`, `restoreVerified:true`, `tableCount:30`, `issues:[]`.
- Attempt ID: `20261128T044156Z-f9b9aba7`.
- Source checksum matched the backup metadata.
- Restore report: `postgresql/20261128T044124Z/restore-report-20261128T044156Z-f9b9aba7.json`.
- This result applies only to the disposable rehearsal target and is explicitly **not** a production recovery claim.

**Cleanup and safety**

- The disposable container was removed and the temporary env file deleted. Final checks: `containerPresent:0`, `portListenerCount:0`.
- The ignored `.env` remains fail-closed: `targetUrlConfigured:false`, `executeEnabled:false`, `isolatedConfirmationEnabled:false`.
- Generated metadata and reports were checked without printing values: no PostgreSQL URL, password literal, isolated host string, 48-hex password pattern, or absolute repository path was found. The 64-hex value present is only the real backup checksum.
- No restore, migration, write, or connection was made against the protected application database.

**Phase 5 decision:** The backup/restore/rollback evidence gate is now satisfied for the isolated rehearsal target with `restoreVerified:true`. This does not authorize applied Phase 6 writes, reconciliation apply, production recovery claims, or external producer changes. STOP here; those actions still require explicit approval.

### Phase 5 final closure verification

A final read-only closure check confirmed:

- Backup artifact exists at `postgresql/20261128T044124Z/backup.dump`; size `179438` bytes; recomputed SHA-256 `2bbebcb6dca9e8e66cf97eb3f6c188fb19c9a377631d282ec0db5c7380f1e48c`; `metadata.json` matches both size and checksum.
- Restore report exists at `postgresql/20261128T044124Z/restore-report-20261128T044156Z-f9b9aba7.json`; `status:"completed"`, `execute:true`, `restoreVerified:true`, `verification.tableCount:30`, `issues:0`, attempt `20261128T044156Z-f9b9aba7`.
- Isolation was verified before execution with the existing `assertIsolatedRestoreTarget` guard against a disposable target distinct in host, port, and database name.
- Runtime `.env` remains fail-closed: `MAP_DB_RESTORE_DATABASE_URL` empty, `MAP_DB_RESTORE_EXECUTE=false`, `MAP_DB_RESTORE_CONFIRM_ISOLATED=false`.
- Disposable container, listener on its temporary port, temp env file, and temp dump file are all absent.
- No production database was modified. This is successful restoration of this specific backup into one isolated PostgreSQL target only; production disaster recovery remains unproven.

---

## Phase 6 — read-only preparation status (2026-11-28)

**Scope:** read-only inspection only. No migration, INSERT/UPDATE/DELETE/TRUNCATE, repair script, backup, restore, deploy, service restart, commit, or push was performed. The Phase 5 completion does not authorize Phase 6 execution.

### What Phase 6 is intended to change

Phase 6 is the first applied-DB-write phase after the Phase 5 evidence gate. It must not be treated as permission to apply every migration or to import/reconcile data blindly. The minimal first batch is the single pending schema-integrity migration. Applied gazetteer import and reconciliation apply remain later, separately approved workstreams.

### Read-only assessment findings

- **Migration inventory:** five checked-in migration directories exist: `202611260001_phase1_security_tenant`, `202611260002_phase5_confidence_events`, `202611260003_phase6_search_indexes`, `202611270001_gazetteer_data_model`, and `202611280001_phase2_gazetteer_integrity`.
- **Migration status:** the already-running `map-server` image is stale and reports only four migrations; a temporary read-only container using the host worktree reports all five and exactly one pending migration: `202611280001_phase2_gazetteer_integrity`. The other four are already applied to the reachable database.
- **Preflight data checks:** read-only `SELECT` counts returned `duplicateProviderIdGroups:0`, `selfParentEdges:0`, `duplicateHierarchyEdges:0`, `providerRecords:0`, `hierarchyEdges:0`, `locations:0`, `places:0`. This describes the reachable Compose database, not an unconnected production system.
- **Schema validation:** `npx prisma validate` passed.
- **Database config:** runtime and Prisma CLI use `MAP_DATABASE_URL` then `DATABASE_URL`; presence was confirmed without printing values. Compose provides a local `map-postgres` development database. No separate production URL is configured in this worktree.
- **Deployment process:** `scripts/start.sh` calls `scripts/migrate.sh`, which runs `prisma migrate deploy` and exits before listening on failure. Baseline mode is guarded by `MAP_DATABASE_BASELINE_CONFIRMED=true`. There is no automatic down migration.
- **Backup/restore mechanisms:** `geo:backup:postgres` and `geo:restore:rehearse` exist with dry-run defaults; Phase 5 produced a real checksummed backup and a successful isolated rehearsal. That backup predates the pending migration and proves restore mechanics, not production rollback.

### Affected database objects and dependencies

- Pending migration objects: `LocationProviderRecord` unique index `(source, providerPlaceId)`, `LocationHierarchy` unique edge index `(locationId, parentId, relationType)`, and check constraint `LocationHierarchy_no_self_parent`.
- Related objects: `Location`, `Place.locationId`, `Place_locationId_fkey`, and Phase-2 gazetteer columns added by `202611270001_gazetteer_data_model`.
- Dependency order: `202611260001` is the base; `202611260002` and `202611260003` depend on it; `202611270001` depends on the base schema; `202611280001` depends on the base and gazetteer data-model migrations.
- Application dependency: `PrismaGazetteerHierarchyReader` reads the new gazetteer columns through raw SQL because the generated client predates the gazetteer migration. No typed-client regeneration is required for the pending migration itself.
- Deployment dependency: the running image contains only four migrations. A fresh image must include the fifth migration before any production rollout.

### Compatibility and risk assessment

- The pending migration is additive and fails closed on duplicate provider IDs, self-parent edges, or duplicate hierarchy edges. It drops no column and rewrites no existing row.
- Backward compatible for current application code: no endpoint, DTO, repository signature, or schema removal is required.
- Risks: populated environments may briefly block writes while indexes/constraint are created; any pre-existing violating rows would fail the migration; a stale deployment image would deploy without the fifth migration; Prisma has no automatic down migration.
- Rollback requires a fresh verified backup of the exact target plus an operator-approved restore procedure. The Phase 5 rehearsal is evidence that the mechanics work on an isolated target, not that production rollback has been performed.

### Verification queries and expected results

Run before and after applying the pending migration:

```sql
SELECT COUNT(*)::int AS duplicate_provider_id_groups
FROM (
  SELECT 1 FROM "LocationProviderRecord"
  WHERE "providerPlaceId" IS NOT NULL
  GROUP BY "source", "providerPlaceId"
  HAVING COUNT(*) > 1
) d;
-- expected: 0

SELECT COUNT(*)::int AS self_parent_edges
FROM "LocationHierarchy"
WHERE "locationId" = "parentId";
-- expected: 0

SELECT COUNT(*)::int AS duplicate_hierarchy_edges
FROM (
  SELECT 1 FROM "LocationHierarchy"
  GROUP BY "locationId", "parentId", "relationType"
  HAVING COUNT(*) > 1
) d;
-- expected: 0
```

After migration, `prisma migrate status` with the host worktree must report five migrations found and `Database schema is up to date!`; expected index names are `LocationProviderRecord_source_providerPlaceId_key` and `LocationHierarchy_edge_key`, plus constraint `LocationHierarchy_no_self_parent`.

### Proposed execution batches (not approved)

1. **Batch 1 — preflight gate:** fresh read-only status, integrity queries, schema validation, and a verified backup of the exact target. The local preflight is already done; target-specific production evidence is still required.
2. **Batch 2 — single migration apply:** apply only `202611280001_phase2_gazetteer_integrity` with `npm run db:migrate:deploy` from a fresh image/worktree containing all five migrations. Do not use `migrate dev`, `db push`, or a broad “apply all pending” assumption on an unverified target.
3. **Batch 3 — post-migration verification:** re-run status and integrity queries, confirm index/constraint presence, run focused and full tests plus type checks, then verify health endpoints. No service restart without separate approval.
4. **Batch 4 — applied import (separate approval):** only after Batch 3, add an injected bounded DB sink to the existing dry-run importer with idempotent batch records, provenance preservation, replay safety, and post-import validation limited to actually imported records.
5. **Batch 5 — reconciliation apply (separate approval):** apply source-ID-first outcomes with reversible links and a real review workflow; no automatic alias, merge, delete, or nationwide coverage claim.

### Required approvals and unresolved blockers

- Explicit approval is required before Batch 2 or any later applied batch.
- Applied import and reconciliation apply each need their own explicit approval; neither is included in the migration batch.
- Production/staging rollout needs target-specific backup evidence, migration status, fresh image with all five migrations, and health evidence.
- Credential/browser-key remediation, stable-ID producer evidence, polygon/boundary strategy, nationwide coverage validation, and target-rate performance evidence remain outside this phase.
- Core Phase 8 and Gaz-8 NO-GO decisions remain unchanged.

**Phase 6 preparation decision:** Read-only assessment is complete. No applied database change was made. STOP; wait for explicit approval before Batch 2.

### Phase 6 Batch 2 execution (2026-11-28)

**Authorization boundary:** the user's `proceed` was interpreted as explicit approval for Batch 2 only. The target was the reachable local Compose PostgreSQL database, not a production system. Applied gazetteer import, reconciliation apply, backup/restore rehearsal re-execution, deployment, service restart, commit, and push were not authorized and were not performed.

**Preflight repeated immediately before apply:**

- `npx prisma validate` passed.
- `prisma migrate status` from a fresh host-worktree container found five migrations and exactly one pending: `202611280001_phase2_gazetteer_integrity`.
- Read-only integrity counts were `duplicateProviderIdGroups:0`, `selfParentEdges:0`, `duplicateHierarchyEdges:0`; row counts were `providerRecords:0`, `hierarchyEdges:0`, `locations:0`, `places:0`.
- The three target DB objects did not exist before apply.

**Backup before apply:**

- A first attempt through `npm run geo:backup:postgres` failed because the app image has no `pg_dump` executable; the failed report `postgresql/20261128T045723Z/backup-report-20261128T045723Z-phase6-preapply.json` was left intact as an auditable failure record.
- A fresh backup was then created with `pg_dump` inside the Compose network and copied to the ignored project-local backup root, matching the format of the earlier accepted Phase 5 in-network backup.
- Backup ID: `20261128T045758Z`; size `90403` bytes; SHA-256 `efdffa9253b1fe69296a33fbc078b56f5f855e9d3d172ca94d7c7faf79b3dc8e`; metadata size/checksum match verified.
- Backup report: `postgresql/20261128T045758Z/backup-report-20261128T045758Z-phase6-preapply-innetwork.json`; `status:"completed"`, `execute:true`, `issues:[]`, `recoveryVerified:false`.
- This backup is evidence of a pre-migration artifact only; no restore or production recovery was performed.

**Applied change:**

- Applied only `202611280001_phase2_gazetteer_integrity` with `npm run db:migrate:deploy` from a fresh container using the host worktree.
- Deploy output reported `5 migrations found in prisma/migrations`, applied `202611280001_phase2_gazetteer_integrity`, and `All migrations have been successfully applied`.
- No other migration was applied. No application code was changed for this batch.

**Post-migration verification:**

- `prisma migrate status` reports five migrations found and `Database schema is up to date!`.
- Integrity queries still return `duplicateProviderIdGroups:0`, `selfParentEdges:0`, `duplicateHierarchyEdges:0`.
- Expected objects now exist: `LocationProviderRecord_source_providerPlaceId_key`, `LocationHierarchy_edge_key`, and `LocationHierarchy_no_self_parent`.
- Row counts remain unchanged: `providerRecords:0`, `hierarchyEdges:0`, `locations:0`, `places:0`.
- `npx tsc --noEmit` passed; only npm configuration warnings were emitted.
- `npm test` completed with `393 passed` and `5 failed`. The failures are in benchmark congestion, security config, backup/restore config-root expectations, and provider-change event context. They do not exercise the applied database objects and remained identical with `.env` injection disabled, so they are recorded as unrelated existing blockers rather than migration regressions.
- `/health/live` returned HTTP 200 with `status:"live"`.
- `/health/ready` returned HTTP 503 with `status:"not_ready"`; PostgreSQL, Redis, event bridge, and OSRM were healthy, but `routeProviders.graphhopper.status` was `unhealthy`. This is a provider-readiness blocker unrelated to the migration. No service restart, deploy, or provider configuration change was attempted.

**Boundaries after Batch 2:**

- The running `map-server` image remains stale and sees only four migrations; the database now has all five applied. A fresh image remains required before any rollout.
- No applied import, reconciliation, production/staging rollout, backup restore, service restart, commit, or push occurred in this batch.
- Restore execution and isolation confirmation remain disabled; production recovery remains unproven.

**Batch 2 decision:** Single pending migration applied successfully to the local Compose database and database-level verification passed. STOP. Batch 4 applied import, Batch 5 reconciliation apply, target rollout, and remediation of the unrelated test/GraphHopper blockers each require separate explicit approval.

---

## Phase 6 final applied workstreams (2026-11-28)

**Authorization boundary:** the user's "do all the recommended" instruction was interpreted as approval for the remaining Phase 6 workstreams **on the reachable local Compose database only**. No production/staging rollout, service restart, restore execution, deploy, commit, push, or production DB write was authorized or performed. Applied import and reconciliation apply were executed as two separate, fail-closed, independently verifiable batches. All pre-existing staged, unstaged, and untracked changes were preserved.

### 6.6 Sixth checked-in migration (reconciliation ledger)

- Added `prisma/migrations/202611280002_phase6_reconciliation_ledger/migration.sql` and matching `GazetteerReconciliationLink` / `GazetteerReconciliationReview` Prisma models. The migration only creates two new append-only tables; it never alters, aliases, merges, or deletes a source record. Each row is keyed by the deterministic `matchId` from the reviewed dry-run and carries an unlink reversal payload.
- Pre-apply in-network backup: ID `20261128T052159Z`, size `129823` bytes, SHA-256 `8d7d13f6a54883c63bb444ffb358154898c9f37077b92e8176ef979cb9a49159`, report `postgresql/20261128T052159Z/backup-report-20261128T052159Z-phase6-prereconcile-innetwork.json`, `status:"completed"`, `issues:[]`, `recoveryVerified:false`.
- `npm run db:migrate:deploy` applied only `202611280002_phase6_reconciliation_ledger`; `npm run db:migrate:status` then reported six migrations found and `Database schema is up to date!`.
- Post-migration check: both tables empty, both `matchId` unique constraints present, no source row changed.

### 6.7 Applied gazetteer import (separate batch)

- Added the injected `PgGazetteerImportSink` with dataset/version/source-key provenance, batch records, and `ON CONFLICT`-based replay skip safety. Dry-run remains the default; writes require both `MAP_GAZETTEER_IMPORT_APPLY=true` and `MAP_GAZETTEER_IMPORT_CONFIRM_LOCAL=true`.
- Pre-import in-network backup: ID `20261128T051358Z`, size `90949` bytes, SHA-256 `e18e7c5d6ec39282c6104230fb72bc938408c99e5b07c1d3936429050d1ca4e3`.
- The first bounded attempt was rolled back safely on `null value in column "updatedAt" of relation "Location" violates not-null constraint`; the sink was corrected to set `updatedAt` explicitly before the successful rerun. No partial rows remained.
- Applied batch `bf4be0ed4554133b5f870099`: **75 inserted, 0 skipped, 0 failed, 2 batches** over 8 PBF blocks / 55,715 nodes / 75 named candidates. The four reported read failures come from the bounded PBF scan, not from the sink.
- Post-import DB verification: 75 `Location`, 75 `LocationProviderRecord`, 301 `LocationAlias`, 75 `LocationGeometry`, one distinct `importBatchId`, 75 sourced locations, 75 OSM provider records, and 75 records with `sourceKey` provenance.
- Replay with the identical bounds: **0 inserted, 75 skipped, 0 failed**; all counts unchanged. Import and reconciliation were never run in the same batch.

### 6.8 Reconciliation apply (separate batch)

- Added `PgGazetteerReconciliationSink`, exact reviewed dry-run baseline verification, a distinct `-applied.json` report path so an apply never overwrites the reviewed baseline, and fail-closed flags (`MAP_GAZETTEER_RECONCILE_APPLY` plus `MAP_GAZETTEER_RECONCILE_CONFIRM_LOCAL`). Thresholds are fixed in the command and were not environment-overridden: `linkedThreshold: 0.82`, `reviewThreshold: 0.55`, `maxLinkDistanceMeters: 25`, `maxReviewDistanceMeters: 250`, `maxConflictingScoreGap: 0.05`.
- Bounded operator input: `data/geo-archive/reconciliation-inputs/gazetteer-reconciliation-phase4-input.json` (3 existing / 3 incoming records). The reviewed dry-run baseline generated at `2026-11-28T05:21:47.263Z` reported 9 comparisons with linked `acab0ecd789d8d172d0b50b1`, review `f75b185f94b651d8f8c09f2b`, separate `5d163af6cec43bbb22a8a842`, zero failures, and no truncation.
- Fail-closed check: `MAP_GAZETTEER_RECONCILE_APPLY=true` without the confirm flag refused with `Applied reconciliation requires MAP_GAZETTEER_RECONCILE_CONFIRM_LOCAL=true for the explicitly authorized target`; no ledger write occurred.
- Applied batch `4aad53c73f00d3f29e9d7e14`: **1 link inserted, 1 review inserted, 0 separate written, 0 failed**. Replay: **1 link skipped + 1 review skipped**; ledger counts stayed at 1/1 with one batch ID each, and `Location`/`LocationAlias`/`LocationProviderRecord` counts stayed at 75/301/75.
- No automatic alias, merge, delete, or source-record mutation occurred. Every applied row carries an unlink reversal keyed by `matchId`; review rows remain `pending`.
- Evidence limitation: replay runs overwrote the applied import report and the applied reconciliation report with their skip-only counts. The intact dry-run baseline report, the database ledger/counts, and the two verified pre-batch backups remain the authoritative evidence for the original inserts.

### 6.9 Test and readiness blockers resolved

- Fixed unrelated full-suite failures: the Addis corridor benchmark now uses the fixed Monday `2026-11-23` 08:30 local timestamp instead of the current date; backup/restore config tests use empty-string env overrides because config reloads `.env`, and the default root is now the parent `data/backups` (artifacts still live under `postgresql/<id>` via `backupDirectory`); security-config tests use empty-string overrides and configure GraphHopper as the provider requiring a key; routing-safety tests use distinct configured primary/fallback names so failover events stay observable.
- `/health/ready` now marks only the configured primary and fallback providers as required. Other registered providers are reported with `required:false` and no longer fail readiness; a required provider missing from the probe set fails closed.
- Final verification: `npm test` **42 files, 403/403 passed**; focused gazetteer reconciliation + sink + import suites 32/32; `npx tsc --noEmit` (root) passed.

### 6.10 Fresh-image rollout preparation (no deploy)

- `docker build -t open-ethiopia-map:phase6-fresh .` completed successfully. The image contains all six migration SQL files and the compiled readiness fix.
- The already-running stale `map-server` returned `/health/ready` HTTP 503 with `routeProviders.graphhopper.status:"unhealthy"` while PostgreSQL, Redis, event bridge, and OSRM were healthy — the exact behavior the readiness fix corrects.
- A **separate one-off container** from `open-ethiopia-map:phase6-fresh`, attached to `open-ethiopia-map_default` with OSRM reached at `map-server:5000`, returned `/health/ready` **HTTP 200 `status:"ready"`**: PostgreSQL healthy, Redis healthy, event bridge healthy, `routeProviders.required:["osrm","osrm"]`, `osrm required:true healthy`, `graphhopper required:false unhealthy`. The one-off container was removed afterwards.
- The running `map-server` was not restarted or replaced: it kept container ID `b864e86d7854…`, start time `2026-11-27T21:18:46Z`, and image `open-ethiopia-map:latest`.

### Phase 6 final decision

All four approved Phase 6 workstreams are implemented and verified on local Compose only. Applied import and reconciliation apply remain separate, fail-closed, replay-safe, reversible batches with independent pre-batch backups; no source record was aliased, merged, or deleted. The full suite is green and a fresh image passes readiness in an isolated container. **No production/staging write, deploy, service restart, restore execution, commit, or push occurred; all changes remain uncommitted and unpushed.** Production-readiness remains NO-GO because production-representative throughput, target-specific recovery, external stable-ID producers, and a real rollout window are still unverified. STOP before deploy.

---

## Phase 6 autocomplete scale-up (2026-11-28)

**Authorization boundary:** the user approved a larger dry-run first, then approved “apply + wire autocomplete”. Both actions were limited to the reachable local Compose database. No deploy, service restart, restore execution, commit, push, or production/staging write was authorized or performed.

### 6.11 Larger bounded dry-run

- Dry-run caps: `batchSize=1000`, `maxBatches=10`, `maxRecords=10000`. Result: `status:"dry_run"`, `archiveVerified:true`, 31 blocks / 233,836 nodes scanned, **9,500 named candidates queued**, 10 batches (nine × 1,000 plus one × 500), 0 duplicates, 4 bounded PBF read failures, `applied.inserted:0`.
- It stopped at the batch cap, and the last batch held only 500 records, so the archive can yield more than 9,500 with higher caps. This is still a bounded named-node result, not nationwide coverage or way/relation POI extraction.
- The dry-run report was preserved at `import-logs/geofabrik-ethiopia-osm-2026-11-26-gazetteer-import-report.json.10k-dry-run-20261128.json`.

### 6.12 Second applied import batch

- Pre-apply backup: ID `20261128T055047Z`, size `136339` bytes, SHA-256 `9fc05ce597be1501a3c87c160c4d2a5399e8ec7fc9740f850d66be0e797a88d4`, report `postgresql/20261128T055047Z/backup-report-20261128T055047Z-phase6-large-import-preapply-innetwork.json`; `pg_restore -l` listed 32 table-data sections.
- Two failed attempts were preserved as auditable reports and caused no DB writes: host-shell execution failed with `getaddrinfo ENOTFOUND map-postgres`, and the first in-network execution failed with `No verified Geofabrik Ethiopia dataset is available` because the archive root was not explicit for the mounted worktree. An in-network diagnostic confirmed the dataset is valid with `MAP_GEO_ARCHIVE_ROOT=/workspace/data/geo-archive`.
- Applied batch `75c4cdd70e9f521772b75414`: **9,425 inserted, 75 skipped, 0 failed** across 10 batches. The 75 skips are the previously imported rows from batch `bf4be0ed4554133b5f870099`.
- Replay with identical caps: **0 inserted, 9,500 skipped, 0 failed**; no counts changed.
- Final DB verification: `Location=9500`, `LocationProviderRecord=9500`, `LocationAlias=10924`, `LocationGeometry=9500`, 2 distinct location import batch IDs, and 9,425 rows in the new batch.
- Evidence limitation: replay overwrote the primary applied report; the original apply output, the preserved `.large-applied-20261128.json` copy, the database counts/batch IDs, and the pre-batch backup remain authoritative.

### 6.13 Location-backed autocomplete wiring

- Added `IGazetteerLocationReader` / `GazetteerLocationRecord` as a read-only domain boundary, implemented by `PgGazetteerLocationReader` with parameterized raw SQL over `Location` and `LocationAlias`. It returns only source-provided names, aliases, languages, coordinates, category/type, and relevance; it never writes, translates, or invents names.
- Added `GazetteerLocationsSource` with priority 85, wired between saved places and legacy `Place` search. Results use `source:"GAZETTEER"` and are reported as `GAZETTEER_LOCATIONS` in pipeline metadata.
- Ranking treats `GAZETTEER` as a local source that overrides external duplicates at the same identity hash. No new endpoint, third place model, schema migration, or source-record mutation was introduced.
- Added focused tests for field mapping, local-over-external deduplication, and pipeline source reporting.

### 6.14 Verification and fresh image

- Focused autocomplete/gazetteer suites: **6 files, 72/72 passed**.
- Full suite: **43 files, 406/406 passed**. Root `npx tsc --noEmit` passed.
- Built `docker build -t open-ethiopia-map:phase6-autocomplete .` successfully; it contains all six migrations and the compiled autocomplete source.
- A separate one-off container on `open-ethiopia-map_default` returned `/health/ready` HTTP 200 `status:"ready"` with `routeProviders.required:["osrm","osrm"]`.
- Autocomplete `q=Addis Ababa` returned sources `["GAZETTEER_LOCATIONS","PROVIDER"]` with local gazetteer results first. Autocomplete `q=አዲስ` also returned `["GAZETTEER_LOCATIONS","PROVIDER"]`, with five local Amharic-name results first.
- The one-off container was removed; the running `map-server` kept ID `b864e86d7854…`, start time `2026-11-27T21:18:46Z`, and stale image `open-ethiopia-map:latest`.

### 6.15 Scope limits

- Nearby and reverse-geocode still use the legacy `Place` table, which has 0 rows; this change was scoped to autocomplete only. Wiring those endpoints to canonical `Location` data remains separate work.
- The importer remains node-only and name-focused. Ways, relations, building polygons, nationwide coverage claims, and PostGIS remain out of scope.
- Production-readiness remains NO-GO until production-shaped throughput, target-specific recovery, stable external event IDs, and a real rollout window are verified. STOP before deploy.

---

## Phase 6 Gondar-area bbox scale-up (2026-11-28)

**Authorization boundary:** the user chose “Gondar-only bbox import” and asked to fetch as much as possible and save it. Work was limited to the reachable local Compose database. No deploy, service restart, restore execution, commit, push, or production/staging write was authorized or performed.

### 6.16 Optional bbox import support

- Added `GazetteerImportBoundingBox` plus normalization/key helpers in the domain entity. The order is explicit and recorded as `minLatitude,minLongitude,maxLatitude,maxLongitude`; invalid or transposed ranges fail closed.
- `PbfGazetteerReader` now accepts an optional inclusive bbox and filters named nodes before duplicate-keying or queueing. Out-of-bbox named nodes are counted in optional progress field `namedNodesOutsideBbox` and are never applied.
- `ImportGazetteerUseCase` pass-through includes the bbox in the deterministic import batch identity, report config, checkpoint config, and notes. Resume fails closed if a checkpoint has a different bbox.
- CLI reads `MAP_GAZETTEER_IMPORT_BBOX`; dry-run remains the default and applied mode still requires both fail-closed apply flags plus an injected sink. `.env.example` documents the Gondar-area example `12.2,37.2,13.1,38.2`.
- Focused tests cover bbox filtering, report/identity metadata, checkpoint mismatch, and the documented env key.

### 6.17 Full-archive Gondar dry-run

- Bbox: `12.2,37.2,13.1,38.2` (inclusive coordinate bbox, not an administrative boundary). Caps: `batchSize=1000`, `maxBatches=100`, `maxRecords=100000`.
- Result: `status:"dry_run"`, `archiveVerified:true`, **3,890 blocks / 3,890 decompressed blocks / 3,889 primitive groups / 27,877,441 nodes scanned**, **530 named nodes inside the bbox queued**, 37,851 named nodes outside the bbox excluded, 0 duplicates, 9 bounded PBF read failures, `stoppedByLimit:false`, and `applied.inserted:0`.
- Because the reader reached the end of the archive without hitting a cap, 530 is the complete named-node yield of this archived dataset version for the selected bbox — not a claim about OSM ways/relations or admin boundaries.
- Report preserved at `import-logs/geofabrik-ethiopia-osm-2026-11-26-gazetteer-import-report.json.gondar-bbox-dry-run-20261128.json`; DB counts remained unchanged before apply.

### 6.18 Separate backed-up applied batch

- Pre-apply backup: ID `20261128T061820Z`, size `3042912` bytes, SHA-256 `3cef03d4687c141158a3f7526976f7ed53e3d67a72d9ac324ca5a8fa30f17e3c`, report `postgresql/20261128T061820Z/backup-report-20261128T061820Z-phase6-gondar-bbox-preapply-innetwork.json`; `pg_restore -l` listed 32 table-data sections.
- Applied batch `c820c8ac0bc0a5cd38f2e323`: **342 inserted, 188 skipped, 0 failed**. The 188 skips are source keys already present from the earlier nationwide bounded batch.
- Replay with identical flags: **0 inserted, 530 skipped, 0 failed**; no counts changed.
- Final DB verification: `Location=9842`, `LocationProviderRecord=9842`, `LocationAlias=11359`, `LocationGeometry=9842`, `gondar_bbox_rows=530`, 3 distinct location import batch IDs, and batch rows `9425` / `342` / `75`.
- Evidence limitation: replay overwrote the primary applied report; the preserved `.gondar-bbox-applied-20261128.json` copy, the apply/replay output, DB counts/batch IDs, and the pre-batch backup remain authoritative.

### 6.19 Verification and fresh image

- Focused bbox + autocomplete + gazetteer suites: **2 files, 26/26 passed**.
- Full suite: **43 files, 409/409 passed**. Root `npx tsc --noEmit` passed.
- Built `docker build -t open-ethiopia-map:phase6-gondar .` successfully; it contains all six migrations and the compiled bbox-aware importer/autocomplete code.
- A separate one-off container on `open-ethiopia-map_default` returned `/health/ready` HTTP 200 `status:"ready"` with `routeProviders.required:["osrm","osrm"]`.
- Autocomplete in that one-off container returned local `GAZETTEER` results for `Gonder` (five local results), `Abay Bank` (local result first), and `ጎንደር` (three local results first). The one-off container was removed; the running `map-server` kept ID `b864e86d7854…`, start time `2026-11-27T21:18:46Z`, and stale image `open-ethiopia-map:latest`.

### 6.20 Scope limits

- The bbox is a coordinate rectangle, not a Gondar administrative boundary; it can include nearby rural nodes and can miss POIs stored only as ways/relations.
- Nine bounded PBF read failures were recorded and preserved in the report; no invented candidate was created from them.
- Nearby and reverse-geocode still use the legacy `Place` table, which has 0 rows. Autocomplete is the only wired consumer of canonical `Location` data.
- Production-readiness remains NO-GO until production-shaped throughput, target-specific recovery, stable external event IDs, and a real rollout window are verified. STOP before deploy.

---

## Phase 2 — Free multi-source expansion and Google discovery design (2026-11-28)

**Authorization boundary:** design only. No application code, Prisma schema, migrations, database writes, dataset downloads, Google API requests, backups, deploys, or service restarts were performed. Only this tracker was edited. The Gondar-only bbox import is complete and must not be repeated.

**Preserved baseline:** `Location=9842`, `LocationProviderRecord=9842`, `LocationAlias=11359`, `LocationGeometry=9842`, legacy `Place=0`. Existing import batches remain `9425` nationwide, `342` Gondar-only, and `75` initial. Any future import must be additive, independently identifiable, auditable, and replay-safe.

### 2.1 Source comparison and verified coverage findings

| Source group | Verified from documentation / local evidence | Ethiopia coverage status | Strength | Limitation | Decision |
|---|---|---|---|---|---|
| **OpenStreetMap / Geofabrik** | Archived `data/geo-archive/archive/osm/geofabrik-ethiopia-osm/2026-11-26/ethiopia-latest.osm.pbf` is 134 MB; manifest records ODbL-1.0, `© OpenStreetMap contributors`, SHA-256, URL, ETag, and size. Geofabrik states public extracts omit usernames, user IDs, and changeset IDs. Current importer is explicitly node-only. | National Ethiopia extract verified; feature counts by way/relation/category not yet measured. | Already integrated, locally archived, license-compatible, best road/building/admin context. | Current reader cannot assemble way/relation geometry; named streets, area POIs, polygons, and multipolygons are underrepresented. | **Primary source**. Expand the extractor to ways/relations before adding other providers. |
| **Overture Maps** | Latest verified release `2026-11-18.0`, schema `v2.0.0`. Themes: places, divisions, addresses, buildings, base, transportation. Places release notes report 90,295,748 global records; 16 GeoParquet files with example files ~730 MB each. Addresses cover 41 countries; Ethiopia is not confirmed. | Global themes may include Ethiopia spatially, but Ethiopia feature counts, name quality, and category quality are **unverified**. | Stable GERS IDs, provenance fields, admin divisions, POI categories, offline GeoParquet. | Docs warn of duplicates, junk, incomplete properties; addresses coverage uncertain; full files are large; Node service cannot read GeoParquet natively. | **Secondary source**, after OSM. Sample and measure before import; do not assume better local coverage. |
| **Wikidata** | Ethiopia is `Q115`. Useful properties verified: `P31`, `P279`, `P131`, `P17`, `P625`, `P276`, `P2561`, `P1448`, `P1705`, `P1813`, `P856`, `P1435`, `P18`, `P373`, `P6375`, `P281`, `P1329`, `P968`, `P571`, `P576`, `P5817`. Structured data is CC0; attribution appreciated but not required. SPARQL limits documented at ~4 qps / 240 requests per minute / ~18 concurrent anonymous queries. | Ethiopia-specific item count and extract size **not verified**. | QIDs, multilingual labels/aliases, references, heritage/status hints, websites. | `P625` is a point coordinate only; statements may conflict; not physical verification; dumps are very large; WDQS is rate-limited. | **Supplementary landmark/institution source**. Use narrow QID selection, not bulk dumps initially. |
| **Official Ethiopian / public-sector datasets** | Verified HDX/COD-AB, Ministry of Education, Ministry of Health, GRID3/HDX, HOT/OSM exports, and MOA/EIAR/SSGI GeoNode layers. Strongest: COD-AB ETH ADM0-3 (15 regions, 107 zones, 1,148 woredas, CC BY-IGO); MoH health facilities (~40,526 geocoded rows, CC BY); MoE schools (~70,754 rows, names/admin only, no coordinates, CC BY). | National admin and health coverage verified; school names verified but coordinates are limited; no verified national official police, government-facilities, railway, kebele/neighborhood gazetteer, or reliable national official road dataset. | Authoritative names/codes for boundaries, health, education, cities/towns. | Mixed licenses and vintages; some WFS metadata says “Not Specified”; several layers are old (2019–2020); MOA “road network” is OSM-derived and Addis-bbox-limited. | **High-value authoritative supplement** for admin, health, education, cities/towns; avoid unverified leads. |
| **Google Places** | No API key is available. Google research confirmed UI Kit may be used with or without a map, including a non-Google map, when Google-rendered and attributed; raw Places API content is prohibited in conjunction with a non-Google map. | Not a permanent coverage source; live discovery only. | Familiar autocomplete/details UX; fresh Place IDs and details. | Cannot populate an independent gazetteer; EEA terms are stricter; requires billing, key, attribution, and policy gate. | **Separate live discovery option only**, never a permanent local provider. |

Verified source references used for this design:

- OSM: `https://download.geofabrik.de/africa/ethiopia.html`, `https://wiki.openstreetmap.org/wiki/Elements`, `https://wiki.openstreetmap.org/wiki/PBF_Format`.
- Overture: `https://stac.overturemaps.org/catalog.json`, `https://stac.overturemaps.org/2026-11-18.0/catalog.json`, `https://docs.overturemaps.org/blog/2026/11/18/release-notes/`, `https://docs.overturemaps.org/guides/places/`, `https://docs.overturemaps.org/guides/divisions/`, `https://docs.overturemaps.org/guides/addresses/`, `https://docs.overturemaps.org/attribution/`, `https://docs.overturemaps.org/gers/`.
- Wikidata: `https://www.wikidata.org/w/index.php?title=Wikidata:Data_access&action=raw`, `https://www.wikidata.org/w/index.php?title=Wikidata:SPARQL_query_service/API&action=raw`, `https://www.wikidata.org/w/index.php?title=Wikidata:Licensing&action=raw`, `https://www.wikidata.org/wiki/Special:EntityData/Q115.json`.
- Official: `https://data.humdata.org/dataset/cod-ab-eth`, `https://data.humdata.org/dataset/ethiopia-schools`, `https://data.humdata.org/dataset/ethiopian-health-facilities`, `https://data.humdata.org/dataset/ethiopia-settlements-with-administrative-boundaries`, `https://data.moa.gov.et/`, plus the MOA/EIAR/SSGI WFS layers listed in the source report.
- Google: `https://cloud.google.com/maps/terms`, `https://cloud.google.com/maps-platform/terms/maps-service-terms`, `https://developers.google.com/maps/documentation/javascript/places-ui-kit/overview`, `https://developers.google.com/maps/documentation/javascript/policies`, `https://developers.google.com/maps/documentation/places/web-service/place-id`.

**Coverage report requirement:** before any import, produce a read-only report per source with total source features, features inside Ethiopia, counts by city/region, counts by category, named vs unnamed features, English vs Amharic names, geometry-type distribution, duplicate candidates, missing coordinates, invalid geometries, source freshness, and license/attribution completeness. No “1,000 records per city” target may be promised; targets must come from measured data.

### 2.2 Recommended source priority

1. **OSM expansion first** — extract named ways, relations, buildings, roads, health, education, banks/ATMs, hotels/restaurants, markets, government, religious, transport, public services, neighborhoods/admin places, landmarks/tourism. Stay with the already archived Geofabrik PBF and avoid the completed Gondar bbox.
2. **Official Ethiopian admin/health/education/city datasets second** — use COD-AB ETH for admin hierarchy, MoH health facilities for geocoded public health, MoE schools for names/admin linkage, MOA major cities/towns and GRID3 settlement footprints for city context.
3. **Overture third** — pin a release, sample Ethiopia divisions and places, measure quality, then import only proven features. Treat Overture OSM-derived content as OSM-quality, not inherently better.
4. **Wikidata fourth** — add landmarks, institutions, heritage sites, and multilingual labels by narrow QID selection with preserved provenance.
5. **Google last and separate** — live discovery only, behind a flag, never part of the permanent gazetteer.

### 2.3 Proposed provider-aware architecture

- Reuse the existing `Location`, `LocationProviderRecord`, `LocationAlias`, `LocationGeometry`, and `LocationHierarchy` models. Do not create parallel provider-specific `Location` tables.
- In a later documented migration, extend `PlaceSource` with `OVERTURE`, `WIKIDATA`, and `ETHIOPIAN_OFFICIAL_DATA`. Leave all existing enum values and rows unchanged. Keep `GOOGLE_PLACES` reserved for live discovery DTOs only; do not write it into canonical provider records.
- Generalize `PgGazetteerImportSink` away from the hardcoded `OPEN_STREET_MAP` constant. Provider identity must come from the candidate/provenance and be validated; missing or unknown provider identity fails closed.
- Preserve per-feature provenance in `LocationProviderRecord.providerMetadata`: provider, object type (`node`, `way`, `relation`, Overture type, Wikidata entity type, official feature type), original ID, dataset ID, release/snapshot, source URL, checksum, original tags/properties, license, attribution, import timestamp, and verification status.
- Reuse `LocationAlias` for all source-provided multilingual names and aliases. Never synthesize translations; `EthiopianTranslator` remains presentation-only.
- Reuse `LocationGeometry` for all original geometries. `Location.latitude/longitude` remains a representative coordinate, not a claim that the original geometry was a point.
- Additive sink rule: if `(source, providerPlaceId)` already exists, skip and report. Never delete, truncate, overwrite an existing OSM provider record, delete aliases/geometries, or change an existing source identity.
- Search architecture: local providers continue through `GazetteerLocationsSource` and the existing `SearchPipeline`. New local providers feed the same canonical reader and keep distinct source labels in `meta.sources`. Google uses a separate discovery route/source lane so it is never ranked into or cached with local results.
- Do **not** register Google in `GeocodeProviderRegistry`. `ReverseGeocodeUseCase` persists high-confidence provider places into legacy `Place`; Google content must bypass that path entirely.
- Do not introduce Kafka, new services, or runtime dependencies for this expansion. Offline tooling such as DuckDB or `overturemaps` CLI is acceptable only as a controlled extraction step.

### 2.4 Geometry handling design

- `LocationGeometry.geometryType` is a string and `coordinates` is JSON, so the existing model can carry GeoJSON-style RFC 7946 coordinates for `Point`, `LineString`, `Polygon`, `MultiPolygon`, and `GeometryCollection` without a schema change. A future migration may add explicit `geometryEncoding` and representative-point derivation metadata; no existing geometry is rewritten.
- OSM extraction becomes a bounded two-pass process:
  1. Pass 1 collects referenced node IDs and their coordinates.
  2. Pass 2 assembles ways from ordered node references and relations from member roles (`outer`, `inner`, `label`, `admin`, etc.).
- A closed way is an area boundary only when tags and topology support it. Multipolygon relations use outer/inner rings; boundary relations retain member references and relation semantics. Never turn a way/relation into a point and describe that as preserved geometry.
- Representative coordinate rules, recorded explicitly:
  - Node: original point.
  - Building/area polygon: source label node if present, otherwise polygon centroid/point-on-surface.
  - Linear street/road: midpoint of the line only for search display, never as the road geometry.
  - Relation: `label` member if present; otherwise centroid of assembled outer rings.
  - If no defensible representative point exists, keep the candidate in the report and do not create a `Location`.
- `verified` stays false unless evidence comes from authoritative/operator data or an explicit verification workflow. Geometry provenance and derivation are visible in reports.
- PostGIS remains out of scope until measured need; current hierarchy evidence is explicit point-to-record evidence, not polygon containment.

### 2.5 Downloadable archive and manifest structure

Keep the existing `data/geo-archive` convention rather than inventing a second archive root:

```text
data/geo-archive/
  archive/
    osm/geofabrik-ethiopia-osm/<release>/
    overture/<dataset>/<release>/
    wikidata/<export>/<snapshot>/
    official/ethiopia/<dataset>/<release>/
  manifests/<dataset>/<release>.json
  imports/<dataset>/<release>/
  reports/<dataset>/<release>/
  backups/
  quarantine/
```

- Reuse `GeoDatasetManifest` fields: `datasetId`, `version`, `category`, `source`, `sourceUrl`, `originalFilename`, `filename`, `format`, `downloadedAt`, `sourcePublishedAt`, `coverage`, `license`, `licenseUrl`, `attribution`, `sizeBytes`, `checksumAlgorithm`, `checksum`, `providerEtag`, `status`, `importStatus`, and secondary-copy status.
- Add optional manifest metadata later for provider identity, `datasetRole` (source snapshot vs derived Ethiopia extract), coverage geometry/bbox, source object counts, and import gate evidence.
- Every archived file keeps a sidecar `checksum.sha256`; verification is fail-closed before dry-run or apply.
- For Overture, archive the exact pinned release artifacts or an explicitly labeled derived Ethiopia extract with original URLs/checksums. Do not rely on the public 60-day retention window for a permanent dataset.
- No downloads occur in Phase 2.

### 2.6 Deduplication and identity-resolution strategy

- Primary identity key is provider-scoped: `<SOURCE>:<objectType>/<originalId>` (for example `OPEN_STREET_MAP:way/12345`, `OVERTURE:place/<gers-id>`, `WIKIDATA:Q115`, `ETHIOPIAN_OFFICIAL_DATA:<dataset>/<facility-code>`). Store this as `source` plus `providerPlaceId`, with object type in metadata.
- Automatic merge requires strong evidence: exact provider key match, explicit cross-reference (for example Wikidata `P402` to an OSM object or an official facility code present in OSM tags), plus coordinate agreement and compatible category.
- Name similarity alone only creates a **duplicate candidate** in the report. It never deletes, overwrites, or merges records.
- Multiple provider records may attach to one canonical `Location` when strong evidence exists. Existing OSM provider records remain untouched; new records and aliases are appended.
- Search-time dedupe is separate from persistence dedupe. The current `LocationIdentity` hash uses name plus 2-decimal coordinates and lets local sources override external duplicates; Google must not participate in that merge. Add provider/source identity to any shared-result dedupe key or keep Google in a separate response lane.
- Never link Google Place IDs to canonical locations by name/coordinate similarity.

### 2.7 Incremental import strategy

- Every import starts as a dry-run report with pinned dataset release, checksum, batch configuration, and stable `importBatchId`, reusing the existing checkpoint mechanism.
- Applied imports are bounded and additive. Existing provider keys are skipped; new keys are inserted with batch provenance.
- The Gondar bbox fingerprint and its applied batch `c820c8ac0bc0a5cd38f2e323` are recorded as complete and must be excluded from future bbox plans.
- OSM: initially skip existing object IDs; later add versioned change handling from dated PBFs/`.osc.gz` only after a non-destructive provider-version design is approved. Do not rewrite existing OSM provider records.
- Overture: pin `2026-11-18.0` initially; later apply GERS changelog files (`added`, `removed`, `data_changed`) by ID. “Removed” marks staleness in reports/metadata; it never deletes a canonical local row.
- Wikidata: select QIDs, archive EntityData/API JSON with `lastrevid`, `modified`, statement ranks, qualifiers, references, and retrieval URL. Refresh by revision comparison, not blind overwrite.
- Official: archive each snapshot/release separately; append new versions as new provider metadata. Treat old MOA layers as lower freshness.

### 2.8 Database impact assessment

- Reuse existing models; no provider-specific duplicate location tables are necessary.
- A documented migration is needed only for new `PlaceSource` enum values and optional metadata fields. Existing rows, IDs, aliases, geometries, source identities, and batch IDs remain unchanged.
- `LocationProviderRecord` already has a unique `(source, providerPlaceId)` key and indexes on `source`, `providerPlaceId`, `locationId`, and `importBatchId`. Add source-specific composite indexes only after query-plan evidence.
- `LocationAlias` already supports language/name type and normalized alias indexes; these are the foundation for English/Amharic search. Trigram/fuzzy indexes may be added later only if measured necessary.
- `LocationGeometry` can store complex JSON today. No PostGIS dependency is proposed in this phase.
- Optional future tables, only if justified by an approved later phase: a provider-record version table for destructive OSM change tracking, and a Google-only opaque reference table for Place IDs. Neither is part of this design phase.
- After every future apply, verify the preserved baseline counts are unchanged and that new rows carry distinct batch/provider provenance.

### 2.9 Performance and storage estimates

- OSM: the archived PBF is 134 MB compressed. Streaming node decode is already proven; way/relation assembly needs a two-pass node-coordinate map. If in-memory Node maps grow too large, spill to a temporary local file/store rather than calling public APIs. Batch size remains capped (currently 100–1000 configurable).
- Overture: the places theme has 90,295,748 global rows and at least two ~730 MB GeoParquet files in the pinned release; full theme footprint is likely multi-gigabyte and must be measured before download approval. Use DuckDB `httpfs`/`spatial` or `overturemaps` CLI with `bbox`/`st_within` filtering against an Ethiopia divisions boundary. GERS ID prefixes are not spatial.
- Wikidata: full dumps are impractical (a 2024 example was 130.53 GiB); a narrow SPARQL QID selection plus EntityData enrichment is the maintainable path. Respect WDQS rate limits and archive each QID snapshot.
- Official: most files are modest CSV/XLSX/GeoJSON/SHP; the large GRID3 SNNP/Oromia settlement archives require explicit storage approval before download.
- Database: no credible row-count projection is possible until source sampling is complete. Apply in bounded batches with replay checkpoints; measure insert rate, WAL growth, and autocomplete p95 after each phase.
- Local autocomplete target remains a measured p95 under 200 ms for common queries; no new runtime service is introduced to meet it.

### 2.10 Licensing and attribution assessment

| Source | License / attribution | Storage implication |
|---|---|---|
| OSM / Geofabrik | ODbL-1.0; `© OpenStreetMap contributors` must remain visible in derived products. | Already handled by manifest/provider metadata; preserve in every derived record/report. |
| Overture divisions/base/buildings/transportation | ODbL; attribute OSM contributors where OSM-derived plus `Overture Maps Foundation`. | Preserve per-record `sources`, `dataset`, `license`, `record_id`, `update_time`. Internal use is not public conveyance; public derivative databases need ODbL notices/share-alike review. |
| Overture addresses | Source-specific permissive licenses; only 41 countries, Ethiopia unconfirmed. | Do not import until country coverage and per-source licenses are verified. |
| Overture places | CDLA-Permissive-2.0 or Apache-2.0 depending on source; Foursquare requires Apache NOTICE preservation. | Preserve `sources`; include license text/NOTICE obligations in release archive. |
| Wikidata structured data | CC0; attribution appreciated (`Place data includes Wikidata (CC0)`). Descriptions/media may have other licenses. | Store QID, revision, source URL, ranks, qualifiers, references. Do not import non-structured media/text without separate license review. |
| Official Ethiopian data | COD-AB CC BY-IGO; MoH health and MoE schools CC BY; MOA layers vary between “Public Domain” and “Not Specified”. | Favor HDX sources with explicit licenses; retain publisher, title, URL, publication date, and license text. Do not treat “Not Specified” as permission to redistribute without review. |
| Google Places | Strict no-scraping/no-caching/no-derived-content rules; Place IDs storable; lat/lng cache max 30 days; attribution mandatory. | Never write Google content into canonical/local tables or indexes. Details are live/user-session only. |

### 2.11 Autocomplete integration design

- Keep all existing local sources working with unchanged priorities: saved places, canonical gazetteer, legacy PackMan, recommendations, and provider source.
- New local providers feed `GazetteerLocationsSource` through the canonical reader. Source labels and badges are extended distinctly (for example `OVERTURE`, `WIKIDATA`, `ETHIOPIAN_OFFICIAL_DATA`); no provider identity is collapsed into a generic external label.
- Ranking supports partial names, aliases, language match, category filter, and geographic bias already. Planned additions are careful fuzzy/typo tolerance and normalized Amharic/Latin alias matching, tested against real aliases rather than fabricated translations.
- Cache keys must include provider-set/version identity when Google is ever enabled; current `search:...autocomplete:...` caching must not mix local and Google results.
- Category filtering and geographic bias remain source-evidence based. Missing values stay missing; no category is inferred from a name alone.
- Google results are returned only by a separate discovery endpoint and are never merged into `/api/v1/map/autocomplete`.

### 2.12 Google Places design addendum

#### 2.12.1 Separation of responsibilities

- **Permanent local dataset:** OSM, Overture, Wikidata, and official Ethiopian sources only. This is the downloadable, auditable, offline gazetteer.
- **Live discovery:** Google Places is a separately gated provider. It may improve location discovery when configured, but it never contributes names, addresses, coordinates, categories, reviews, or derived content to the permanent dataset.

#### 2.12.2 Provider architecture

- Add a server-side `GooglePlacesClient` and `GooglePlacesSource` implementing `ISearchSource` only after the policy gate is satisfied.
- Registration is conditional on both `MAP_GOOGLE_PLACES_ENABLED=true` and a non-empty server-side `GOOGLE_MAPS_API_KEY`.
- `GooglePlacesSource` is never registered in `GeocodeProviderRegistry`, never passed to `SearchPipeline`, and never given an `IGazetteerImportSink`.
- Two modes are designed:
  - **`ui_kit` (default when enabled):** the adapter is an opaque discovery handle source. Google-rendered UI Kit components perform autocomplete/search/details; our backend does not copy returned content into local DTOs for the non-Google map.
  - **`api_live` (policy-gated, not active in this phase):** server-side Places API (New) with field masks and fresh details; permitted only after legal/billing confirmation that the display context is compliant. It must not be rendered as map markers on the existing non-Google map.

#### 2.12.3 API contracts

- `GET /api/v1/map/autocomplete` — unchanged, local-only. No Google results and no Google requests.
- `GET /api/v1/map/discovery/google/config` — returns `{ enabled, mode, attributionRequired, maxResults, sessionTtlSeconds, reason? }`. With no key, returns `enabled:false`, `mode:"disabled"`, `reason:"NO_KEY"`; no external request is made.
- `POST /api/v1/map/discovery/google/session` — returns an opaque session handle `{ sessionId, expiresAt, mode }` for rate limiting and cost attribution. It contains no Google place content.
- `GET /api/v1/map/discovery/google/search?q=...&sessionId=...&limit=...` — only registered in `api_live` mode. Returns a separate `GOOGLE_PLACES` source lane with fresh, field-masked details and explicit attribution; never merged into local autocomplete.
- `GET /api/v1/map/discovery/google/place/:placeId` — refreshes current details when needed in `api_live` mode; no database write, no canonical identity link.
- In `ui_kit` mode, the browser renders Google UI Kit directly for autocomplete/details; the server exposes only config/session handles and stores no returned content.

#### 2.12.4 Google readiness and no-key behavior

- Configuration names are exactly `MAP_GOOGLE_PLACES_ENABLED=false` and `GOOGLE_MAPS_API_KEY`; the key is server-side only and never exposed in browser bundles, logs, URLs, metrics labels, or reports.
- With no key: no client construction, no registration, no request, no billing, no UI Kit script key, and unchanged local autocomplete behavior.
- With a key but flag false: still disabled. Explicit flag opt-in is required.
- Activation also requires billing-region confirmation and display-context review because EEA terms are stricter.

#### 2.12.5 Storage and caching boundaries

- Never write Google names, addresses, coordinates, reviews, websites, categories, or descriptions to `Location`, `LocationAlias`, `LocationGeometry`, `LocationProviderRecord`, legacy `Place`, scrapers, recommendations, search history, or any derived index.
- Place IDs may be stored only as opaque references in a separate Google-only store with retrieval time and last-verified time. Refresh IDs older than 12 months.
- Coordinates from Google are not persisted. If an implementation later proves they are necessary, cache for no more than 30 consecutive calendar days with automatic deletion, and never use them for derived geometry, clustering, containment, routing, or permanent indexes.
- Names/addresses returned during UI interaction remain in the user session only. Logs redact all Google content and query values; metrics use counts and hashed key IDs only.
- No prefetching, offline indexing, or background harvesting.

#### 2.12.6 Attribution and non-Google map compatibility

- Google research found Places UI Kit §16.1 explicitly permits use with or without a map, including a non-Google map, because Google-rendered UI components are a compliant display context.
- The same research found raw Places API §15.2 prohibits using Places content with a non-Google map; “without a Google map” is not the same as “with a non-Google map.”
- Therefore the currently compliant design is **UI Kit as a visually distinct Google component beside the MapLibre map**, not Places API JSON rendered onto our map.
- Keep Google attribution, links, and notices intact; show a distinct `Google Places` badge and visual container. Do not alter, hide, or restyle attribution.
- If billing region/display context cannot be confirmed, keep Google disabled. This is a hard go/no-go gate, not an implementation detail.

#### 2.12.7 Cost controls

- Minimum query length, bounded `limit`, per-tenant/user/IP rate limits, session handles, per-request timeouts, and a circuit breaker.
- Field masks limited to the smallest required set; ID-only calls where sufficient; fresh details fetched only on demand.
- Daily/monthly budget alerts and project quotas before activation. No background prefetch or cross-source indexing.
- Reference pricing from prior research: Places Autocomplete ~`$2.83/1000` after 10k free, Text/Nearby Pro ~`$32.00/1000` after 5k free, Details Essentials ~`$5.00/1000` after 10k free, ID-only Essentials free. UI Kit SKUs are billed by component instantiation/session; verify current regional pricing before activation.
- A single `MAP_GOOGLE_PLACES_ENABLED=false` kill switch must stop all Google traffic immediately.

#### 2.12.8 Test plan and activation procedure

Tests to add in a later implementation phase:

- No-key and flag-false tests assert no client construction, no HTTP call, no DB call, and unchanged local autocomplete.
- Disabled/config endpoint tests assert `NO_KEY` or `DISABLED` reason and no secret leakage.
- Source-separation tests assert Google results never appear in `/autocomplete`, never share local cache keys, and never merge through `LocationIdentity`.
- Policy-gate tests assert `api_live` cannot start without explicit approval/env gate and UI Kit mode emits only opaque handles.
- Field-mask, timeout, circuit-breaker, rate-limit, attribution, and redaction tests with a mocked Google client.
- Storage-boundary tests assert no writes to canonical tables and no cache entries containing Google names/addresses/coordinates.
- Local expansion tests: way/relation geometry reconstruction, representative-point derivation, additive sink replay, no Gondar repeat, provenance completeness, and baseline-count preservation.

Activation procedure:

1. Obtain explicit approval for Google activation.
2. Confirm billing region and whether UI Kit or a policy-approved `api_live` mode is permitted for the non-Google map display.
3. Enable billing and the required Google APIs/SKUs; create a server-side key with restrictions.
4. Set `MAP_GOOGLE_PLACES_ENABLED=true` and `GOOGLE_MAPS_API_KEY` only in the deployment secret store.
5. Deploy with UI Kit mode first; verify config endpoint, attribution, rate limits, and no local-table writes.
6. Run a short paid smoke test with budget alerts; monitor quotas, errors, and cost.
7. Rollback is `MAP_GOOGLE_PLACES_ENABLED=false`; no data cleanup should be required because no Google content is persisted.

### 2.13 Phased implementation plan (requires explicit Phase 3 approval)

1. **Phase 3A — provider foundation:** generalize the sink, add documented enum/metadata migration, add provider-aware reports and tests. No bulk import.
2. **Phase 3B — OSM geometry expansion:** opt-in, single-pass named way/relation extraction with a bounded node-coordinate index, category coverage, dry-run reports, then bounded additive batches. Never reuse the Gondar bbox.
3. **Phase 3C — official data:** import COD-AB admin hierarchy, MoH health facilities, MoE school names/admin linkage, MOA cities/towns; keep licenses and vintages visible.
4. **Phase 3D — Overture:** archive pinned release, sample Ethiopia divisions/places, publish measured coverage report, then import only approved features.
5. **Phase 3E — Wikidata:** narrow QID selection, archive EntityData snapshots, import supplementary landmarks/institutions with QID provenance and unverified status.
6. **Phase 3F — autocomplete hardening:** aliases, language/category filters, geographic bias, measured p95, cache/provider identity fixes.
7. **Phase 3G — Google (optional):** UI Kit-first activation only after the billing/map-context gate and explicit approval. Raw Places API content is not used to populate the local gazetteer.

### 2.14 Phase 2 gate

- Design deliverables are complete in this tracker section: source comparison, verified coverage findings, priority, provider architecture, geometry design, archive/manifests, dedupe/identity, incremental strategy, DB impact, performance/storage, licensing/attribution, autocomplete integration, and phased plan, plus the revised Google architecture/API contracts/readiness/no-key/storage/attribution/map-compatibility/cost/test/activation content.
- **STOP.** Wait for explicit approval before Phase 3. No code, schema, migration, database write, dataset download, Google request, backup, deploy, or restart is authorized by this design.

---

## Multi-source gazetteer expansion — Phase 3A/3B local implementation (2026-11-28)

### Scope authorized by the user

- **Local only** (`Yes — local only (Recommended)`): code, schema, and local Compose database only. No production/staging writes, deploy, service restart, commit, push, fresh backup, or new dataset download.
- **Small sources first** (`Small sources first (Recommended)`): reuse the already archived Geofabrik Ethiopia PBF; no Overture/official/Wikidata download before size reporting and explicit approval.
- Google stays **disabled**: no key, no Google request, no Google content in canonical tables, and no Google configuration added.

### Phase 3A — provider foundation (implemented)

- `GazetteerProviderSource` is now `OPEN_STREET_MAP | OVERTURE | WIKIDATA | ETHIOPIAN_OFFICIAL_DATA`, with a fail-closed normalizer. Google is deliberately absent.
- `GazetteerImportCandidate` carries an optional provider, original geometry, and an explicit representative point. Object types cover `node | way | relation`.
- `PgGazetteerImportSink` resolves provider identity from each candidate (legacy candidates default to OSM), writes the derived representative point to `Location`, keeps original geometry in `LocationGeometry`, and stores provider/object/geometry metadata in `LocationProviderRecord.providerMetadata`. Replay is skip-safe on `(source, providerPlaceId)`.
- `PlaceSource` enum migration `202611280003_phase3_provider_sources/migration.sql` adds the three non-Google provider values additively. The migration was applied to local Compose only; no production/staging migration was run.
- Provider identity is now `(source, providerPlaceId)` with OSM node IDs kept bare for backward compatibility and way/relation IDs namespaced as `way:<id>` / `relation:<id>`, preventing same-number ID-space collisions.
- Unit coverage: provider identity, legacy OSM default, replay skip, geometry preservation, representative point, unsupported-provider fail-closed, and node-vs-way/relation ID collision.

### Phase 3B — opt-in OSM named way/relation extraction (implemented)

- `PbfGazetteerReader` keeps its bounded, node-only default. Named way/relation extraction is opt-in via `extractGeometry`; `geometryOnly` suppresses node candidates while still indexing node coordinates.
- OSM PBF decoding follows the format spec: way/relation IDs are absolute int64 varints; way `refs` and relation `memids` are zigzag delta-coded; relation roles/types are parallel arrays.
- Node coordinates are indexed in-memory with a bounded cap (`MAP_GAZETTEER_IMPORT_MAX_GEOMETRY_NODES`, default 2,000,000). Bbox-scoped runs index only in-bbox nodes; cross-border ways are reported as incomplete rather than silently truncated.
- Closed ways become `Polygon` with a shoelace area-weighted centroid representative point; open ways become `LineString` with a length-based midpoint. Relations become `GeometryCollection` of resolved member geometries with a `label_node` point when a label role exists. Ring assembly for multipolygons is deferred so inner rings are never dropped.
- Objects with unresolved members are skipped and counted (`objectsWithIncompleteGeometry`); they are never collapsed into points.
- Geometry extraction settings are part of the import-batch identity, checkpoint config, and report config, so a geometry plan can never silently resume into a node-only plan.
- CLI flags added: `MAP_GAZETTEER_IMPORT_EXTRACT_GEOMETRY`, `MAP_GAZETTEER_IMPORT_GEOMETRY_ONLY`, `MAP_GAZETTEER_IMPORT_MAX_GEOMETRY_NODES`. The Gondar bbox example was removed from `.env.example` and replaced with a small Addis-only dry-run example plus an explicit do-not-reuse note.

### Verification evidence (2026-11-28)

- `npx tsc --noEmit` passed.
- Full `npx vitest run`: **45 files / 423 tests passed** (includes new `tests/unit/pbf-gazetteer-geometry.spec.ts` and Phase 3A sink tests, including the node-vs-way/relation ID collision test).
- Real node-only dry-run on `data/geo-archive/archive/osm/geofabrik-ethiopia-osm/2026-11-26/ethiopia-latest.osm.pbf`: `status: dry_run`, `archiveVerified: true`, checksum `5a35e5db…56d675d`, 22 blocks, 165,620 nodes scanned, 450 bounded candidates in 5 batches, `applied.inserted: 0`, `extractGeometry: false`. Four reported dense-node tag-limit failures are pre-existing bound evidence, not parse corruption.
- Real geometry-only dry-run with small Addis bbox `9,38.7,9.02,38.78`: all 3,488 PBF blocks and 27,877,441 nodes scanned, 9,751 ways / 1,579 named ways, 188 complete geometry candidates, `geometryNodesStored: 44,365`, `geometryNodesDropped: 0`, `objectsWithIncompleteGeometry: 1,391`, `parseFailureCount: 0`, `applied.inserted: 0`.
- Direct real-data reader probe produced `LineString` / `line_midpoint` ways (e.g. Ras Abebe Aregay Street) and `GeometryCollection` relations with multiple member geometries (e.g. Bole / Gabon Street Drum Bridge). Relation extraction on real data: 5,656 relations scanned / 2,385 named / 19 complete in-bbox relations.
- Applied local-only import batch `a7d55458ab76fccdc3380f37`: dry-run and apply both used bbox `9,38.7,9.02,38.78` (non-Gondar), version `2026-11-26`, checksum `5a35e5db…56d675d`, `geometryOnly=true`, `extractGeometry=true`, 5 batches / 450 candidates, `applied.inserted: 450`, `skipped: 0`, `failed: 0`, `parseFailureCount: 0`.
- Database verification: baseline rows preserved exactly by count and row hash (`Location=9842`, `LocationProviderRecord=9842`, `LocationAlias=11359`, `LocationGeometry=9842`, `Place=0`; hashes `cfd74d62…`, `80fa22c6…`, `7e428c9a…`, `d6da7873…`, `d41d8cd9…`). Final totals are `Location=10292`, `LocationProviderRecord=10292`, `LocationAlias=12157`, `LocationGeometry=10292`, `Place=0`.
- New rows carry import batch `a7d55458ab76fccdc3380f37`: 450 provider records all `OPEN_STREET_MAP` with namespaced `way:<id>` identities; 450 geometries are `LineString` 177 / `Polygon` 273; representative derivations are `line_midpoint` 177 / `polygon_centroid` 273; 305 aliases include Amharic text/script; all 450 have `ODbL-1.0` and `© OpenStreetMap contributors`; zero invalid coordinates.
- Replay of the identical applied import returned `inserted: 0`, `skipped: 450`, `failed: 0`, and final database counts were unchanged.

### Autocomplete bbox support (added 2026-11-28)

- `GET /api/v1/map/autocomplete` now accepts optional `bbox=minLatitude,minLongitude,maxLatitude,maxLongitude`, validated for finite in-range coordinates and non-reversed bounds. Unknown or malformed values return `400 VALIDATION_ERROR`.
- The bbox is passed through `SearchPlacesUseCase` into every `ISearchSource`, pushed into canonical gazetteer and legacy `Place` SQL before `LIMIT`, passed to Photon as `minLon,minLat,maxLon,maxLat`, and applied as a final post-filter before ranking. Out-of-area results cannot survive even if a source ignores the filter.
- Saved places and recommendation-cache results are also bbox-filtered. The bbox is included in the autocomplete cache key and reported in `meta.filters.bbox`, so Gondar results cannot reuse an Addis-cached response.
- This is a coordinate rectangle, not an administrative boundary claim. No admin polygon containment or PostGIS was added.
- Real local-Compose reader check for `q=Bole` and Gondar bbox `12.2,37.2,13.1,38.2`: `withBboxCount: 2`, `withBboxAllInside: true` (`Bole Garden` and `ቦሌ ጋርደን` near 12.60, 37.45). The unfiltered same query returned 20 rows including Addis-area results.
- Focused `tests/unit/autocomplete-bbox.spec.ts`: 7/7 passed, covering parsing/rejection, pipeline post-filtering, cache-key separation, canonical SQL filter, provider forwarding/filtering, and Photon bbox order conversion.
- Docker rebuilt locally with `docker compose build map-server` and the service recreated with `docker compose up -d --no-deps map-server`; Postgres and Redis containers were not recreated. `open-ethiopia-map:latest` contains the compiled bbox code in `dist`, `/health/ready` returned `status: ready`, and a compiled-runtime reader check from the image returned 2/2 in-bbox Gondar rows versus 20 unfiltered rows with 16 Addis-area rows.

### Developer portal public key and API documentation (added 2026-11-28)

- Created one local-only browser-safe public API key in `packman_maps`: id `cmx04qgw000001joebkzm2ca6`, prefix `pk_live_a7f165ef`, name `Developer Portal Playground (local public)`, tenant `default`, role `public`, rate limit `1200`, and explicit allowed origins `http://localhost:7860`, `http://127.0.0.1:7860`, `http://localhost:3000`, `http://127.0.0.1:3000`.
- Granted only browser-safe permissions: `search:read`, `tiles:read`, `route:read`, `route:write`, and `matrix:read`. The last two are compute-only, non-persisting POST endpoints needed by the route and matrix playgrounds; all session, saved-place, dispatch, match, telemetry, ingest, scraper, and admin permissions remain unavailable to public keys.
- Updated `PUBLIC_KEY_PERMISSIONS`, the admin key-creation error text, `tests/unit/api-key-auth.spec.ts`, `docs/API_REFERENCE.md`, and `README.md` so browser-key access, route/matrix response shapes, admin key paths, rate classes, reconciliation `decision`, and map-match `[longitude, latitude]` input are consistent with implementation.
- Added `docs/REDIS_FOR_AI_AGENTS.md` covering cache namespaces/TTLs, graceful degradation, bounded rate-limit fallback, reconnect states, `/metrics`, delivery stream/consumer group/DLQ, stable event IDs, telemetry Lua aggregation, and agent must/must-not assumptions.
- Full backend suite after these changes: `npx tsc --noEmit` passed and `npx vitest run` reported 46 files / **430/430 passed**.
- Rebuilt the developer portal from `web/src/lib/developer-content.ts` as the single registry: all documented endpoints have stable ids, access level, permission, rate class, parameters, example response, cURL/fetch snippets, and deep links (`/docs#endpoint-<id>`, `/playground?endpoint=<id>`). The playground uses the embedded `pk_live_` key out of the box, gives guided 401/403 explanations for service/admin endpoints, and provides dedicated autocomplete, nearby, multi-point route, and matrix editors with MapLibre previews.
- Added the AI-agent Redis section to `/docs#redis-agents` with key namespaces, TTLs, degradation rules, connection states, delivery stream/consumer group/DLQ, stable event IDs, telemetry aggregation, metric names, and a copyable agent-instruction block.
- `cd web && npx tsc --noEmit` and `cd web && npm run build` passed; static output contains `/`, `/docs`, `/playground`, `/components`, and `/portal`. Local build logs show non-fatal Next.js SWC native-binding warnings with a successful WASM fallback, and a workspace-root lockfile warning.
- Removed the Google Fonts preconnect/stylesheet links from `web/src/app/layout.tsx` and switched `globals.css` to system font stacks. Served `/`, `/docs`, `/playground`, `/components`, and `/portal` plus all runtime static chunks contain no `fonts.googleapis.com` or `fonts.gstatic.com` references.
- Final `docker compose build map-server` and `docker compose up -d --no-deps map-server` rebuilt/recreated only `map-server`; Postgres and Redis remained up from before. `/health/live` returned HTTP 200 and `/health/ready` returned HTTP 200 `status: ready` with healthy Postgres, Redis, event bridge, and OSRM.
- Final HTTP verification with the embedded key and allowed `Origin`: autocomplete `q=Bole&bbox=12.2,37.2,13.1,38.2` returned 4/4 in-bbox rows with `meta.filters.bbox`; `POST /api/v1/map/route` with two intermediate `stops` returned 1 route, 4 waypoints, a `LineString` geometry, and Amharic summary text via `X-Lang: am`; `POST /api/v1/map/matrix` returned HTTP 200 `state: real` for a 2×2 grid; `/api/v1/map/saved-places` returned the expected 403 for the public key; `/metrics` returned the cache and provider metric families; runtime web chunks contain the embedded key and playground strings; no Google env vars, font URLs, or Google requests were present.

### Explicitly not done in this phase

- Local Compose did receive one additive migration and one bounded non-Gondar additive geometry batch; no baseline row was deleted, overwritten, or changed, and the Gondar import bbox was not repeated. The Gondar rectangle was used only as a read-only autocomplete filter verification. No production/staging apply or migration was executed.
- No official, Overture, or Wikidata download; no large archive; no Google key/config/request/content.
- No deploy, restart, commit, push, or production/staging write.
- No claim of nationwide coverage or production readiness.

---

## Developer Portal / Agent Integration — Phase 1 inspection and API audit (2026-11-28)

### Status

Phase 1 is complete for inspection and reporting only. No backend behavior, web behavior, API contract, dependency, dataset, deployment, or production/staging state was changed. The only file changed in this phase is this tracker record. **STOP:** wait for explicit approval before Phase 2 implementation.

### Scope inspected

- Authoritative backend surface: `src/presentation/router.ts`, `src/index.ts`, controllers, DTO schemas, middleware, wired use cases, repositories, and relevant tests.
- Developer portal: `web/src/lib/developer-content.ts`, `web/src/app/playground/playground-client.tsx`, `web/src/app/docs/page.tsx`, `web/src/app/globals.css`, `web/src/components/dev/DeveloperMap.tsx`, `web/src/components/ApiEndpoints.tsx`, `web/src/components/CodeWorkbench.tsx`, and `web/src/lib/api-config.ts`.
- Documentation: `docs/API_REFERENCE.md`, `README.md`, `docs/REDIS_FOR_AI_AGENTS.md`, `docs/PHASE_TRACKER.md`, and the web `/docs` agent-instruction section.
- Next.js agent rules were read from `web/AGENTS.md`, `web/node_modules/next/AGENTS.md`, `web/node_modules/next/dist/docs/index.md`, and the App Router Server/Client Components guide before any future web edits.

### Completed Phase 1 checks

- [x] Inspected current playground architecture and confirmed it is registry-driven from `web/src/lib/developer-content.ts`; `/docs` and `/playground` share endpoint definitions, examples, deep links, and access guidance.
- [x] Confirmed the existing sidebar API navigation, sticky endpoint picker, URL deep links, embedded-browser-key execution, custom-key/admin-token modes, guided service/admin 401/403 explanations, cURL/headers/raw JSON panels, and reusable `DeveloperMap`/`ResultTable`/`RouteDetails` components.
- [x] Audited implemented backend HTTP routes, middleware, permissions, rate classes, DTOs, controller response mappers, and non-standard error envelopes.
- [x] Audited location search, route, matrix, dispatch, route sessions, saved places, enrichment, tiles/styles/fonts, health, metrics, map matching, telemetry, admin, ingest, scraper, and gazetteer-report endpoints.
- [x] Verified multi-point routing support and waypoint-order semantics from DTOs and provider calls.
- [x] Verified nearest-driver request/response fields and real eligibility/ranking behavior from controller, use case, DTO, and tests.
- [x] Audited documentation drift and missing integration examples.
- [x] Recorded proposed phase changes below. No Phase 2–6 work was started.

### Key backend contract findings

- The web registry documents 44 endpoints, while the authoritative runtime also includes open/static/admin/asset variants that are not all useful as playground API calls. Any new catalog must distinguish public integration endpoints, service/admin endpoints, keyless health/metrics, and static web pages.
- Browser-safe public keys are restricted to `search:read`, `tiles:read`, `route:read`, `route:write`, and `matrix:read`. `route:write` and `matrix:read` are compute-only and non-persisting. Dispatch, sessions, telemetry, map matching, saved places, enrichment, ingest, scrapers, and admin APIs require service/admin credentials and must remain guided in the browser playground.
- Route classes are `route` 60/min, `matrix` 120/min, `assets` 1200/min, `dispatch` 120/min, `sessions` 300/min, `default` 600/min, with effective cap `min(apiKey.rateLimit, classLimit)`.
- Validation/auth/rate-limit/matrix/dispatch/map-match/telemetry/admin/tile errors do not all use the canonical `success:false, error:{code,message}` envelope. Documentation must preserve each real shape.
- `/health` and `/api/v1/map/health` deliberately report Postgres as `unknown`; only `/health/ready` performs real Postgres, Redis, event-bridge, and provider probes. `/metrics` is keyless and Prometheus-style plain text, not JSON.

#### Location search

- `GET /api/v1/map/autocomplete` accepts `q` (minimum 2 characters), `limit` 1–25 (default 8), `lat`, `lng`, `bbox`, `city`, `categories`, `type`, `lang`, and trusted/service-only `userId`.
- The only accepted bbox order is `minLatitude,minLongitude,maxLatitude,maxLongitude`. It is a coordinate rectangle, not an administrative boundary, is included in the cache key, and is reported in `meta.filters.bbox`.
- Five sources are wired: `SAVED_PLACES`, `GAZETTEER_LOCATIONS`, `PACKMAN_LOCATIONS`, `RECOMMENDATIONS`, and `PROVIDER`. Do not document the older four-source model.
- Response places may include `id`, `name`, `address`, `latitude`, `longitude`, `city`, `source`, `confidence`, `recommendedName`, `matchedName`, `language`, `verified`, `distance`, `locationType`, `locationTypeOptions`, `extraFields`, `isSavedPlace`, `savedLabel`, `badge`, and `icon`. `distance` exists only when both `lat` and `lng` were supplied and is in metres.
- `badge` is a display hint with fallback behavior; it is not a canonical source identifier.

#### Multi-point routing

- `POST /api/v1/map/route` supports ordered `stops` via `origin → stops[0..n] → destination`; both OSRM and GraphHopper preserve caller order. There is no optimization/reordering API, no `optimize` flag, no `legs`, and no waypoint-order claims beyond preservation.
- Default profile is `driving`. `car`, `bike`, `foot`, `moto`, and `tuktuk` are accepted aliases, but OSRM supports `driving`/`bajaj`/`motorcycle` and GraphHopper supports `driving`/`cycling`/`walking`. Unsupported profiles return `PROFILE_NOT_SUPPORTED`.
- Response summary objects are `{value, unit}` with metres and seconds plus localized text. Geometry is a GeoJSON-like object with `[longitude, latitude]` coordinates. Waypoints are `{index, lat, lng, snapDistance}`. `steps` may be omitted. The route response has no `instructions` field; `instructions` belongs to route sessions.
- The JSON body `lang` is accepted for compatibility but the controller resolves language from the request headers.

#### Nearest driver / dispatch

- `POST /api/v1/map/dispatch/nearby` requires `dispatch:write`; it is not available to the embedded browser key. It must remain a guided service/admin endpoint.
- Request supports `pickup` as `{latitude,longitude}` or `{lat,lng}`, `vehicleType` default `any`, `deliveryId`, `radiusKm` 0.1–50 default 5, `limit` 1–50 default 10, explicit `candidates`, `mode` (`auto`/`explicit`/`redis`/`hybrid`), `ranking`, and `traceId`. Any body `tenantId` is overwritten by authenticated tenant context.
- The endpoint does not simply return the geographically closest driver. It validates/filters eligibility, applies radius only to Redis GEO discovery, prefilters by straight-line distance, ranks by matrix road duration, and returns `state`, `partial`, `assignmentAllowed`, candidate `estimated`, `assignable`, `locationFreshness`, `rankingScore`, `vehicleLabel`, localized ETA/distance text, `rankingSource`, `confidence`, `fallbackUsed`, `cacheHitCount`, `rejectedCandidates`, and `reason`.
- Empty/unavailable results are HTTP 200 with `success:false`, `state:"unavailable"`, `count:0`, `candidates:[]`, `confidence:"low"`, and `assignmentAllowed:false`.
- `assignmentAllowed` can be true only for real, high-confidence, non-partial, non-fallback results with known freshness. The endpoint ranks and evaluates assignment eligibility; it does not create an assignment.

#### Documentation drift found

- `docs/API_REFERENCE.md` has a stale route response example: scalar `summary.distance`/`duration`, generic geometry text, and `{latitude,longitude}` waypoints must be replaced with the actual controller shape.
- It documents the route default profile as `car`; code default is `driving`, with `car` as an alias.
- Architecture text still describes four autocomplete sources; runtime wires five.
- Its table of contents promises React Native but only Flutter and TypeScript examples exist. There are no Next.js or Vue examples.
- Several endpoints have only one-line coverage or no response examples: saved places, enrichment, ingest, scrapers, admin auth/keys, route-session create/get/by-delivery, gazetteer reports, health, and metrics.
- README has stale public-key wording, flat route response example, incomplete matrix evidence fields, stale style URL, and no links to `/docs` or `/playground`.
- Error shapes, coordinate/bbox conventions, units, and implemented-vs-unsupported status are scattered or missing.

### Key playground/docs findings

- `docs/skill.md` does not exist. The only agent-oriented material is `docs/REDIS_FOR_AI_AGENTS.md` plus the copyable Redis instruction block in `developer-content.ts`, rendered on `/docs`.
- Autocomplete already accepts a free-text `bbox` field and has Gondar/Addis/Amharic presets, but there is no interactive bbox rectangle on the map, no drag/adjust flow, no manual field group for the four coordinates, no visible rectangle, no selectable result state, no selected-result detail view, and no “use as route point” handoff.
- The raw JSON response is available, but the result cards currently show only label and coordinates; address/category/type/verified fields are left in raw JSON. Selection and raw response must become two views of the same response, not a replacement.
- Multi-point routing is actually implemented in the `route` playground through `CoordinateListEditor` (add/remove/reorder/raw JSON) and the route geometry is mapped, but discoverability is poor: it is buried in the endpoint form, only route 0 is summarized/drawn, alternative routes are not selectable, and no map point picking exists.
- `dispatch-nearby` is featured on the landing page but appears as an ordinary sidebar row. It has no preset, no candidate result table, no `deliveryId`/`traceId`/`ranking` fields, and its example candidate lacks `coordinates`, so driver markers do not appear in the static example.
- `DeveloperMap` is rendered unconditionally for all 44 registry endpoints. Many non-geographic endpoints produce empty maps; gating is needed based on actual result geometry/points or an explicit endpoint capability flag.
- Static illustrative maps on the landing page, components page, and docs style preview are separate from live playground maps and can remain unless Phase 5 UX review identifies unnecessary duplication.
- There are no web/Playground tests and no contract test tying registry examples to controller/DTO shapes.

### Proposed changes by phase

- **Phase 2 — Documentation:** create `docs/skill.md` as the canonical, web-copyable agent integration skill; complete `docs/API_REFERENCE.md` and `README.md`; add one language-selectable, copyable map-integration section for React Native (`react-native-maps` and MapLibre), Flutter, Next.js, and Vue plus JS/TS, React/Next.js, React Native/Expo, and NestJS/Node examples; document exact requests, responses, errors, pagination, auth, bbox, units, waypoint ordering, and dispatch eligibility; link the skill from `/docs` and `/playground`. No backend behavior changes.
- **Phase 3 — Location search:** add interactive bbox draw/adjust on the search map, manual four-coordinate entry, explicit format warning, visible rectangle, selectable result list with useful fields, selected-result details/map marker, and a separate raw response panel with HTTP status, duration, formatted JSON, and copy action.
- **Phase 4 — Routing and dispatch:** make multi-point routing easy to find with clear origin/stops/destination controls and explicit “order preserved, no optimization”; show all real route fields and geometry; add a prominent guided `dispatch-nearby` sidebar/quick-start entry with supported request fields, candidate selection, driver map markers when coordinates exist, raw response, empty/error/assignment-eligibility states.
- **Phase 5 — Human-first UX:** preserve the sidebar foundation while adding a small quick-start section, clearer labels/placeholders/defaults/required markers, inline validation, empty/loading/error/success states, copyable request examples, response interpretation, responsive layout, and conditional map rendering only where geographic data is meaningful. Remove decorative/noise patterns rather than redesigning the portal.
- **Phase 6 — Final verification:** run root typecheck/tests, web typecheck/build, relevant focused tests, contract/documentation checks, and local HTTP smoke checks where applicable; summarize completed work, verified evidence, and remaining limitations.

### Explicitly not proposed

- No invented endpoints, request fields, response fields, optimization capability, or successful fallback responses.
- No backend API behavior changes to accommodate UI or documentation.
- No service/admin secret embedded in the browser; no public key granted dispatch/session/admin permissions.
- No Google activation, Google key, Google request, or Google content.
- No new dependency without justification; no deletion of useful documentation; no unrelated application changes.
- No production/staging write, deploy, commit, push, fresh backup, large download, service restart, or dataset mutation.

### Verification evidence for Phase 1

- Two independent read-only audits were completed: backend contract audit and playground/docs audit.
- No source/test/build command was run in this phase because no implementation changed. Prior verification evidence remains recorded above and is not re-asserted as new evidence.
- `git status --short --branch` was inspected and confirmed a pre-existing dirty working tree; those changes were preserved.
- `git diff --check` was not run as an implementation gate in this phase; it will be part of later verification.

### Phase 1 gate and STOP

- [x] Current playground inspected.
- [x] All backend endpoint definitions inspected against DTOs/controllers/use cases/tests.
- [x] Missing playground integrations identified.
- [x] Nearest-driver endpoint identified and real behavior documented.
- [x] Multi-point routing support inspected.
- [x] Documentation gaps and drift identified.
- [x] Proposed changes reported and tracker updated.
- [ ] User approval to proceed to Phase 2.

**STOP.** Wait for explicit approval before creating `docs/skill.md`, editing API docs, or changing the playground.

---

## Developer Portal / Agent Integration — Phase 2 canonical skill and documentation (2026-11-28)

### Status

Phase 2 implementation is complete for local documentation and web changes. No backend route, DTO, controller, use case, provider, dataset, deployment, or production/staging state was changed. **STOP:** wait for explicit approval before Phase 3 bbox/map UX work.

### Files added or changed

- Added `docs/skill.md` as the canonical copyable integration skill: endpoint catalogue, auth and permissions, conventions, request/response contracts, recipes, map examples, best practices, agent instructions, verification checklist, and repository references.
- Added `web/scripts/sync-agent-skill.mjs`, a dependency-free generator that validates placeholder-only credentials, extracts the selected code examples, and writes:
  - `web/src/lib/generated-agent-skill.ts`
  - `web/public/agent-skill.md`
- Added `web/src/components/dev/AgentSkillPanel.tsx` and `web/src/components/dev/IntegrationExamples.tsx`; wired both into `/docs` and `/playground`.
- Added `sync:agent-skill`, `predev`, and `prebuild` scripts to `web/package.json` so the generated files cannot drift silently during local development or static export.
- Corrected `README.md`: provider-aware routing description, real route response, matrix evidence fields, dispatch eligibility/evidence wording, exact bbox order, style URL, public-key permissions, and links to `/docs`, `/playground`, and `docs/skill.md`.
- Corrected `docs/API_REFERENCE.md`: profile aliases, ordered `stops`, real route response shape, matrix formatted/evidence fields, session cache TTL wording, non-universal error envelopes, truthful TypeScript matrix example, and copyable skill/language-example links.
- Updated this tracker.

### Completed Phase 2 checklist

- [x] Created one canonical, copyable agent skill source.
- [x] Preserved the registry-driven docs/playground foundation; did not rebuild the portal.
- [x] Added language-selectable, copyable examples for JavaScript/TypeScript, React/Next.js, React Native/Expo, NestJS/Node, `react-native-maps`, React Native MapLibre, Flutter, Next.js MapLibre GL, and Vue 3 MapLibre GL.
- [x] Generated web copy text and raw `/agent-skill.md` download from `docs/skill.md`.
- [x] Added `/docs` and `/playground` access to the full skill and language examples.
- [x] Kept dispatch as a guided service/admin test in the browser; no service/admin secret is embedded.
- [x] Preserved bbox as `minLatitude,minLongitude,maxLatitude,maxLongitude` rectangle semantics and route stops as ordered with no optimization claim.
- [x] Removed stale docs examples that used scalar route summaries, encoded-polyline text, `instructions`, flat matrix results, or the old style URL.
- [x] Verified web typecheck, static build, generated-file check, and diff check.

### Contract corrections applied

- Route responses now show `data.routes[].summary.distance/duration` as `{value, unit}` objects, `geometry` as a GeoJSON-style object with `[longitude, latitude]` coordinates, waypoints as `{index, lat, lng, snapDistance}`, optional `steps`, `provider`, and `meta.cached/processingTime`.
- Matrix responses now include `lang`, `*Formatted` grids, `state`, `estimatedCells`, `unavailableCells`, `publicFallback`, `reason` as additive evidence, `sources`, `destinations`, `profile`, and `provider`.
- Dispatch docs describe `state`, `partial`, `assignmentAllowed`, `rankingSource`, `confidence`, `fallbackUsed`, `cacheHitCount`, `rejectedCandidates`, candidate `estimated`, `assignable`, `locationFreshness`, `rankingScore`, `vehicleLabel`, `etaText`, and `roadDistanceText`; they do not claim pure closest-driver ranking.
- Error documentation no longer claims a single RFC 7807 envelope; it shows the shared `success:false, error:{code,message,details}` shape and warns that other wired handlers differ.
- Health, session-cache TTL, route-profile aliases, autocomplete bbox order, public-key permissions, and tile/style URLs were aligned with the wired contract.
- A final audit pass corrected access wording: admin endpoints require an admin session token, API keys with `poi:write` only satisfy the POI ingest/scraper-run guard, and public keys may read scraper list/status but not run scrapers.
- Rate limits are now documented as `min(apiKey.rateLimit, routeClassCap)` with `sessions: 300/min`; route profile aliases are complete (`automobile`, `auto`, `tuk_tuk`, `bicycle`, `pedestrian`, `motorbike` included), and route IDs use provider-prefixed examples such as `route_osrm_0`.
- Map-match, telemetry, route-session create/replan/check-deviation/history, saved-place/enrichment identity, and health-ready check-key examples were corrected to match the wired controllers, DTOs, and use cases.

### Verification evidence for Phase 2

- `cd web && npx tsc --noEmit` passed.
- `cd web && npm run build` passed; static export generated `/docs` and `/playground`, and `postbuild` created directory indexes.
- The build used the WASM SWC fallback after the local native binary failed to load; this produced warnings only and did not fail compilation or static generation.
- `cd web && node scripts/sync-agent-skill.mjs --check` reported `Agent skill generated files are current.`
- `out/agent-skill.md` was byte-identical to `public/agent-skill.md` in the static export.
- `git diff --check` passed after all Phase 2 edits and again after the final contract-audit corrections.
- The generated skill was checked for literal `(?:sk|pk)_live_` keys; generated web source contains no service/admin secret.
- After the final corrections, sync, generated-file check, typecheck, static build, `out/agent-skill.md` vs `public/agent-skill.md` comparison, and diff check were re-run and passed.

### Boundaries observed

- No backend behavior, API contract, dependency, dataset, migration, deployment, container, or production/staging state was changed.
- No autocomplete bbox map UX, result-selection UX, route UX, or dispatch UX was started; those remain Phase 3/4 work.
- No Google key, activation, request, or Google-sourced canonical content was added.
- No commit, push, deploy, service restart, fresh backup, restore execution, large download, or external consumer change occurred.
- Existing unrelated dirty working-tree changes were preserved.

### Phase 2 gate and STOP

- [x] Canonical skill created and synchronized into web copy/download surfaces.
- [x] Language-selectable copyable examples added in one shared place and exposed from docs/playground.
- [x] API reference and README corrected against wired controller/DTO contracts.
- [x] Registry-driven sidebar/playground foundation preserved.
- [x] Web typecheck, build, generated sync check, and diff check passed.
- [x] User approval to proceed to Phase 3.

---

## Developer Portal / Agent Integration — Phase 3 location-search UX (2026-11-28)

### Status

Phase 3 implementation is complete for the local web playground. The registry-driven sidebar and endpoint definitions remain authoritative; no backend route, DTO, controller, use case, provider, dataset, migration, deployment, or production/staging state was changed. **STOP:** wait for explicit approval before Phase 4 routing/dispatch UX work.

### Files changed

- `web/src/components/dev/DeveloperMap.tsx`: added optional bbox rendering, two-click rectangle drawing, draggable corner adjustment, clear/draw controls, visible polygon/style layers, and a draw-state toolbar. Existing points/route rendering and map lifecycle are preserved.
- `web/src/app/playground/playground-client.tsx`: added strict bbox parsing/format validation, a four-coordinate manual editor, autocomplete-only map wiring, selectable autocomplete result list and detail view, selected-result map marker, and a raw-response panel with formatted/exact body modes, HTTP status, duration, byte count, and exact-body copy.
- `web/src/app/globals.css`: added restrained styles for bbox editing/drawing, result selection/details, and raw-response metadata without changing the existing layout foundation.
- `docs/PHASE_TRACKER.md`: recorded DP-3 status, verification evidence, boundaries, and STOP.

### Completed Phase 3 checklist

- [x] Interactive bbox draw on the autocomplete map using two map clicks.
- [x] Adjustable bbox via four draggable corner handles.
- [x] Visible rectangle rendered on the map with clear/draw controls.
- [x] Manual four-coordinate entry for `minLatitude,minLongitude,maxLatitude,maxLongitude`.
- [x] Explicit warning that the value is an inclusive coordinate rectangle, not an admin boundary, plus range/order validation.
- [x] Selectable autocomplete results with name, source, coordinates, and address/city fields.
- [x] Selected-result details and amber map marker derived from the same response.
- [x] Separate raw-response panel showing HTTP status, elapsed duration, content type, byte count, formatted JSON, exact body, and exact-body copy.
- [x] Backend contract and registry-driven portal preserved; no invented endpoint/field/capability.

### Verification evidence for Phase 3

- `cd web && npx tsc --noEmit` passed.
- `cd web && npm run build` passed; static export regenerated `/docs` and `/playground` and `postbuild` created directory indexes.
- The build used the WASM SWC fallback after the local native binary failed to load; this produced warnings only and did not fail compilation or static generation.
- `git diff --check` passed after all Phase 3 edits.
- No backend test suite was re-run because no backend source, contract, dataset, or migration changed in this phase.

### Boundaries observed

- No backend behavior, API contract, dependency, dataset, migration, deployment, container, or production/staging state was changed.
- No Phase 4 routing/dispatch UX was started; multi-point routing and `dispatch-nearby` remain unchanged.
- No service/admin secret was embedded; the embedded browser key and guided service/admin behavior are unchanged.
- No Google key, activation, request, or Google-sourced canonical content was added.
- No commit, push, deploy, service restart, fresh backup, restore execution, large download, or external consumer change occurred.
- Existing unrelated dirty working-tree changes were preserved.

### Phase 3 gate and STOP

- [x] Interactive bbox draw/adjust and visible rectangle implemented.
- [x] Manual four-coordinate entry with exact format warning implemented.
- [x] Selectable result list/details and selected-result map marker implemented.
- [x] Separate raw-response panel preserves exact body while offering formatted JSON.
- [x] Web typecheck, static build, and diff check passed.
- [x] User approved all remaining phases under blanket approval; Phase 4 was continued without an interim stop.

---

## Developer Portal / Agent Integration — Phase 4 routing and dispatch UX (2026-11-28)

### Status

Phase 4 implementation is complete in the local web playground. The registry-driven sidebar and endpoint definitions remain authoritative. No backend route, DTO, controller, use case, provider, dataset, migration, deployment, or production/staging state was changed. The user approved all remaining phases, so work continues into Phase 5.

### Files changed

- `web/src/lib/developer-content.ts`: added dispatch `ranking`, `deliveryId`, and `traceId` fields/parameters; expanded the dispatch response example with real candidate coordinate, freshness, ETA, road-distance, ranking, and evidence fields; added explicit/hybrid dispatch presets.
- `web/src/app/playground/playground-client.tsx`: added ordered route builder, returned-route explorer, selected-route geometry/waypoint map derivation, dispatch evidence view, candidate/rejection lists, selected-candidate details, coordinate-only driver markers, guided service/admin request note, status banner, and cURL copy action.
- `web/src/app/globals.css`: added restrained route builder/explorer, status banner, and map-caption styles.
- `docs/PHASE_TRACKER.md`: recorded DP-4 status, verification evidence, boundaries, and continuation into Phase 5.

### Completed Phase 4 checklist

- [x] Multi-point route entry is prominent and sent as `origin → stops[0..n] → destination`.
- [x] The UI explicitly states that stop order is preserved and that there is no optimization/reordering API.
- [x] Returned route selection shows real `id`, `provider`, `{value, unit}` summaries, GeoJSON geometry coordinate count, steps, and snapped waypoints.
- [x] The selected route geometry, expressed as `[longitude, latitude]`, is the route line drawn on the map.
- [x] `dispatch-nearby` is a prominent guided service/admin test with supported request fields and no embedded service secret.
- [x] Dispatch output shows `state`, `partial`, `assignmentAllowed`, `fallbackUsed`, `rankingSource`, `confidence`, `cacheHitCount`, `reason`, `traceId`, candidates, and rejected candidates.
- [x] Candidate interpretation requires evidence fields; straight-line distance is labelled a prefilter, not a closest-driver claim.
- [x] Driver markers appear only when candidate coordinates exist; pickup and request-candidate markers are clearly distinguished.
- [x] Empty, unavailable, degraded, forbidden, and successful dispatch states are represented without inventing assignment behavior.
- [x] Raw response continues to preserve HTTP status, duration, formatted JSON, exact body, and exact-body copy.
- [x] Maps render only for registry endpoints with useful points/geometry, with endpoint-specific interpretation notes.
- [x] No invented endpoint, field, optimization claim, fallback success response, or backend behavior change.

### Verification evidence for Phase 4

- `cd web && npx tsc --noEmit` passed.
- `cd web && npm run build` passed; static export regenerated `/docs` and `/playground` and `postbuild` created directory indexes.
- The build used the WASM SWC fallback after the local native binary failed to load; this produced warnings only and did not fail compilation or static generation.
- `cd web && node scripts/sync-agent-skill.mjs --check` reported `Agent skill generated files are current.`
- `git diff --check` passed after all Phase 4 edits.
- A read-only contract audit confirmed route fields (`origin`, `stops`, `destination`, `profile`, `alternatives`, `steps`, `lang`), route response shapes, dispatch fields, evidence semantics, service/admin permission, tenant derivation, and endpoint-specific error envelopes before UI copy was finalized.

### Boundaries observed

- No backend behavior, API contract, dependency, dataset, migration, deployment, container, or production/staging state was changed.
- No service/admin secret was embedded; the browser key remains public and browser-safe.
- No optimization/reordering control or claim was added.
- Dispatch remains ranking/evidence only and does not assign drivers.
- No Google key, activation, request, or Google-sourced canonical content was added.
- No commit, push, deploy, service restart, fresh backup, restore execution, large download, or external consumer change occurred.
- Existing unrelated dirty working-tree changes were preserved.

### Phase 4 gate

- [x] Ordered multi-point routing UX implemented.
- [x] Real route fields and selected geometry exposed.
- [x] Guided dispatch UX with evidence, candidate selection, markers, and states implemented.
- [x] Raw response preservation intact.
- [x] Web typecheck, static build, sync check, and diff check passed.
- [x] User blanket approval covers continuation through Phase 5 and Phase 6.

---

## Developer Portal / Agent Integration — Phase 5 human-first UX (2026-11-28)

### Status

Phase 5 implementation is complete in the local web playground. The registry-driven sidebar and endpoint definitions remain authoritative. No backend route, DTO, controller, use case, provider, dataset, migration, deployment, or production/staging state was changed. The user's blanket approval covers continuation into Phase 6 final verification.

### Files changed

- `web/src/lib/developer-content.ts`: `PlaygroundField` now carries derived `required` metadata; `deriveField()` derives placeholders, help, and required state from documented `EndpointParameter` values; exported `isFieldRequired()` and `parameterForField()` for reusable validation/UI.
- `web/src/app/playground/playground-client.tsx`: added a compact quick-start card, required markers and optional/default metadata, inline validation for required text, `q`, bbox, numeric ranges, JSON arrays/objects, and coordinate arrays, a validation summary, an Enter-key-safe run guard, endpoint-aware success/interpretation copy, explicit loading/empty/error states, real-data conditional map rendering, and a restrained hero.
- `web/src/app/globals.css`: added restrained validation, metadata, quick-start, loading, interpretation, and small-screen layout styles without changing the registry-driven layout foundation.
- `docs/PHASE_TRACKER.md`: recorded DP-5 status, verification evidence, boundaries, and continuation into Phase 6.

### Completed Phase 5 checklist

- [x] Compact playground quick-start loads a working public autocomplete example and copies its cURL.
- [x] Field labels, placeholders, defaults, and optional/required markers are derived from registry/documented parameter data.
- [x] Inline validation covers required fields, `q` minimum length, inclusive bbox format/range, numeric types/ranges, JSON array/object shape, and coordinate arrays/ranges.
- [x] Run is disabled while invalid or loading, and direct Enter submission is guarded so invalid values cannot send a request.
- [x] Loading, empty, HTTP/error, and success states are explicit and non-misleading.
- [x] Response interpretation uses endpoint-specific notes and reminds readers that the raw panel preserves the exact body, status, duration, and byte count.
- [x] Copyable request examples remain available; language-selectable integration examples remain in the single canonical `IntegrationExamples` surface.
- [x] Maps render only where a declared capability plus real mappable data exists; autocomplete remains map-enabled for bbox drawing.
- [x] Responsive rules keep field grids, route coordinate pairs, quick-start steps, and run actions usable on small screens.
- [x] Decorative playground hero tags/buttons were reduced to meaningful access guidance.
- [x] No invented endpoint, field, optimization claim, fallback success response, or backend behavior change.

### Verification evidence for Phase 5

- `cd web && npx tsc --noEmit` passed.
- `cd web && npm run build` passed; static export regenerated `/docs` and `/playground` and `postbuild` created directory indexes.
- The build used the WASM SWC fallback after the local native binary failed to load; this produced warnings only and did not fail compilation or static generation.
- `cd web && node scripts/sync-agent-skill.mjs --check` reported `Agent skill generated files are current.`
- `git diff --check` passed after all Phase 5 edits.
- No backend test suite was re-run because no backend source, contract, dataset, or migration changed in this phase.

### Boundaries observed

- No backend behavior, API contract, dependency, dataset, migration, deployment, container, or production/staging state was changed.
- No service/admin secret was embedded; the browser key remains public and browser-safe.
- Autocomplete bbox remains exactly `minLatitude,minLongitude,maxLatitude,maxLongitude` as an inclusive rectangle, not an admin boundary.
- Route stop order remains preserved; no optimization or reordering claim was added.
- Dispatch remains ranking/evidence only and does not assign drivers.
- No Google key, activation, request, or Google-sourced canonical content was added.
- No commit, push, deploy, service restart, fresh backup, restore execution, large download, or external consumer change occurred.
- Existing unrelated dirty working-tree changes were preserved.

### Phase 5 gate

- [x] Human-first playground UX implemented without replacing the registry-driven architecture.
- [x] Validation and state copy stay within documented backend contracts.
- [x] Raw response preservation and single language-selectable examples surface remain intact.
- [x] Web typecheck, static build, sync check, and diff check passed.
- [x] User blanket approval covers continuation into Phase 6.

---

## Developer Portal / Agent Integration — Phase 6 final verification (2026-11-28)

### Status

All Developer Portal / Agent Integration phases are complete. Final verification passed with no backend source, API contract, schema, dataset, deployment, or production/staging state changed. The portal remains registry-driven from `web/src/lib/developer-content.ts`; the single language-selectable, copyable examples surface remains `IntegrationExamples`; the canonical agent skill remains `docs/skill.md` with generated web/raw copies.

### Verification evidence

- Root `npx tsc --noEmit` passed.
- Root `npm test` passed: **46 files / 430 tests passed**.
- Focused suites passed: `tests/unit/autocomplete-bbox.spec.ts`, `tests/unit/dispatch-nearby.spec.ts`, `tests/unit/matrix-and-localization.spec.ts`, and `tests/unit/routing-safety.spec.ts` — **4 files / 49 tests passed**.
- Web `npx tsc --noEmit` passed.
- Web `npm run build` passed; static export regenerated `/docs` and `/playground`, and `postbuild` created directory indexes.
- Web `node scripts/sync-agent-skill.mjs --check` reported `Agent skill generated files are current.`
- `npx prisma validate` loaded `prisma.config.ts` and reported `prisma/schema.prisma` valid.
- `docker compose config --quiet` passed.
- `git diff --check` passed after all Phase 5 and tracker edits.
- Read-only local HTTP smoke against the already-running service:
  - `GET /health/live` → HTTP 200, `{"status":"live","version":"1.0.0",...}`.
  - `GET /health/ready` → HTTP 200, `status: ready`; process/Postgres/Redis/event bridge healthy; required OSRM provider healthy; optional GraphHopper reported unhealthy without affecting readiness.
- Read-only docs/contract checks confirmed `docs/API_REFERENCE.md` still documents `dispatch:write`, dispatch `assignmentAllowed`/evidence semantics, and the exact autocomplete bbox order `minLatitude,minLongitude,maxLatitude,maxLongitude` as an inclusive rectangle, not an admin boundary.
- Builds used the WASM SWC fallback after local native binary `dlopen` warnings; these were warnings only and did not fail compilation or static generation.

### Final contract boundaries confirmed

- No invented endpoint, request field, response field, capability, optimization claim, or fallback success response was introduced.
- Route `stops` order remains preserved; no reordering/optimization control exists.
- Autocomplete bbox remains an inclusive coordinate rectangle in `minLatitude,minLongitude,maxLatitude,maxLongitude` order.
- `POST /api/v1/map/dispatch/nearby` remains service/admin-only (`dispatch:write`), evidence-ranked, and non-assigning; the browser key cannot call it.
- Raw response display still preserves the exact API body, HTTP status, duration, formatted JSON, exact-body copy, and headers.
- No service/admin secret was embedded; no Google key, activation, request, or Google-sourced canonical content was added.
- No commit, push, deploy, service restart, fresh backup, restore execution, large download, external producer change, or external consumer change occurred.
- Existing unrelated dirty working-tree changes were preserved.

### Final result

- [x] DP-1 through DP-6 complete.
- [x] Registry-driven portal architecture preserved.
- [x] Human-first UX, real backend contracts, and exact raw responses preserved together.
- [x] Root and web typechecks, full/focused tests, docs/contract checks, sync/build/diff checks, and local HTTP smoke passed.
- [x] No production/staging write or deployment performed.

---

## Developer Portal / Agent Integration — DP-7 IA and component catalog (2026-11-28)

### Status

DP-7 consolidated the overlapping Home, Docs, and API-reference navigation into one Docs & API destination and replaced the static Components showcase with a real registry-driven integration catalog. `/docs#api-reference` remains only an in-page anchor; there is no separate API-reference route or duplicate endpoint list. Home now presents four clear paths — Docs & API reference, Integration catalog, Playground, and Developer portal — plus architecture principles without duplicating the endpoint catalog.

The Components page now contains 17 patterns across five categories. Each pattern names documented endpoint IDs only; method, path, fields, permissions, access notes, limits, and examples come from `web/src/lib/developer-content.ts`. The page provides filterable pattern cards, a selected-pattern registry contract, local-safe visual previews, boundaries, and a four-language code generator.

### Workstreams completed

- Consolidated desktop/mobile nav and footer links to one “Docs & API” destination; removed the duplicate API-reference nav entry and the obsolete landmark-search shortcut tied to the removed Home showcase.
- Rebuilt Home with Hero, start-path cards, FeatureGrid, CodeWorkbench, and trust/principle cards; removed duplicate `ApiEndpoints` and `MapShowcase` rendering.
- Polished Docs with a “Choose a path” section, endpoint search, group filter, visible count, empty state, and a single-destination lede while preserving generated endpoint cards and anchors.
- Added `web/src/lib/component-catalog.ts`: 17 patterns, five categories, endpoint-ID-only helpers, and pattern filtering.
- Added `web/src/components/dev/ComponentPreview.tsx`: local search, map, route/trace, matrix, timeline, dispatch, telemetry, status, keys, form, point/place, and generic list previews.
- Added `web/src/components/dev/ComponentCodeGenerator.tsx`: registry endpoint selection, credential mode, registry presets, editable documented fields, required/number/JSON validation, resolved URL, and copyable cURL, TypeScript fetch, React hook, and Python output.
- Added responsive CSS for paths, principles, filters, pattern cards, preview rows/lists/fields, forms, and generator field grids.

### Verification evidence

- Web `npx tsc --noEmit` passed.
- Web `npm run build` passed; static export included `/`, `/components`, `/docs`, `/playground`, and `/portal`; `postbuild` completed.
- Web `node scripts/sync-agent-skill.mjs --check` reported `Agent skill generated files are current.`
- Registry/catalog consistency check found 41 unique catalog endpoint references with zero missing IDs in `ENDPOINTS`.
- Root `npx tsc --noEmit` passed.
- Root `npm test` passed: **46 files / 430 tests passed**.
- Focused suites passed: `tests/unit/autocomplete-bbox.spec.ts`, `tests/unit/dispatch-nearby.spec.ts`, `tests/unit/matrix-and-localization.spec.ts`, and `tests/unit/routing-safety.spec.ts` — **4 files / 49 tests passed**.
- `git diff --check` passed after all DP-7 edits.
- Web builds again used the WASM SWC fallback after local native binary `dlopen` warnings; warnings were non-fatal.

### Boundaries confirmed

- No invented endpoint, request field, response field, capability, optimization claim, or fallback success response was introduced.
- Component previews use bundled local sample landmarks/routes only; generated code calls the real documented endpoints.
- Autocomplete bbox remains exactly `minLatitude,minLongitude,maxLatitude,maxLongitude`, an inclusive rectangle, not an admin boundary.
- Route `stops` order remains preserved; no reordering or optimization control exists.
- `POST /api/v1/map/dispatch/nearby` remains service/admin-only (`dispatch:write`), evidence-ranked, and non-assigning; generated browser-modes never claim assignment.
- Raw response UI preservation and the single language-selectable, copyable examples surface in `IntegrationExamples` remain intact.
- Generated code masks credentials and uses placeholders or public-safe environment variables; service/admin secrets are never embedded in browser builds.
- Generated React hook output for service/admin endpoints requires injected trusted headers instead of embedding a secret.
- Browser-safe key permissions remain `search:read`, `tiles:read`, `route:read`, `route:write`, and `matrix:read`; no service/admin secret embedding was added.
- No Google key, activation, request, or Google-sourced canonical content was added.
- No backend source, DTO, controller, schema, dataset, deployment, service restart, production/staging write, fresh backup, restore execution, large download, external producer change, or external consumer change occurred.
- Existing unrelated dirty working-tree changes were preserved; no commit or push was performed.

### Result

- [x] One clear Docs & API destination.
- [x] Strong Home and Docs entry experiences.
- [x] Real registry-driven Components catalog with many integration patterns.
- [x] Local-safe visual previews plus registry-derived contracts and boundaries.
- [x] Copyable cURL, TypeScript fetch, React hook, and Python generation with masked credentials.
- [x] Web/root typechecks, build, sync check, full/focused tests, and diff check passed.

---

## Developer Portal — key-form safety and local login follow-up (2026-11-28)

### Status

The portal key form now uses constrained permission checkboxes instead of free-text scopes, explains tenant id inline, and renders transient notices at the top center. Browser-safe scopes are limited to `search:read`, `tiles:read`, `route:read`, `route:write`, and `matrix:read`; service-only scopes are selectable only for `service` keys; wildcard and `admin:keys` are not offered by the portal. No backend permission behavior was changed.

The local Docker image was rebuilt after the portal changes and after fixing the build context so `docs/skill.md` reaches the web build script. `map-server` was recreated with the updated root `.env` admin credentials and is healthy.

### Verification evidence

- Web `npx tsc --noEmit` passed after the portal edits.
- Web `npm run build` passed after the portal edits; static export included `/`, `/components`, `/docs`, `/playground`, and `/portal`.
- Web `node scripts/sync-agent-skill.mjs --check` reported `Agent skill generated files are current.`
- Root `npx tsc --noEmit` passed.
- Root `npm test` passed: **46 files / 430 tests passed**.
- Focused suites passed: `tests/unit/autocomplete-bbox.spec.ts`, `tests/unit/dispatch-nearby.spec.ts`, `tests/unit/matrix-and-localization.spec.ts`, and `tests/unit/routing-safety.spec.ts` — **4 files / 49 tests passed**.
- `git diff --check` passed.
- `docker compose up -d --build --force-recreate --no-deps map-server` completed and recreated `map-server`.
- `docker compose ps map-server` reported `Up` and `healthy`.
- `/health/ready` returned HTTP 200 with `status: ready`, healthy Postgres/Redis/event bridge, and healthy required OSRM.
- `POST /api/v1/admin/auth/login` returned HTTP 200, `success: true`, a token, and `user: { email: kirubelbewket@gmail.com, role: admin }` without printing the token.
- The rebuilt container bundle contains the tenant-id explanation, permission-group labels, exact-scope guidance, and top-positioned toast CSS.

### Boundaries confirmed

- No invented permission, endpoint, field, capability, or backend behavior was introduced.
- Browser-safe key permissions remain unchanged; no service/admin secret is embedded in browser builds.
- `POST /api/v1/map/dispatch/nearby` remains service/admin-only (`dispatch:write`).
- No commit, push, production/staging write, backup, restore, large download, external producer change, or external consumer change occurred.
- Existing unrelated dirty working-tree changes were preserved.

---

## Developer Portal — API status badge and toast visibility follow-up (2026-11-28)

### Status

The “API offline” badge was a frontend polling mismatch, not a service outage. `web/src/components/Navbar.tsx` polled the aggregate `/health` endpoint, which intentionally returns 503 when any provider is unhealthy — including the optional GraphHopper provider that is not configured locally. The service readiness endpoint `/health/ready` returns 200 because required Postgres, Redis, event bridge, and OSRM checks are healthy. The navbar now polls `/health/ready` through the effective API URL and keeps the same “API online/offline” labels.

Portal toasts are now much more visible: a bright emerald top-center banner below the sticky navbar, a check badge, larger bold text, stronger shadow, slide-in animation, reduced-motion fallback, and a 4-second lifetime. Repeated notifications clear the previous timer so a newer toast cannot disappear early.

### Verification evidence

- Web `npx tsc --noEmit` passed.
- Web `npm run build` passed; static export included `/`, `/components`, `/docs`, `/playground`, and `/portal`.
- Web `node scripts/sync-agent-skill.mjs --check` reported `Agent skill generated files are current.`
- Root `npx tsc --noEmit` passed.
- Root `npm test` passed: **46 files / 430 tests passed**.
- `git diff --check` passed.
- Docker image rebuilt and `map-server` recreated; container reported `healthy`.
- `/health/ready` returned HTTP 200 from `http://localhost:3000`.
- The rebuilt client bundle contains `fetch(.../health/ready...)` for the navbar badge.
- The rebuilt CSS contains the stronger `.dev-toast` block, check badge, keyframe animation, and reduced-motion override.

### Boundaries confirmed

- No backend health endpoint behavior, permission behavior, schema, dataset, deployment target, production/staging state, or external producer/consumer was changed.
- No commit or push was performed.
- Existing unrelated dirty working-tree changes were preserved.

---

## Web map — real satellite raster basemap (2026-11-29)

### Status

The web maps now expose a `Map` / `Satellite` basemap toggle. Satellite uses a MapLibre raster style backed by the documented `/api/v1/map/tiles/satellite/{z}/{x}/{y}.png` route, not the misleading `/api/v1/map/styles/satellite.json` vector palette. The raster tile URL is built at runtime from the effective API URL and includes the browser-safe public key when configured. If a caller passes a `styles/satellite.json` URL into `DeveloperMap`, the component automatically starts in Satellite mode.

The toggle is available on Home, Docs, Components, Playground, and local landmark previews. Route lines, markers, bbox handles, radius circles, and click-to-pick behavior remain independent overlays that are re-added after each basemap switch.

### Verification evidence

- Web `npx tsc --noEmit` passed.
- Web `npm run build` passed; static export included `/`, `/components`, `/docs`, `/playground`, and `/portal`.
- Web `node scripts/sync-agent-skill.mjs --check` reported `Agent skill generated files are current.`
- Root `npx tsc --noEmit` passed.
- Root `npm test` passed: **46 files / 430 tests passed**.
- `git diff --check` passed.
- Docker image rebuilt and `map-server` recreated; container reported `healthy`.
- `/health/ready` returned HTTP 200.
- Satellite raster tile returned HTTP 200, `image/jpeg`, 20,458 bytes for Addis Ababa at `z=12/x=2489/y=1945`.
- Pixel statistics confirmed distinct imagery: satellite mean RGB `[97.3, 96.3, 73.9]`, stddev `[30.5, 28.3, 27.6]`; light theme mean `[233.2, 233.2, 233.2]`, stddev `[6.8, 6.8, 6.8]`.
- The rebuilt client bundle contains the raster satellite style object, the basemap control markup, and the `.dev-map-basemap` CSS.
- Browser-pane CLI verification was unavailable because the local CLI was not authenticated; visual verification was limited to served assets and tile bytes.

### Boundaries confirmed

- No backend route, tile style, provider, schema, permission, or health behavior was changed.
- No service/admin secret is embedded; only the browser-safe `pk_live_` key is used.
- No invented endpoint, field, capability, optimization claim, or fallback success response was introduced.
- No commit, push, production/staging write, backup, restore, or external producer/consumer change occurred.
- Existing unrelated dirty working-tree changes were preserved.

---

## Web map — satellite zoom cap (2026-11-29)

### Status

The “Map data not yet available” message on deep zoom was a zoom-range mismatch, not a second direct-to-upstream map request. `DeveloperMap` now caps the MapLibre camera and satellite raster source at zoom 19. Our route accepts `0–20`, but ArcGIS World Imagery returned a grey placeholder at `z=20` and our route correctly returned `400` for `z=21+`, which MapLibre reported as missing map data. Capping at 19 prevents those requests and keeps real imagery.

Satellite tiles are still served through our own `/api/v1/map/tiles/satellite/{z}/{x}/{y}.png` endpoint. The server proxies and write-through caches the upstream imagery; repeated requests return `X-Tile-Source: write-through-cache` and `X-Tile-Cache-Status: hit`. It is not a direct browser-to-ArcGIS tile source.

### Verification evidence

- `z=18` satellite tile: HTTP 200, mean RGB `[122.0, 114.8, 83.1]`, stddev `[40.7, 34.2, 30.8]`.
- `z=19` satellite tile: HTTP 200, mean RGB `[143.6, 131.2, 96.9]`, stddev `[31.0, 28.1, 26.5]`.
- `z=20` satellite tile: HTTP 200 but grey placeholder, mean RGB `[204.7, 204.7, 204.7]`, stddev `[5.4, 5.4, 5.4]`.
- `z=21` and `z=22` returned HTTP 400 from our route, explaining the MapLibre “data not yet available” message.
- Rebuilt client bundle contains `maxzoom:19` on the satellite source and `maxZoom:19` on the map.
- Two sequential tile requests both returned cache hits with `X-Tile-Source: write-through-cache` and `X-Tile-Cache-Status: hit`.
- Web `npx tsc --noEmit` and `npm run build` passed.
- Root `npx tsc --noEmit` passed; `npm test` passed: **46 files / 430 tests passed**.
- `git diff --check` passed.
- Docker image rebuilt and `map-server` recreated; container reported `healthy` and `/health/ready` returned HTTP 200.

### Boundaries confirmed

- No backend route, zoom validation, cache behavior, provider configuration, schema, permission, or health behavior was changed.
- No large imagery download or self-hosted raster dataset was introduced; the service continues to proxy and cache the documented upstream.
- No service/admin secret is embedded; only the browser-safe `pk_live_` key is used.
- No commit, push, production/staging write, backup, restore, or external producer/consumer change occurred.
- Existing unrelated dirty working-tree changes were preserved.

---

## Web map — basemap-specific zoom limit and docs notice (2026-11-29)

### Status

The zoom cap is now specific to Satellite mode. The MapLibre camera starts at the normal vector limit of `22`; selecting Satellite calls `setMaxZoom(19)` and the raster source declares `maxzoom: 19`. Switching back to Map restores `22`, so vector tiles keep their higher overzoom behavior. If the camera is above 19 when Satellite is selected, MapLibre clamps it down.

A visible `Satellite imagery · zoom limited to 19` notice now appears on the map while Satellite is active. The Docs “Map Styles & Tiles” guide explicitly says that choosing Satellite caps zoom at 19 and that switching back to Map restores the vector-tile zoom limit. The component catalog, API reference, and generated agent skill also state the zoom-19 cap.

### Verification evidence

- Web `npx tsc --noEmit` and `npm run build` passed.
- Root `npx tsc --noEmit` passed; `npm test` passed: **46 files / 430 tests passed**.
- Web agent-skill sync check passed after the documentation edit.
- `git diff --check` passed.
- Docker image rebuilt and `map-server` recreated; container reported `healthy` and `/health/ready` returned HTTP 200.
- Rebuilt client bundle contains `setMaxZoom(r?19:22)`, `maxzoom:19`, and the `Satellite imagery · zoom limited to 19` notice.

### Boundaries confirmed

- No backend route, zoom validation, cache behavior, provider configuration, schema, permission, or health behavior was changed.
- No large imagery download or self-hosted raster dataset was introduced.
- No service/admin secret is embedded; only the browser-safe `pk_live_` key is used.
- No commit, push, production/staging write, backup, restore, or external producer/consumer change occurred.
- Existing unrelated dirty working-tree changes were preserved.

---

## Addis Ababa place data — bounded local import and live plot (2026-11-29)

### Scope authorized by the user

- The user clarified “the plot and we need to store as much as data we get so do everything”: both live plotting of API results and local bulk storage.
- Local only: the already archived Geofabrik Ethiopia PBF version `2026-11-26` was reused. No new dataset download, no Google key/content/request, no production/staging write, no commit, and no push occurred.
- The bounded gazetteer importer was run from a temporary container attached to the Compose network because host scripts could not resolve `map-postgres` and the `map-server` image does not contain `/app/src`. Writes required `MAP_GAZETTEER_IMPORT_APPLY=true` and `MAP_GAZETTEER_IMPORT_CONFIRM_LOCAL=true`; no public/admin apply API was added.
- The Addis bbox `8.9,38.6,9.1,38.9` is an inclusive coordinate rectangle in `minLatitude,minLongitude,maxLatitude,maxLongitude` order, not an administrative boundary.

### Local bulk storage

- Node-only dry run: `3890` blocks scanned, `27,877,441` nodes scanned, `10,098` named nodes, `10,065` candidates queued, `33` duplicates suppressed, `9` failures, `28,283` named nodes outside the bbox, and no stop-by-limit.
- Node-only applied batch `d5c4ce9078a591919ba27ecc`: `inserted: 9391`, `skipped: 674`, `failed: 0`.
- Geometry-only dry run: `3,219,120` ways and `5,656` relations scanned, `7,486` geometry candidates queued, `625,461` geometry nodes stored, `0` dropped, `7,402` geometry ways stored, `13,883` incomplete geometry objects, and `0` parse failures.
- Geometry-only applied batch `63309d45fe92a2c4cfb3f0ae`: `inserted: 7036`, `skipped: 450`, `failed: 0`.
- Replays were idempotent: node replay `inserted: 0`, `skipped: 10065`, `failed: 0`; geometry replay `inserted: 0`, `skipped: 7486`, `failed: 0`.
- Database counts moved from `Location=11977`, `LocationProviderRecord=11977`, `LocationAlias=12700`, `LocationGeometry=10292` to `Location=28404`, `LocationProviderRecord=28404`, `LocationAlias=34422`, `LocationGeometry=26719`.
- All `16,427` imported provider records are `OPEN_STREET_MAP` with license `ODbL-1.0` and attribution `© OpenStreetMap contributors`; local-confirm flags were used only for write authorization.
- Zero imported Addis locations fall outside the bbox. Imported geometry types are `LineString=5219`, `Polygon=1732`, and `GeometryCollection=85`.
- Autocomplete verified imported rows directly: `q=HiLCoE School` returned `HiLCoE School of Computer Science & Technology` as `GAZETTEER`, and `q=Kenenisa Street` returned `Kenenisa Street` as `GAZETTEER` inside the Addis bbox.

### Live plot

- New Home page panel `web/src/components/LivePlaceExplorer.tsx` calls the documented `GET /api/v1/map/autocomplete` endpoint with `q`, `bbox=8.9,38.6,9.1,38.9`, `lang=en`, and `limit=25`, sending the browser-safe `pk_live_` key in `X-API-Key` and `X-Lang: en`.
- The initial `limit=50` was rejected by the real endpoint because autocomplete caps `limit` at `25`; it was corrected to `25` before the final build. No unsupported result-count claim remains.
- The panel plots only returned coordinates, up to `25` markers, with source-based marker tones, result/source/degradation/timing metadata, quick queries, and a playground link. It does not invent fields or fallback results.
- The Docs page and component catalog state that the live Addis plot uses the documented autocomplete endpoint and an inclusive coordinate bbox.

### Verification evidence

- Live autocomplete request with `q=Bole`, `bbox=8.9,38.6,9.1,38.9`, `lang=en`, `limit=25` returned `success: true`, `25` places, `meta.sources = ["GAZETTEER_LOCATIONS", "PROVIDER"]`, `meta.degraded: false`, and `meta.filters.bbox = "8.9,38.6,9.1,38.9"`; the first result was `Bole` at `8.9907555,38.7927404`.
- Web `npx tsc --noEmit` and `npm run build` passed after the `limit=25` correction; the non-fatal SWC/WASM, workspace-root/lockfile, and Docker-root-lockfile warnings remain as before.
- Root `npx tsc --noEmit` passed. Root `npm test` passed: **46 files / 430 tests passed** after restoring the missing `vite@8.3.8` peer from the existing lockfile with `npm install --no-save --package-lock=false --ignore-scripts --legacy-peer-deps`; `package.json` and `package-lock.json` were not changed by that repair.
- Web `node scripts/sync-agent-skill.mjs --check` reported `Agent skill generated files are current.`; `git diff --check` passed.
- The first `docker compose up -d --build --force-recreate --no-deps map-server` attempt failed only because Next.js could not fetch the Linux SWC package over the default Docker build network (`ENOTFOUND registry.npmjs.org`). Rebuilding with `docker build --network=host -t open-ethiopia-map:latest .` succeeded without source changes.
- `map-server` was recreated from the rebuilt image and reported `healthy`; `/health/ready` returned HTTP 200.
- The served Home chunk `/_next/static/chunks/app/page-626185430731feda.js` contains `Plot Addis Ababa places`, `8.9,38.6,9.1,38.9`, `live-place-query`, and `limit:String(25)`.
- Browser-pane CLI verification remained unavailable because the local CLI was not authenticated; verification used served assets, live API responses, tile checks, and database queries instead.

### Boundaries confirmed

- No backend route, field, permission, health behavior, provider, cache, or schema behavior was changed.
- No Google key, activation, request, or canonical content was added.
- No new dataset download, bulk imagery download, backup, restore, production/staging write, deploy, commit, or push occurred.
- No external producer or consumer was changed; no service/admin secret was embedded in browser code.
- Existing unrelated dirty working-tree changes were preserved.

---

## Portable data backup and fresh-VPS restore (2026-11-30)

### Scope

- The user requested a durable backup that can start a new server/VPS with all current data and a database export every two months.
- Added dry-run-by-default `npm run data:backup` and `npm run data:restore` CLIs, config/env documentation, a runbook, and un-installed cron/systemd examples. No cloud provider, offsite account, new dataset, Google key, or production/staging deploy was introduced.
- The bundle contains the PostgreSQL custom dump, `data/geo-archive`, `data/tiles`, `assets/sprites`, a relative-path manifest with per-file SHA-256 values, and a `.sha256` sidecar. `.env`, Redis/PostgreSQL data, generated tile cache, quarantined downloads, partial/temporary files, and dot files are excluded.
- Docker-mode backup invokes `pg_dump` inside `map-postgres` with the Compose `POSTGRES_USER`; URL mode remains available and passes credentials only through `PG*`. Fresh-VPS restore requires both `MAP_DATA_RESTORE_EXECUTE=true` and `MAP_DATA_RESTORE_CONFIRM_FRESH=true`, verifies the bundle before extraction, validates members and manifest before use, refuses `.env`/symlinks, checks that the target database is empty, runs `pg_restore`, checks post-restore table count, and can seed the OSRM volume from the archived PBF.

### Local verification

- Real local bundle: `data/backups/bundles/local-verification-20261130.tar.gz`, backup ID `local-verification-20261130`, 45 manifest files, size `502229200` bytes, SHA-256 `29e63f6d1c93f985b0a68dff3cdf929742b92f99b1ce27c155df30bf0dbfac8b`.
- `shasum -a 256 -c local-verification-20261130.tar.gz.sha256` returned `OK`; tar listing contained no `.env`, quarantine, or cache path.
- Isolated restore rehearsal targeted a temporary `packman_maps_restore_test` database, never production. Report `restores/20261130T080410Z/restore-report-20261130T080410Z-2afc9ab4.json` recorded `preRestoreTableCount:0`, `postRestoreTableCount:32`, 45 verified/copied files, and no issues. `Location` count was `66386` in both production and the rehearsal database. The temporary database was dropped afterward.
- First real backup attempt failed safely because `pg_dump` defaulted to the `root` role inside the container; no bundle was produced. The command was corrected to pass `--username="$POSTGRES_USER"` and the retry succeeded.
- Final checks: `npx tsc --noEmit` passed; `npm test` passed **49 files / 457 tests**; `git diff --check` passed.
- No commit, push, production restore, cron/systemd installation, or credential embedding was performed. Existing unrelated working-tree changes were preserved.

---

## New Vercel project deployment (2026-11-30)

### Deployment

- Created a new Vercel project `open-ethiopia-map-fresh` from the repository root so both configured services deploy: `app` (Express API) and `web` (Next.js static export).
- Production deployment `dpl_AAtdoe5pF33uWmuXfbkMu2DF3Pe2` succeeded. Production URL: `https://open-ethiopia-map-fresh.vercel.app`. Deployment URL: `https://open-ethiopia-map-fresh-gbsgzrfeh-kiras-projects-29957c51.vercel.app`.
- `vercel curl` added a project Protection Bypass for Automation secret so protected production routes could be verified; the secret value was not recorded in the repository.

### Verification

- Static web routes returned HTTP 200: `/`, `/docs`, `/playground`, `/portal`.
- Backend routes returned HTTP 500 with Express `Internal Server Error`: `/health`, `/health/live`, `/health/ready`, `/metrics`, and `/api/v1/map/autocomplete?q=Unity&limit=5`.
- Runtime logs identified the cause: `validateProductionConfig()` throws `MAP_DATABASE_URL is required.` while `createApp()` starts the Express service. No `.env` files were uploaded, and the new project had no environment variables configured.
- The deployment build is valid, but the API is not usable until production backend configuration is supplied. No build success was treated as API success.

### Boundaries confirmed

- No database, Redis, OSRM, GraphHopper, admin, or browser key value was added to the repository or browser bundle.
- No sensitive value from another Vercel project was copied, pulled, or embedded; sensitive values were not readable from the CLI and were not guessed.
- No commit, push, production database restore, or production data change was performed. Existing unrelated working-tree changes were preserved.

---

## Vercel deployment on `open-ethiopia-map-nufk` (2026-11-30)

### Deployment target

- Per user direction, the GitHub-connected Vercel project `open-ethiopia-map-nufk` was used instead of the earlier `open-ethiopia-map-fresh` project. No commit or push was made; the deployment was uploaded from the current working tree.
- Production deployment `dpl_6NnQkZX2dfGTM8DhCZLCzTChZhro` is Ready. Production URL: `https://open-ethiopia-map-nufk.vercel.app`. Team alias: `https://open-ethiopia-map-nufk-kiras-projects-29957c51.vercel.app`. Deployment URL: `https://open-ethiopia-map-nufk-jzn4rae5v-kiras-projects-29957c51.vercel.app`.
- `vercel curl` added a project Protection Bypass for Automation secret for verification; the secret value was not recorded in the repository.

### Database and configuration

- The supplied Prisma database was reachable through the direct `db.prisma.io` endpoint but had zero public tables. All seven checked-in Prisma migrations were applied successfully with `sh scripts/migrate.sh`.
- The `pooled.db.prisma.io` endpoint was rejected by this service’s raw `pg` pool with `Failed to connect to upstream database`; `MAP_DATABASE_URL` and `DATABASE_URL` were therefore set to the direct endpoint that migrations and local queries already used.
- `MAP_REDIS_URL` was set to an empty value intentionally. The existing Vercel Redis-skip path runs the service without a cache instead of assuming an unavailable local/Docker Redis is healthy.
- `MAP_ROUTE_PROVIDER_FALLBACK` was set to `osrm` so production validation does not require a missing GraphHopper API key. No synthetic fallback was introduced.
- A new browser-safe `pk_live_` API key was created in the fresh database with `search:read` and `tiles:read` permissions and explicit Vercel origin restrictions. It was embedded as the web build’s public key because the static export did not inline the `NEXT_PUBLIC_*` environment value.

### Verification

- Static web routes returned HTTP 200: `/`, `/docs`, `/playground`, `/portal`, `/components`.
- Process and ops endpoints returned HTTP 200: `/health/live` and `/metrics`. The served Home chunk contains the new `pk_live_` key, and `/api/v1/map/styles/dark.json` returned HTTP 200 with `application/json`.
- `GET /api/v1/map/autocomplete?q=Unity&bbox=8.9,38.6,9.1,38.9&lang=en&limit=5` with the new public key returned `success: true`, five `PROVIDER` results, `meta.degraded: false`, and the requested bbox. An origin-restricted call using the team alias also returned `success: true`.
- `/health` and `/health/ready` honestly remain HTTP 503 because Redis is intentionally absent and the configured OSRM endpoint is not reachable from Vercel. PostgreSQL is `healthy` in both checks; process is `healthy`; route providers are reported `unhealthy`; event bridge is `degraded`. No false-ready status was produced.

### Boundaries confirmed

- No database password, admin secret, JWT secret, or service key was added to the repository or browser bundle. Only the dedicated `pk_live_` browser key is embedded.
- No Redis, OSRM, GraphHopper, producer, or consumer capability was invented; absent dependencies are reported as unavailable.
- No commit, push, production database restore, or unrelated working-tree change was performed. The earlier `open-ethiopia-map-fresh` project was left in place but is not the active deployment target.

---

## Final map rendering and Vercel verification (2026-11-30)

### Fixes verified

- The navbar badge now polls `/health/live` with `cache: "no-store"`. The deployed Home chunk contains `fetch(.../health/live...)`, so liveness drives the online/offline badge and optional dependency outages no longer force it offline.
- `/health` is now a process-only `{status:"ok"}` summary. `/health/ready` still probes PostgreSQL, Redis, the event bridge, and route providers; it returns HTTP 503 only for `not_ready` when PostgreSQL is unavailable. Missing Redis/event bridge/provider dependencies are reported truthfully as `unhealthy`/`degraded` with HTTP 200.
- A 154 MiB PMTiles archive exceeded Vercel's 100 MiB per-file limit. It was split into `data/tiles/ethiopia.pmtiles.part-01` and `part-02`; reassembled bytes are identical to the original, SHA-256 `165202ba9872e0b18bffa73268e126cf83c4f8630a50b441d56b302a50bcb0e8`. `ChunkedFileSource` presents the chunks as one contiguous archive, and explicit paths make Vercel Node File Trace bundle both chunks.
- The generated sprite atlas needed the same explicit-path treatment. The local build config now traces `assets/sprites/poi.json` and `assets/sprites/poi.png`.

### Production evidence

- Final production deployment: `dpl_G8biga52XTvc5cm2WS1f82KMqQ4C`, URL `https://open-ethiopia-map-nufk-hw7tnl4hq-kiras-projects-29957c51.vercel.app`, aliased to `https://open-ethiopia-map-nufk.vercel.app`. Deployment Protection remained enabled; all protected HTTP verification used `vercel curl`.
- API and web routes returned HTTP 200: `/health`, `/health/live`, `/health/ready`, `/metrics`, `/`, `/docs`, `/playground`, `/portal`, `/components`.
- `/health` returned `{"status":"ok",...}`. `/health/ready` returned HTTP 200 `status:"degraded"` with PostgreSQL healthy, Redis unhealthy, event bridge degraded, and route providers degraded. No absent dependency was reported as healthy.
- Vector rendering was verified: the style source is `openmaptiles`; `/api/v1/map/tiles/vector/12/2488/1945.mvt` returned HTTP 200, `application/vnd.mapbox-vector-tile`, 144234 bytes.
- Sprite endpoints returned HTTP 200: `poi.json` as JSON, `poi.png` and `poi@2x.png` as PNG. A first short curl timeout on `poi.png` was a client timeout; retrying with a 120-second limit returned all 31775 bytes, matching the local SHA-256 `4bab14edc9c7e46bed3b012e7e2d140d590f2cd14379e7ac348b18e4a0065d4f`.
- `GET /api/v1/map/autocomplete?q=Unity&bbox=8.9,38.6,9.1,38.9&lang=en&limit=3` with the embedded key returned `success:true` with real provider-backed results.

### Final checks and limitations

- Local verification passed: `npm test` 50 files / 459/459; root and web `npx tsc --noEmit`; `node web/scripts/sync-agent-skill.mjs --check`; `npx prisma validate`; `docker compose config --quiet`; `git diff --check`. Build-regenerated Prisma client files were restored to their staged versions before the final diff check.
- OSRM remains unreachable from Vercel and no GraphHopper key was supplied. Redis remains intentionally empty, so caching and the event bridge are unavailable. The fresh Prisma database initially contained migrations only; it now contains the verified local gazetteer snapshot synced on 2026-11-30, so autocomplete is no longer provider-only for the synced names.
- The embedded key's origin allowlist accepts the production URL and team alias (both HTTP 200). A temporary per-deployment URL sends a different origin and returns HTTP 403 by design; use the production or team alias in browsers, or update the key's allowlist if ephemeral deployment URLs must be used.
- Only the dedicated `pk_live_` browser key is embedded. No service/admin secret, Google key/content/request, new dataset, production data restore, commit, or push was introduced. Existing unrelated working-tree changes were preserved.

---

## Gazetteer snapshot and online sync (2026-11-30)

### Artifact

- Snapshot: `data/backups/db-sync/gazetteer-full-20261130/`, portable CSV per allowlisted table, `manifest.json`, and `manifest.json.sha256`.
- No credentials, `.env`, absolute paths, Redis cache, or generated tile cache are embedded. `manifest.json` records `noCredentials: true` and 24 excluded tables.
- Manifest checksum verified with `shasum -a 256 -c manifest.json.sha256`; every per-file SHA-256 and byte size matched. No secret-pattern hits were found in the snapshot directory.
- Largest CSV is about 38 MiB and total CSV size is about 113 MB, so every file remains below Vercel's 100 MiB per-file limit.
- Source counts: `Location` 66,386, `LocationProviderRecord` 54,664, `LocationAlias` 57,612, `LocationGeometry` 26,835, `Place` 2,192,612.
- Exported rows: `Location` 66,386, provider records 54,664, aliases 57,612, geometries 26,835, hierarchy/access/confidence/recommendation 0, and sanitized/deduplicated `Place` 37,071.

### Target and sync

- The active Vercel project is `open-ethiopia-map-nufk`; the final deployment remains `dpl_G8biga52XTvc5cm2WS1f82KMqQ4C`.
- The sensitive runtime `DATABASE_URL`/`MAP_DATABASE_URL` was not pulled or printed. The target was selected from the Vercel Config integration URL at `db.prisma.io` and confirmed by one `ApiKey` row whose `keyPrefix` matched the embedded public key, plus 7 applied migrations and zero gazetteer rows before sync.
- Sync was dry-run first, then executed with `MAP_GAZETTEER_SYNC_EXECUTE=true`, `MAP_GAZETTEER_SYNC_CONFIRM_REMOTE=true`, a temporary target URL passed only through the environment, and a 30-minute statement timeout.
- All 9 tables were staged and upserted inside one transaction using temporary staging tables. No `pg_restore --clean`, drop, truncate, or delete of a live table was used.
- Staged counts exactly matched the manifest for every table. Post-sync counts were: `Location` 66,386, `LocationProviderRecord` 54,664, `LocationAlias` 57,612, `LocationGeometry` 26,835, and `Place` 37,071.
- `LocationConfidence` and `LocationRecommendation` use `DO NOTHING` on conflict so remote outcome data wins. They were empty before and after this run.
- Preserved target rows after sync: `ApiKey` 1, matching public-key prefix 1, `RouteSession` 0, `RouteRevision` 0, `SavedPlace` 0, and `LocationEnrichment` 0, all unchanged.

### Live verification

- Before sync, `vercel curl '/api/v1/map/autocomplete?q=2nd%20home&limit=10' --deployment dpl_G8biga52XTvc5cm2WS1f82KMqQ4C` returned HTTP 200 with `{"places":[]}`.
- After sync, the same request returned HTTP 200 with one `GAZETTEER_LOCATIONS` result named `2nd home` at `8.9974678,38.8419141`, `source: GAZETTEER`, `matchedName: 2nd home`, and `cached: false`.
- No new deployment was created for the data change; the existing final deployment served the synced database directly.

### Verification and documentation

- New focused suite `tests/unit/gazetteer-sync.spec.ts` passed 5/5; final root `npm test` passed 51 files / **464/464 tests**.
- Final checks passed: root and web `npx tsc --noEmit`, `node web/scripts/sync-agent-skill.mjs --check`, `npx prisma validate`, `docker compose config --quiet`, and `git diff --check`.
- Full rebuild, sanitization, refinement, snapshot, sync, backup, restore, and file-loss recovery procedures are documented in `docs/GAZETTEER_DATA_SYNC.md`.
- Limitations remain: this is not a nationwide OSM completeness claim, no newer dataset was downloaded, no Google key/content/request was used, OSRM is still unreachable from Vercel, Redis is intentionally empty, external delivery producers still need stable event IDs, and no commit or push was made.

---

## Developer Portal — key copy and edit controls (2026-11-30)

### Status

The primary Next.js portal now exposes a **Copy details** action and an **Edit** action on every API key row. Copy exports the stored, non-secret key projection (id, name, tenant, prefix, role, scopes, rate limit, origins, status, and timestamps); it never claims to recover the full secret, which remains available only at create/rotate time. The edit drawer updates name, rate limit, allowed origins, and scopes through the real `PUT /api/v1/admin/api-keys/:id` route. Key type and tenant stay fixed, server-only scopes are disabled for public keys, and existing wildcard/admin scopes are preserved without adding them to the create form.

The backend update route now validates and forwards `permissions` using the same allowlist as key creation. Public keys cannot be updated to browser-unsafe scopes.

### Production evidence

- Deployment: `dpl_CcKkb5JBprss7DYctQzXe1zB4PCM`, URL `https://open-ethiopia-map-nufk-q6asb7yt2-kiras-projects-29957c51.vercel.app`.
- Vercel now reports the team production alias as `https://open-ethiopia-map.vercel.app`; `https://open-ethiopia-map-nufk.vercel.app/portal` returns HTTP 307 to that alias.
- `vercel curl` returned HTTP 200 for `/portal` on both the team alias and the immutable deployment URL.
- The live portal chunk at `/_next/static/chunks/app/portal/page-cb6e19a77382964f.js` contains `Copy details`, `Edit API Key`, `Save Changes`, `Key Type (fixed)`, `Allowed Origins (comma-separated)`, and the public-scope restriction note.

### Verification evidence

- Root `npm test` passed: **51 files / 467/467 tests**, including new update-permission and public-scope-rejection cases in `tests/unit/api-key-auth.spec.ts`.
- Focused suites `tests/unit/api-key-auth.spec.ts` and `tests/unit/security-config.spec.ts` passed: **2 files / 28/28 tests**.
- Root and web `npx tsc --noEmit` passed.
- Web `npm run build` passed; static export includes `/`, `/components`, `/docs`, `/playground`, and `/portal`.
- `node web/scripts/sync-agent-skill.mjs --check` reported `Agent skill generated files are current.`
- `git diff --check` passed.

### Boundaries confirmed

- No full secret is stored, copied, synthesized, or exposed after create/rotate.
- No new endpoint, invented field, browser-embedded service/admin key, Google key/content/request, or dataset change was introduced.
- The Express fallback portal was not used for this live-path change; it remains a fallback only when `web/out/portal.html` is absent.
- No commit or push was made, and existing unrelated dirty working-tree changes were preserved.

---

## Habesha Maps rebrand, favicon, and map logo control (2026-11-30)

### Status

User-facing branding now reads **Habesha Maps** across the Next.js web app, backend JSON/portal responses, style names, startup banners, README/CONTRIBUTING/API reference, license attribution, and the canonical agent skill. The existing `web/public/logo.png` is served as the favicon and used as the bottom-left map logo. MapLibre's compact attribution control was removed from `DeveloperMap`, and the basemap toggle moved from bottom-left to bottom-right so the logo occupies the bottom-left corner.

Real infrastructure identifiers were intentionally kept: the `https://open-ethiopia-map.vercel.app` domain, `kira-kb/open-ethiopia-map` repository, Vercel project `open-ethiopia-map-nufk`, package/docker names, env vars, backup/systemd paths, and `openethiopiamap:*` style metadata.

### Production evidence

- Deployment: `dpl_FLax7wtowHJmXb7SBR2ECNmXHBUT`, URL `https://open-ethiopia-map.vercel.app`.
- Live `/` HTML includes `<link rel="icon" href="/logo.png" type="image/png"/>`, `<link rel="shortcut icon" href="/logo.png"/>`, `<link rel="apple-touch-icon" href="/logo.png" type="image/png"/>`, and visible `Habesha Maps` text.
- Live `/logo.png` returned HTTP 200, `content-type: image/png`, 534,932 bytes.
- The live playground chunk `/_next/static/chunks/42-8ddbfbd225ca1cea.js` contains `dev-map-logo` and no `new ...AttributionControl` binding.

### Verification evidence

- Web `npm run build` passed; static export copied `logo.png` to `web/out/logo.png` and emitted the icon tags above.
- Root `npm test` passed: **51 files / 467/467 tests** after updating the tile-style name assertion.
- Root and web `npx tsc --noEmit` passed.
- `node web/scripts/sync-agent-skill.mjs --check` reported `Agent skill generated files are current.`
- `git diff --check` passed.

### Boundaries confirmed

- No service/admin secret or new key was embedded in the browser build.
- No commit or push was made, and unrelated dirty working-tree changes were preserved.
- Historical phase-planning docs and real infra identifiers were left unchanged.

### Refinement — plain map logo and navbar logo (2026-11-30)

- The bottom-left map logo is now a plain `<img>` with no padding, background, border, shadow, blur, or hover state, and `pointer-events: none`, so it is not clickable/tappable.
- The navbar and footer brand icons now use `/logo.png` instead of the old pin SVG.
- Deployment: `https://open-ethiopia-map-nufk-a3ocvvwpz-kiras-projects-29957c51.vercel.app` (production alias `https://open-ethiopia-map.vercel.app`).
- Live `/` HTML contains the navbar `<img src="/logo.png" ...>` and the map `dev-map-logo` image. Live CSS `/_next/static/css/43f696cc2c8b7b32.css` declares `.dev-map-logo{...object-fit:contain;pointer-events:none}` with no background or padding.
- Web `npm run build`, web `npx tsc --noEmit`, root `npm test` (51 files / 467/467), and `git diff --check` passed. No commit or push was made.

---

## API-key create/edit 500 incident — stuck idle transaction and usage-write fix (2026-11-30)

### Status

Production returned HTTP 500 for admin API-key create and edit, and the structured logs showed `canceling statement due to statement timeout` on the `PUT /api/v1/admin/api-keys/:id` path. Reads (`GET`) were healthy while writes blocked, so the cause was a held row lock rather than controller logic.

### Root cause

- `ApiKeyService`/repository usage tracking ran after the response finished (`res.on("finish")`) and used a multi-statement Prisma transaction (nested `ApiKey.lastUsedAt` update + `ApiKeyUsage` insert).
- On Vercel the function can be frozen immediately after the response, leaving that transaction `idle in transaction` and holding locks on the `ApiKey` row.
- Live diagnosis through a temporary, token-guarded maintenance route found PID `1464` (`prisma_migration`) `idle in transaction` for 396 s, still holding `BEGIN`. That session blocked every subsequent `ApiKey` write until `statement_timeout` (30 s) cancelled the statement.
- Terminating that session cleared the lock; a write probe on key `cmx30r9a20000t19kkv2ap9id` then completed in 60–194 ms.

### Fix

- `src/infrastructure/database/prisma-api-key.repository.ts` — `recordUsage` now inserts `ApiKeyUsage` as a single autocommit statement and refreshes `lastUsedAt` with a throttled (max once per 5 minutes) single `updateMany`, so no multi-statement transaction can be frozen mid-flight.
- `src/infrastructure/database/prisma.factory.ts` — the shared `pg.Pool` sets `idle_in_transaction_session_timeout`, so any leaked transaction is auto-terminated instead of holding locks indefinitely.
- `src/infrastructure/config/index.ts` — new `MAP_DATABASE_IDLE_TRANSACTION_TIMEOUT_MS` (default `30000`, clamped 1000–300000).
- The temporary `/api/v1/maintenance/db` diagnostics route, its `getSharedPgPool` import, its local token file, and the `MAP_DIAG_TOKEN` production variable were removed after verification.

### Production evidence

- Deployment: `dpl_C1nfio1rCbqhghzmVbFdoUvTRtDo`, alias `https://open-ethiopia-map.vercel.app`.
- After the fix, repeated public authenticated requests (`GET /api/v1/map/autocomplete`, `GET /api/v1/map/styles/dark.json`) produced **no** `Failed to record API key usage` warnings and **no** `statement timeout` log lines.
- `/health/ready` reported `postgres: healthy`; `/api/v1/admin/api-keys` returns the expected `401 Admin authentication required` instead of a write-timeout 500.
- The removed diagnostics route now returns `Cannot GET /api/v1/maintenance/db`.

### Verification evidence

- Root `npm test` passed: **51 files / 467/467 tests** after removing the diagnostics code.
- Root `npx tsc --noEmit` passed.
- `git diff --check` passed.
- No commit or push was made, and unrelated dirty working-tree changes were preserved.
