# Phase 8 remediation plan — documentation only

**Status:** Draft plan. No remediation workstream is implemented or approved by this document.  
**Decision baseline:** `docs/PHASE8_FINAL_REPORT.md` records a core **NO-GO**; its Gazetteer Phase 8 addendum and `docs/PHASE_TRACKER.md` record a separate Gaz-8 **NO-GO**. This plan does not change either decision.  
**Scope:** Open Ethiopia Map only. Do not modify Pack-Man, customer/driver apps, Telegram apps, or any other consuming application.

---

## 1. Planning constraints

Every future workstream below remains subject to the standing constraints:

- Preserve all staged, unstaged, and untracked work; no commit, push, deploy, reset, stash, checkout, or destructive git operation without explicit approval.
- Stop after each workstream and request explicit approval before the next.
- No new dependency without justification and approval.
- No production infrastructure change, live production database/provider call, or deployment executed from this repository.
- No anonymous archive/import/backup/restore API and no publicly exposed filesystem path.
- Never claim verified backup or recovery without a real restore.
- No nationwide coverage claim; Addis Ababa remains the only validated named area.
- Geofabrik/OSM data remains ODbL 1.0 with `© OpenStreetMap contributors` attribution and share-alike provenance.
- Gazetteer Phase 3 and Phase 4 stay dry-run-only. No applied links, aliases, merges, deletes, live sink, or apply API until a separate explicitly approved phase.
- Local/fake-based and synthetic evidence must never be presented as production verification.

---

## 2. Current NO-GO baseline

### Core Phase 8 prerequisites still open

Recorded in `docs/PHASE8_FINAL_REPORT.md`:

1. Target-rate load test at `>=150 RPS` with measured `p95 < 80ms` against production-shaped providers and an explicit route-rate-limit policy. The existing isolated baseline is 12.03 RPS with p95 `34.46ms`; it is not target-rate evidence.
2. Checked-in migrations applied to a backed-up production database with status verified. Migrations were rehearsed on a fresh database but not applied live.
3. Fresh image running `/health/live` and `/health/ready` successfully. Compose config is validated; no live container restart or deploy was performed.
4. Provider/admin credentials rotated and a restricted public browser key issued. Repository fingerprints cannot invalidate exposed credentials.
5. External producers confirmed publishing stable-ID events directly to `delivery:lifecycle:stream`. This is outside this repository.
6. Documented rollback rehearsal completed for the exact deployment image and database backup. No verified restore exists.

### Gaz-8 blockers still open

Recorded in `docs/PHASE_TRACKER.md` and the Phase 8 addendum:

- No applied gazetteer import or live reconciliation; all importer/reconciler evidence is dry-run or fake-based.
- No production-representative throughput or live provider-coexistence evidence.
- No real backup, restore, or recovery; geographic archive/DR Phase 7 remains blocked pending an isolated target.
- No polygon/PostGIS containment. Hierarchy output is point-to-record evidence only.
- No nationwide coverage; only Addis Ababa is validated.
- Local-language search is unit/fake-verified only, not production-data-verified.

Operator/external evidence templates for WS-3, WS-4, and WS-5 are recorded in `docs/PHASE8_OPERATOR_EVIDENCE_CHECKLIST.md`. That checklist is documentation only; no evidence has been collected or accepted.

---

## 3. Remediation workstreams

All workstreams are **not started** under this plan. Each requires its own explicit approval gate.

### WS-1 — Target-rate performance evidence

| Item | Plan |
|---|---|
| Goal | Replace the 12.03 RPS baseline with production-shaped target-rate evidence. |
| Required evidence | Report with actual offered/achieved RPS, `p95 < 80ms`, failure counts, DB/Redis deltas, route-class rate-limit policy, and environment description without secrets or URLs. |
| Safe approach | Extend only the opt-in isolated harness configuration; require explicit isolated-target confirmation; never infer or default to service/production URLs. Keep provider calls stubbed unless a separate provider approval is granted. |
| Gate | `NO-GO` remains until target rate is exercised at `>=150 RPS`; 12.03 RPS cannot be relabeled as passing. |
| Current state | Plan only; no harness change made. |

### WS-2 — Migration and health rollout evidence

| Item | Plan |
|---|---|
| Goal | Verify checked-in migrations on a backed-up target and confirm a fresh image's health endpoints. |
| Required evidence | Migration status output, backup identifier/proof, `/health/live` and `/health/ready` results for the exact image, and explicit approval record. |
| Safe approach | Operators run deployment/migration steps outside repository automation; this repository only records evidence. Do not add migration-apply automation or live DB calls. |
| Gate | `NO-GO` remains until migration status is verified on the backed-up target and health checks pass on the fresh image. |
| Current state | Fresh-database rehearsal passed historically; live application not performed. |

### WS-3 — Credential and browser-key remediation

| Item | Plan |
|---|---|
| Goal | Rotate exposed provider/admin credentials and issue a restricted public browser key. |
| Required evidence | Operator rotation record, restricted key identifier/policy, and confirmation that browser builds reject non-`pk_live_` keys. |
| Safe approach | Repository only maintains denial fingerprints; never store replacement secrets. No live provider validation from this repository. |
| Gate | `NO-GO` remains until operator confirmation is recorded. |
| Current state | Plan only; fingerprints remain in place. |

### WS-4 — Stable-ID delivery event producers

| Item | Plan |
|---|---|
| Goal | Confirm external producers publish directly to `delivery:lifecycle:stream` with stable event IDs. |
| Required evidence | Sample stream IDs from the producer, duplicate-handling evidence, and confirmation that legacy pub/sub synthesis is not the production path. |
| Safe approach | Out-of-repository producer change; no Redis Stream write from this repository. Do not claim exactly-once confidence end to end until verified. |
| Gate | `NO-GO` remains until producer evidence is recorded. |
| Current state | Bridge assigns stable IDs to legacy messages; producer behavior is external and unverified. |

### WS-5 — Real backup, restore, and rollback rehearsal

| Item | Plan |
|---|---|
| Goal | Convert dry-run backup/restore harness evidence into a real, verified recovery record. |
| Required evidence | Isolated-target confirmation, real backup artifact reference, checksum verification, `pg_restore` result, post-restore verification, and rollback record for the exact deployment image. |
| Safe approach | Require a confirmed isolated target supplied by the operator; never point harnesses at production or inferred service URLs. Keep `restoreVerified: false` until an actual restore succeeds. |
| Gate | `NO-GO` remains until a real restore and rollback rehearsal are recorded. |
| Current state | Geographic archive/DR Phase 7 harness is dry-run-only; recovery unverified. |

### WS-6 — Applied gazetteer import (separate phase)

| Item | Plan |
|---|---|
| Goal | Only after explicit approval, move from bounded dry-run planning to a provenance-preserving applied import. |
| Required evidence | Dry-run report, injected sink contract, idempotent/replay-safe batch records, bounded concurrency, failure/reversal report, and post-import validation limited to actually imported records. |
| Safe approach | Do not add a public/admin apply API. Do not modify the original archive. Keep ODbL attribution and source provenance. Do not infer nationwide coverage from a bounded Addis/Geofabrik subset. |
| Gate | Separate approval gate; current Phase 3 dry-run-only guard remains until then. |
| Current state | Dry-run importer verified locally; no sink, no applied records, no live DB writes. |

### WS-7 — Reconciliation apply and review persistence (separate phase)

| Item | Plan |
|---|---|
| Goal | Only after explicit approval, apply source-ID-first reconciliation outcomes with reversible links and a real review workflow. |
| Required evidence | Operator-supplied export, thresholds applied, conflict report, review decisions, reversible link audit, and proof no aliases/merges/deletes were applied without approval. |
| Safe approach | Preserve source records; no automatic alias/merge/delete. Keep the existing thresholds (`linkedThreshold: 0.82`, `reviewThreshold: 0.55`, `maxLinkDistanceMeters: 25`, `maxReviewDistanceMeters: 250`, `maxConflictingScoreGap: 0.05`). |
| Gate | Separate approval gate; current Phase 4 dry-run-only guard remains until then. |
| Current state | Dry-run planner and report projections only; no applied links or persisted review workflow. |

### WS-8 — Polygon/boundary strategy (separate phase)

| Item | Plan |
|---|---|
| Goal | Establish whether polygon containment is actually required before any PostGIS work. |
| Required evidence | Written requirement, source/license review for boundary data, schema approval, query plans, and a bounded containment test. |
| Safe approach | No PostGIS extension, geometry column, GiST index, or containment claim in this plan. Keep hierarchy output explicitly point-to-record. |
| Gate | Separate approval gate; no polygon claim until real geometry and verified query evidence exist. |
| Current state | Not implemented; `PrismaGazetteerHierarchyReader` explicitly disclaims polygon containment. |

### WS-9 — Coverage and local-language validation

| Item | Plan |
|---|---|
| Goal | Replace Addis-only evidence with explicit, source-attributed coverage and production-data language evidence. |
| Required evidence | Per-source coverage report, license/legal review (including HDX COD-AB boundary disclaimer), and API results against real records for Amharic, Afaan Oromo, Somali, and Tigrinya queries. |
| Safe approach | NGA GNS access/license remains unconfirmed; do not fetch or redistribute. Do not translate or fabricate names; rank only source-provided names and aliases. |
| Gate | No nationwide claim until all source/coverage evidence is recorded. |
| Current state | Addis Ababa is the only validated named area; local-language coverage is unit/fake evidence only. |

---

## 4. Sequencing and approval gates

1. **Plan acceptance:** This document is accepted as a plan only. No gate changes.
2. **Operator/external prerequisites:** WS-3, WS-4, and target-supply for WS-5 can be prepared without code or live repository calls.
3. **Measured readiness:** WS-1 and WS-2 require isolated/production-shaped evidence; no production inference or default URLs.
4. **Recovery proof:** WS-5 must produce a real restore and rollback record before any recovery claim.
5. **Gazetteer expansion:** WS-6, WS-7, WS-8, and WS-9 require separate explicit approvals and remain dry-run-only until their gates pass.
6. **Final readiness review:** Reconsideration of NO-GO occurs only after all applicable evidence is recorded and reviewed. This plan does not schedule or authorize that review.

---

## 5. Evidence acceptance rules

Every future report must include:

- Timestamp, environment identifier, and exact command or operator procedure used.
- Pass/fail status with measured values, not estimates or relabeled baselines.
- No secrets, provider keys, correlation IDs, or absolute filesystem paths in public artifacts.
- Preserved provenance and attribution for OSM/Geofabrik data.
- Clear separation of local/fake, isolated, and production evidence tiers.
- Explicit statement of what remains unverified.

---

## 6. Decision rule

The core Phase 8 NO-GO and Gaz-8 NO-GO remain in force. This remediation plan is a checklist for future gated work, not authorization to implement, apply, deploy, call live providers/databases, or claim production readiness.
